"""Dual Data Loader: Read-only Supabase PostgreSQL with automatic CSV fallback."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import pandas as pd
from dotenv import load_dotenv

from .paths import PROCESSED_DATA_DIR, REPO_ROOT
from .policy_store import get_ingredient_procurement, load_policy


@dataclass
class OperationalDataset:
    ingredients: pd.DataFrame
    recipes: pd.DataFrame
    orders: pd.DataFrame
    order_items: pd.DataFrame
    inventory_logs: pd.DataFrame
    source: str  # "postgres" or "csv"
    source_detail: str


_PRISMA_ONLY_QUERY_PARAMS = frozenset({"pgbouncer", "connection_limit", "pool_timeout", "schema"})
_LOCAL_DB_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
_URL_CRED_PATTERN = re.compile(r"(://[^:/@\s]+):[^@\s]+@")
REQUIRED_PROCESSED_CSVS: tuple[str, ...] = (
    "ingredients_clean.csv",
    "recipes_clean.csv",
    "orders_clean.csv",
    "order_items_clean.csv",
    "inventory_logs_clean.csv",
)


def sanitize_connection_error(exc: BaseException) -> str:
    """Return a single-line error message with any embedded URL password masked."""
    raw = str(exc).splitlines()[0] if str(exc) else exc.__class__.__name__
    return _URL_CRED_PATTERN.sub(r"\1:***@", raw)


def has_local_processed_csvs(csv_dir: Path = PROCESSED_DATA_DIR) -> bool:
    """Check whether all required processed CSV fallback files exist on disk."""
    return all((csv_dir / filename).is_file() for filename in REQUIRED_PROCESSED_CSVS)


def _normalize_postgres_url(raw_url: str) -> str:
    """
    Normalize a Supabase/Prisma PostgreSQL URL for SQLAlchemy + psycopg/psycopg2:
    - Converts legacy `postgres://` scheme to `postgresql://`
    - Strips Prisma/PgBouncer-only query params (`pgbouncer`, `connection_limit`, etc.)
      while preserving valid libpq params such as `sslmode`
    - Enforces `sslmode=require` by default for non-local hosts (Supabase cloud)
    """
    parsed = urlsplit(raw_url.strip())
    scheme = "postgresql" if parsed.scheme == "postgres" else parsed.scheme
    filtered_params = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if k.lower() not in _PRISMA_ONLY_QUERY_PARAMS
    ]
    host = (parsed.hostname or "").lower()
    has_sslmode = any(k.lower() == "sslmode" for k, _ in filtered_params)
    if host and host not in _LOCAL_DB_HOSTS and not has_sslmode:
        filtered_params.append(("sslmode", "require"))

    return urlunsplit((scheme, parsed.netloc, parsed.path, urlencode(filtered_params), parsed.fragment))


def _try_build_sqlalchemy_engine() -> tuple[Any | None, str]:
    load_dotenv(REPO_ROOT / ".env.local", override=False)
    load_dotenv(REPO_ROOT / ".env", override=False)

    db_url = os.getenv("READONLY_DATABASE_URL") or os.getenv("DIRECT_URL") or os.getenv("DATABASE_URL")
    if not db_url:
        return None, "Env DATABASE_URL tidak tersedia"

    clean_url = _normalize_postgres_url(db_url)
    try:
        from sqlalchemy import create_engine, text
    except ImportError:
        return None, "SQLAlchemy tidak terpasang"

    drivers_to_try: list[tuple[str, dict[str, Any]]] = []
    if clean_url.startswith("postgresql://"):
        drivers_to_try.append(
            (
                clean_url.replace("postgresql://", "postgresql+psycopg://", 1),
                {"connect_timeout": 4, "prepare_threshold": None},
            )
        )
        drivers_to_try.append(
            (
                clean_url.replace("postgresql://", "postgresql+psycopg2://", 1),
                {"connect_timeout": 4},
            )
        )
    else:
        drivers_to_try.append((clean_url, {"connect_timeout": 4}))

    last_err = "Driver PostgreSQL (psycopg / psycopg2) belum terpasang"
    for candidate_url, connect_args in drivers_to_try:
        engine = None
        try:
            engine = create_engine(
                candidate_url,
                pool_pre_ping=True,
                connect_args=connect_args,
            )
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            return engine, "Supabase PostgreSQL (Read-Only Query)"
        except Exception as exc:  # pragma: no cover - depends on local network/driver
            if engine is not None:
                engine.dispose()
            last_err = sanitize_connection_error(exc)
    return None, last_err


def _enrich_ingredients(df: pd.DataFrame, policy: dict[str, Any]) -> pd.DataFrame:
    out = df.copy()
    if "available_stock" not in out.columns:
        out["available_stock"] = (
            pd.to_numeric(out["physical_stock"], errors="coerce").fillna(0.0)
            - pd.to_numeric(out["reserved_stock"], errors="coerce").fillna(0.0)
        ).clip(lower=0.0)

    enriched_rows = []
    for _, row in out.iterrows():
        ing_id = str(row["ingredient_id"])
        fallback_cat = str(row["category"]) if "category" in out.columns and pd.notna(row["category"]) else "other"
        proc = get_ingredient_procurement(ing_id, policy=policy, fallback_category=fallback_cat)
        enriched_rows.append(
            {
                "category": proc["category"],
                "supplier_id": proc["supplier_id"],
                "supplier_name": proc["supplier_name"],
                "delivery_schedule": proc["delivery_schedule"],
                "moq": proc["moq"],
                "order_step": proc["order_step"],
                "review_period_days": proc["review_period_days"],
                "max_coverage_days": proc["max_coverage_days"],
            }
        )
    meta_df = pd.DataFrame(enriched_rows, index=out.index)
    for col in meta_df.columns:
        out[col] = meta_df[col]
    return out


def load_operational_data(
    prefer_db: bool = True,
    csv_dir: Path = PROCESSED_DATA_DIR,
) -> OperationalDataset:
    """Load OLTP tables from Supabase PostgreSQL (read-only) or fallback to data/processed CSVs."""
    policy = load_policy()

    if prefer_db:
        engine, reason = _try_build_sqlalchemy_engine()
        if engine is not None:  # pragma: no cover - requires live DB + psycopg
            try:
                ingredients = pd.read_sql(
                    """
                    SELECT
                      ingredient_id,
                      ingredient_name,
                      category::text AS category,
                      unit::text AS unit,
                      unit_cost::float AS unit_cost,
                      shelf_life_days::int AS shelf_life_days,
                      physical_stock::float AS physical_stock,
                      reserved_stock::float AS reserved_stock,
                      GREATEST(physical_stock - reserved_stock, 0)::float AS available_stock,
                      reorder_point::float AS reorder_point,
                      supplier_lead_time_days::int AS supplier_lead_time_days
                    FROM ingredients
                    ORDER BY ingredient_id ASC
                    """,
                    engine,
                )
                recipes = pd.read_sql(
                    """
                    SELECT recipe_id, menu_id, ingredient_id, qty_required::float AS qty_required, unit::text AS unit
                    FROM recipes
                    ORDER BY recipe_id ASC
                    """,
                    engine,
                )
                orders = pd.read_sql(
                    """
                    SELECT
                      order_id,
                      (created_at AT TIME ZONE 'Asia/Jakarta') AS created_at,
                      status::text AS status,
                      order_channel::text AS order_channel,
                      discount_amount::float AS discount_amount
                    FROM orders
                    ORDER BY created_at ASC
                    """,
                    engine,
                )
                order_items = pd.read_sql(
                    """
                    SELECT
                      item_id, order_id, menu_id, menu_name,
                      qty::int AS qty,
                      unit_price::float AS unit_price,
                      subtotal::float AS subtotal
                    FROM order_items
                    ORDER BY item_id ASC
                    """,
                    engine,
                )
                inventory_logs = pd.read_sql(
                    """
                    SELECT
                      log_id,
                      ingredient_id,
                      mutation_type::text AS mutation_type,
                      qty_change::float AS qty_change,
                      unit_cost_recorded::float AS unit_cost_recorded,
                      reference_order_id,
                      notes,
                      (timestamp AT TIME ZONE 'Asia/Jakarta') AS timestamp
                    FROM inventory_logs
                    ORDER BY timestamp ASC
                    """,
                    engine,
                )
                if len(inventory_logs) > 0 and len(ingredients) > 0:
                    return OperationalDataset(
                        ingredients=_enrich_ingredients(ingredients, policy),
                        recipes=recipes,
                        orders=orders,
                        order_items=order_items,
                        inventory_logs=inventory_logs,
                        source="postgres",
                        source_detail=reason,
                    )
                reason = "Tabel inventory_logs atau ingredients di PostgreSQL masih kosong"
            except Exception as exc:
                reason = f"Query DB gagal ({sanitize_connection_error(exc)}), beralih ke CSV lokal"
            finally:
                engine.dispose()
    else:
        reason = "Mode CSV lokal dipilih secara eksplisit"

    if not has_local_processed_csvs(csv_dir):
        missing = [name for name in REQUIRED_PROCESSED_CSVS if not (csv_dir / name).is_file()]
        raise FileNotFoundError(
            f"CSV lokal tidak lengkap ({', '.join(missing)}). Penyebab sebelumnya: {reason}"
        )

    ingredients = pd.read_csv(csv_dir / "ingredients_clean.csv")
    recipes = pd.read_csv(csv_dir / "recipes_clean.csv")
    orders = pd.read_csv(csv_dir / "orders_clean.csv")
    order_items = pd.read_csv(csv_dir / "order_items_clean.csv")
    inventory_logs = pd.read_csv(csv_dir / "inventory_logs_clean.csv")

    return OperationalDataset(
        ingredients=_enrich_ingredients(ingredients, policy),
        recipes=recipes,
        orders=orders,
        order_items=order_items,
        inventory_logs=inventory_logs,
        source="csv",
        source_detail=f"Local CSV ({csv_dir.name}) — {reason}",
    )
