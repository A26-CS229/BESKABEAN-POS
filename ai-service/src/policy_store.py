"""Load, validate, and manage supplier & procurement policy configuration."""

from __future__ import annotations

import json
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

from .paths import POLICY_PATH

WIB = timezone(timedelta(hours=7))

VALID_CATEGORIES = ("coffee", "dairy", "sweetener", "flavor", "packaging", "other")


def load_policy(path: Path = POLICY_PATH) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_policy(policy: dict[str, Any], path: Path = POLICY_PATH) -> dict[str, Any]:
    policy["updated_at"] = datetime.now(WIB).isoformat(timespec="seconds")
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        json.dump(policy, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    return policy


def get_supplier_map(policy: dict[str, Any] | None = None) -> dict[str, dict[str, Any]]:
    pol = policy if policy is not None else load_policy()
    return {s["supplier_id"]: s for s in pol.get("suppliers", [])}


def get_ingredient_procurement(
    ingredient_id: str,
    policy: dict[str, Any] | None = None,
    fallback_category: str = "other",
) -> dict[str, Any]:
    pol = policy if policy is not None else load_policy()
    supplier_map = get_supplier_map(pol)
    item_cfg = pol.get("ingredient_procurement", {}).get(ingredient_id)
    if item_cfg:
        sup = supplier_map.get(item_cfg["supplier_id"], {})
        return {
            "category": item_cfg.get("category", fallback_category),
            "supplier_id": item_cfg.get("supplier_id", "SUP_UNASSIGNED"),
            "supplier_name": sup.get("supplier_name", "Supplier Belum Ditentukan"),
            "delivery_schedule": sup.get("delivery_schedule", "Senin & Kamis 07:15 WIB"),
            "contact_pic": sup.get("contact_pic", "-"),
            "contact_phone": sup.get("contact_phone", "-"),
            "moq": float(item_cfg.get("moq", 100)),
            "order_step": float(item_cfg.get("order_step", 50)),
            "review_period_days": int(item_cfg.get("review_period_days", 7)),
            "max_coverage_days": int(item_cfg.get("max_coverage_days", 21)),
        }
    return {
        "category": fallback_category,
        "supplier_id": "SUP_UNASSIGNED",
        "supplier_name": "Roastery Pusat / Umum",
        "delivery_schedule": "Senin & Kamis 07:15 WIB",
        "contact_pic": "-",
        "contact_phone": "-",
        "moq": 100.0,
        "order_step": 50.0,
        "review_period_days": 7,
        "max_coverage_days": 21,
    }


def upsert_supplier(
    supplier_data: dict[str, Any], path: Path = POLICY_PATH
) -> dict[str, Any]:
    pol = load_policy(path)
    supplier_id = str(supplier_data.get("supplier_id", "")).strip().upper()
    supplier_name = str(supplier_data.get("supplier_name", "")).strip()
    if not supplier_id or not supplier_name:
        raise ValueError("supplier_id dan supplier_name wajib diisi.")

    clean_entry = {
        "supplier_id": supplier_id,
        "supplier_name": supplier_name,
        "category_focus": [
            c for c in supplier_data.get("category_focus", []) if c in VALID_CATEGORIES
        ]
        or ["other"],
        "lead_time_days": max(1, int(supplier_data.get("lead_time_days", 3))),
        "delivery_schedule": str(
            supplier_data.get("delivery_schedule", "Senin & Kamis 07:15 WIB")
        ).strip(),
        "contact_pic": str(supplier_data.get("contact_pic", "-")).strip(),
        "contact_phone": str(supplier_data.get("contact_phone", "-")).strip(),
        "notes": str(supplier_data.get("notes", "")).strip(),
    }

    suppliers = pol.get("suppliers", [])
    idx = next((i for i, s in enumerate(suppliers) if s["supplier_id"] == supplier_id), None)
    if idx is not None:
        suppliers[idx] = clean_entry
    else:
        suppliers.append(clean_entry)
    pol["suppliers"] = suppliers
    save_policy(pol, path)
    return clean_entry


def delete_supplier(supplier_id: str, path: Path = POLICY_PATH) -> bool:
    pol = load_policy(path)
    sid = supplier_id.strip().upper()
    in_use = [
        ing_id
        for ing_id, cfg in pol.get("ingredient_procurement", {}).items()
        if cfg.get("supplier_id") == sid
    ]
    if in_use:
        raise ValueError(
            f"Supplier {sid} masih dipakai oleh bahan baku: {', '.join(in_use)}."
        )
    before = len(pol.get("suppliers", []))
    pol["suppliers"] = [s for s in pol.get("suppliers", []) if s["supplier_id"] != sid]
    if len(pol["suppliers"]) == before:
        return False
    save_policy(pol, path)
    return True


def update_ingredient_procurement(
    ingredient_id: str,
    updates: dict[str, Any],
    path: Path = POLICY_PATH,
) -> dict[str, Any]:
    pol = load_policy(path)
    supplier_ids = {s["supplier_id"] for s in pol.get("suppliers", [])}
    current = pol.get("ingredient_procurement", {}).get(
        ingredient_id,
        {
            "category": "other",
            "supplier_id": next(iter(supplier_ids), "SUP01"),
            "moq": 100,
            "order_step": 50,
            "review_period_days": 7,
            "max_coverage_days": 21,
        },
    )

    if "supplier_id" in updates and updates["supplier_id"] not in supplier_ids:
        raise ValueError(f"Supplier {updates['supplier_id']} tidak ditemukan.")
    if "category" in updates and updates["category"] not in VALID_CATEGORIES:
        raise ValueError(f"Kategori {updates['category']} tidak valid.")

    merged = {
        "category": updates.get("category", current["category"]),
        "supplier_id": updates.get("supplier_id", current["supplier_id"]),
        "moq": max(1.0, float(updates.get("moq", current["moq"]))),
        "order_step": max(1.0, float(updates.get("order_step", current["order_step"]))),
        "review_period_days": max(
            1, int(updates.get("review_period_days", current["review_period_days"]))
        ),
        "max_coverage_days": max(
            1, int(updates.get("max_coverage_days", current["max_coverage_days"]))
        ),
    }
    pol.setdefault("ingredient_procurement", {})[ingredient_id] = merged
    save_policy(pol, path)
    return merged
