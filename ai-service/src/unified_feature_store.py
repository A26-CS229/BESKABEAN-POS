"""Build and validate the 1-Table Unified ML Training Feature Store for periodic Batch Retraining."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from .data_loader import OperationalDataset, load_operational_data
from .paths import UNIFIED_TABLE_PATH

# Features strictly available BEFORE day t starts (causal <= t-1 + calendar/master metadata)
PRE_INFERENCE_FEATURES = [
    # Static/master & procurement metadata
    "shelf_life_days",
    "reorder_point",
    "supplier_lead_time_days",
    "moq",
    # Causal ingredient-level price & lag/rolling features (<= t-1)
    "unit_cost_active",
    "lag_1d_usage_qty",
    "lag_7d_usage_qty",
    "lag_14d_usage_qty",
    "rolling_7d_usage_mean",
    "rolling_7d_usage_std",
    "rolling_14d_usage_mean",
    "rolling_7d_waste_qty",
    "rolling_7d_shrinkage_rate",
    "days_since_last_restock",
    # Causal outlet-level context features (<= t-1, unified with DS Task A)
    "outlet_lag_1d_orders",
    "outlet_lag_7d_orders",
    "outlet_lag_14d_orders",
    "outlet_rolling_7d_orders",
    "outlet_rolling_7d_std_orders",
    "outlet_rolling_14d_orders",
    "outlet_lag_1d_hpp_aktual",
    "outlet_lag_7d_hpp_aktual",
    "outlet_rolling_7d_hpp_aktual",
    "outlet_rolling_7d_shrinkage_pct",
    "active_espresso_unit_cost",
    "active_creamy_milk_unit_cost",
    # Calendar & cyclical features known on day t and future horizon [t+1..t+L] (pure calendar, zero leakage)
    "day_of_week",
    "month",
    "is_weekend",
    "is_payday",
    "dow_sin",
    "dow_cos",
    "month_sin",
    "month_cos",
    "next_1d_day_of_week",
    "next_1d_is_weekend",
    "next_1d_is_payday",
    "future_lt_weekend_days",
    "future_lt_payday_days",
    "future_lt_weekend_share",
    "future_lt_payday_share",
]

CATEGORICAL_FEATURES = ["ingredient_id", "category", "supplier_id"]

DEFAULT_MAX_INACTIVE_GAP_DAYS = 14
DEFAULT_MIN_MATURE_SEGMENT_DAYS = 60


def detect_operational_regime(
    orders: pd.DataFrame,
    logs: pd.DataFrame,
    max_inactive_gap_days: int = DEFAULT_MAX_INACTIVE_GAP_DAYS,
    min_mature_segment_days: int = DEFAULT_MIN_MATURE_SEGMENT_DAYS,
) -> tuple[pd.Timestamp, pd.Timestamp, dict[str, Any]]:
    """
    Detect contiguous operational segments from active outlet dates (COMPLETED orders / DEDUCT logs).

    Prevents long non-operational calendar gaps (e.g., 2025 seeded historical dataset followed by
    a ~350-day gap and a few 2026 live/testing orders) from injecting hundreds of fake zero-demand
    days and pushing Val/Test splits into empty ghost periods.

    Selection rule:
    - Split active dates whenever consecutive active dates are separated by > `max_inactive_gap_days`.
    - Pick the most recent mature segment (>= `min_mature_segment_days` calendar span and >= 70% active days).
    - Automatically switches to live production data once the latest contiguous regime matures.
    """
    completed_orders = orders[orders["status"] == "COMPLETED"]
    deduct_logs = logs[logs["mutation_type"] == "DEDUCT"]

    active_series = pd.concat(
        [completed_orders["date"], deduct_logs["date"]],
        ignore_index=True,
    ).dropna()
    if len(active_series) == 0:
        active_series = pd.concat([orders["date"], logs["date"]], ignore_index=True).dropna()

    active_dates = pd.DatetimeIndex(sorted(active_series.unique()))
    if len(active_dates) == 0:
        raise ValueError("Tidak ada tanggal transaksi atau mutasi persediaan yang valid.")

    segments: list[dict[str, Any]] = []
    seg_start_idx = 0
    max_gap_days = 0
    for i in range(1, len(active_dates)):
        gap_days = int((active_dates[i] - active_dates[i - 1]).days)
        if gap_days > max_gap_days:
            max_gap_days = gap_days
        if gap_days > max_inactive_gap_days:
            seg_slice = active_dates[seg_start_idx:i]
            segments.append(
                {
                    "start": seg_slice[0],
                    "end": seg_slice[-1],
                    "active_days": len(seg_slice),
                    "span_days": int((seg_slice[-1] - seg_slice[0]).days + 1),
                }
            )
            seg_start_idx = i

    last_slice = active_dates[seg_start_idx:]
    segments.append(
        {
            "start": last_slice[0],
            "end": last_slice[-1],
            "active_days": len(last_slice),
            "span_days": int((last_slice[-1] - last_slice[0]).days + 1),
        }
    )

    min_active_for_mature = max(1, int(min_mature_segment_days * 0.70))
    mature_segments = [
        seg
        for seg in segments
        if seg["span_days"] >= min_mature_segment_days and seg["active_days"] >= min_active_for_mature
    ]

    if mature_segments:
        selected = mature_segments[-1]  # Most recent mature operational regime
    else:
        selected = max(segments, key=lambda s: (s["active_days"], s["end"]))

    sel_start: pd.Timestamp = selected["start"]
    sel_end: pd.Timestamp = selected["end"]

    post_active_dates = active_dates[active_dates > sel_end]
    post_orders_cnt = int((completed_orders["date"] > sel_end).sum())

    regime_audit: dict[str, Any] = {
        "regime_start": sel_start.strftime("%Y-%m-%d"),
        "regime_end": sel_end.strftime("%Y-%m-%d"),
        "regime_span_days": int(selected["span_days"]),
        "regime_active_days": int(selected["active_days"]),
        "raw_min_date": active_dates[0].strftime("%Y-%m-%d"),
        "raw_max_date": active_dates[-1].strftime("%Y-%m-%d"),
        "segment_count": len(segments),
        "gap_filtered": bool(len(segments) > 1),
        "max_gap_days_detected": int(max_gap_days),
        "isolated_post_regime_days": int(len(post_active_dates)),
        "isolated_post_regime_orders": post_orders_cnt,
        "max_inactive_gap_days": int(max_inactive_gap_days),
        "min_mature_segment_days": int(min_mature_segment_days),
    }
    return sel_start, sel_end, regime_audit


def _assign_temporal_split(dates: pd.Series) -> pd.Series:
    dt = pd.to_datetime(dates)
    max_date = dt.max()
    min_date = dt.min()
    span_days = (max_date - min_date).days + 1

    # Standard 2025 benchmark split from Notebook 03: Train Jan-Sep, Val Oct-Nov, Test Dec
    if min_date.year == 2025 and max_date.year == 2025 and span_days >= 360:
        return pd.Series(
            np.where(
                dt <= pd.Timestamp("2025-09-30"),
                "train",
                np.where(dt <= pd.Timestamp("2025-11-30"), "val", "test"),
            ),
            index=dates.index,
        )

    # Expanding rolling split for future production retraining (75% train, 15% val, 10% test)
    unique_dates = np.sort(dt.unique())
    n_days = len(unique_dates)
    train_end = unique_dates[max(0, int(n_days * 0.75) - 1)]
    val_end = unique_dates[max(0, int(n_days * 0.90) - 1)]
    return pd.Series(
        np.where(dt <= train_end, "train", np.where(dt <= val_end, "val", "test")),
        index=dates.index,
    )


def _to_wib_naive_date(series: pd.Series) -> pd.Series:
    parsed = pd.to_datetime(series)
    if getattr(parsed.dt, "tz", None) is not None:
        parsed = parsed.dt.tz_convert("Asia/Jakarta").dt.tz_localize(None)
    return parsed.dt.floor("D")


def build_unified_training_table(
    dataset: OperationalDataset | None = None,
    export_path: Path | None = UNIFIED_TABLE_PATH,
) -> pd.DataFrame:
    """
    Construct the 1 unified training table (`(date, ingredient_id)` grain) directly from OLTP tables.

    Combines:
    - Ingredient-level demand, waste, opname, restock recency, causal unit cost & horizon targets
      (`target_next_1d_usage_qty`, `target_lead_time_usage_qty`)
    - Outlet-level daily volume, HPP, shrinkage & lagged context (reusable by DS Task A)
    - Category & supplier metadata from replenishment policy
    """
    ds = dataset if dataset is not None else load_operational_data(prefer_db=False)
    ingredients = ds.ingredients.copy()
    orders = ds.orders.copy()
    order_items = ds.order_items.copy()
    logs = ds.inventory_logs.copy()

    orders["created_at"] = pd.to_datetime(orders["created_at"])
    orders["date"] = _to_wib_naive_date(orders["created_at"])
    logs["timestamp"] = pd.to_datetime(logs["timestamp"])
    logs["date"] = _to_wib_naive_date(logs["timestamp"])

    # Exclude DEDUCT rows linked to CANCELLED orders BEFORE operational-regime detection so
    # voided transactions never create fake active days, inflate theoretical HPP, or pollute targets.
    cancelled_order_ids = set(
        orders.loc[orders["status"] == "CANCELLED", "order_id"].dropna().astype(str)
    )
    if "reference_order_id" in logs.columns and cancelled_order_ids:
        is_cancelled_deduct = (
            (logs["mutation_type"] == "DEDUCT")
            & logs["reference_order_id"].notna()
            & logs["reference_order_id"].astype(str).isin(cancelled_order_ids)
        )
        logs = logs.loc[~is_cancelled_deduct].copy()

    min_date, max_date, regime_audit = detect_operational_regime(orders, logs)
    orders = orders[(orders["date"] >= min_date) & (orders["date"] <= max_date)].copy()
    logs = logs[(logs["date"] >= min_date) & (logs["date"] <= max_date)].copy()
    all_dates = pd.date_range(min_date, max_date, freq="D")

    # Identify void stock-restoration RESTOCK logs (`[VOID:...]`) so they do not pollute
    # supplier restock_qty, days_since_last_restock, or latest observed unit cost.
    if "notes" in logs.columns:
        is_void_restock = (
            (logs["mutation_type"] == "RESTOCK")
            & logs["notes"].fillna("").astype(str).str.contains(r"\[VOID:", case=False, regex=True)
        )
    else:
        is_void_restock = pd.Series(False, index=logs.index)

    # ------------------------------------------------------------------
    # 1. Daily Outlet-Level Context (Task A compatible, strictly causal)
    # ------------------------------------------------------------------
    completed_orders = orders[orders["status"] == "COMPLETED"].copy()
    order_rev = order_items.groupby("order_id", as_index=False).agg(
        gross_revenue=("subtotal", "sum"),
        total_cups=("qty", "sum"),
    )
    completed_orders = completed_orders.merge(order_rev, on="order_id", how="left")
    completed_orders["gross_revenue"] = completed_orders["gross_revenue"].fillna(0.0)
    completed_orders["total_cups"] = completed_orders["total_cups"].fillna(0).astype(int)

    outlet_daily = pd.DataFrame({"date": all_dates})
    ord_agg = completed_orders.groupby("date", as_index=False).agg(
        outlet_order_count=("order_id", "count"),
        outlet_total_cups=("total_cups", "sum"),
        outlet_gross_revenue=("gross_revenue", "sum"),
    )
    outlet_daily = outlet_daily.merge(ord_agg, on="date", how="left").fillna(
        {"outlet_order_count": 0, "outlet_total_cups": 0, "outlet_gross_revenue": 0.0}
    )

    logs["abs_qty"] = logs["qty_change"].abs()
    logs["cost_value"] = logs["abs_qty"] * pd.to_numeric(logs["unit_cost_recorded"], errors="coerce").fillna(0.0)
    logs["signed_opname_cost"] = np.where(
        logs["mutation_type"] == "OPNAME_DIFF",
        (-logs["qty_change"]) * pd.to_numeric(logs["unit_cost_recorded"], errors="coerce").fillna(0.0),
        0.0,
    )

    daily_cost_pivot = (
        logs[logs["mutation_type"].isin(["DEDUCT", "WASTE", "OPNAME_DIFF"])]
        .groupby("date", as_index=False)
        .agg(
            outlet_hpp_teoritis=("cost_value", lambda s: s[logs.loc[s.index, "mutation_type"] == "DEDUCT"].sum()),
            outlet_waste_cost=("cost_value", lambda s: s[logs.loc[s.index, "mutation_type"] == "WASTE"].sum()),
            outlet_opname_cost=("signed_opname_cost", "sum"),
        )
    )
    outlet_daily = outlet_daily.merge(daily_cost_pivot, on="date", how="left").fillna(
        {"outlet_hpp_teoritis": 0.0, "outlet_waste_cost": 0.0, "outlet_opname_cost": 0.0}
    )
    outlet_daily["outlet_variance_cost"] = outlet_daily["outlet_waste_cost"] + outlet_daily["outlet_opname_cost"]
    outlet_daily["outlet_hpp_aktual"] = outlet_daily["outlet_hpp_teoritis"] + outlet_daily["outlet_variance_cost"]
    outlet_daily["outlet_shrinkage_pct"] = np.where(
        outlet_daily["outlet_hpp_teoritis"] > 0,
        (outlet_daily["outlet_variance_cost"] / outlet_daily["outlet_hpp_teoritis"]) * 100.0,
        0.0,
    )

    # Strictly causal outlet lag & shifted rolling features (<= t-1)
    outlet_daily = outlet_daily.sort_values("date").reset_index(drop=True)
    outlet_daily["outlet_lag_1d_orders"] = outlet_daily["outlet_order_count"].shift(1)
    outlet_daily["outlet_lag_7d_orders"] = outlet_daily["outlet_order_count"].shift(7)
    outlet_daily["outlet_lag_14d_orders"] = outlet_daily["outlet_order_count"].shift(14)
    outlet_daily["outlet_rolling_7d_orders"] = outlet_daily["outlet_order_count"].shift(1).rolling(7).mean()
    outlet_daily["outlet_rolling_7d_std_orders"] = outlet_daily["outlet_order_count"].shift(1).rolling(7).std()
    outlet_daily["outlet_rolling_14d_orders"] = outlet_daily["outlet_order_count"].shift(1).rolling(14).mean()
    outlet_daily["outlet_lag_1d_hpp_aktual"] = outlet_daily["outlet_hpp_aktual"].shift(1)
    outlet_daily["outlet_lag_7d_hpp_aktual"] = outlet_daily["outlet_hpp_aktual"].shift(7)
    outlet_daily["outlet_rolling_7d_hpp_aktual"] = outlet_daily["outlet_hpp_aktual"].shift(1).rolling(7).mean()
    outlet_daily["outlet_rolling_7d_shrinkage_pct"] = outlet_daily["outlet_shrinkage_pct"].shift(1).rolling(7).mean()

    # ------------------------------------------------------------------
    # 2. Full Cartesian Panel (all_dates x all ingredients)
    # ------------------------------------------------------------------
    ing_cols = [
        "ingredient_id",
        "ingredient_name",
        "category",
        "unit",
        "supplier_id",
        "supplier_name",
        "moq",
        "order_step",
        "shelf_life_days",
        "reorder_point",
        "supplier_lead_time_days",
        "unit_cost",
    ]
    ing_meta = ingredients[ing_cols].copy().rename(columns={"unit_cost": "latest_master_unit_cost"})

    grid = pd.MultiIndex.from_product(
        [all_dates, sorted(ing_meta["ingredient_id"].unique())],
        names=["date", "ingredient_id"],
    ).to_frame(index=False)
    panel = grid.merge(ing_meta, on="ingredient_id", how="left")

    # Daily ingredient usage, waste, opname, restock flag, last recorded cost on day t
    deduct_daily = (
        logs[logs["mutation_type"] == "DEDUCT"]
        .groupby(["date", "ingredient_id"], as_index=False)
        .agg(usage_qty=("abs_qty", "sum"), usage_cost=("cost_value", "sum"))
    )
    waste_daily = (
        logs[logs["mutation_type"] == "WASTE"]
        .groupby(["date", "ingredient_id"], as_index=False)
        .agg(waste_qty=("abs_qty", "sum"))
    )
    opname_daily = (
        logs[logs["mutation_type"] == "OPNAME_DIFF"]
        .groupby(["date", "ingredient_id"], as_index=False)
        .agg(opname_diff_qty=("qty_change", lambda s: (-s).clip(lower=0).sum()))
    )
    restock_daily = (
        logs[(logs["mutation_type"] == "RESTOCK") & (~is_void_restock)]
        .groupby(["date", "ingredient_id"], as_index=False)
        .agg(restock_qty=("qty_change", "sum"))
    )
    daily_last_cost = (
        logs.loc[~is_void_restock]
        .sort_values("timestamp")
        .groupby(["date", "ingredient_id"], as_index=False)["unit_cost_recorded"]
        .last()
        .rename(columns={"unit_cost_recorded": "day_observed_unit_cost"})
    )

    panel = (
        panel.merge(deduct_daily, on=["date", "ingredient_id"], how="left")
        .merge(waste_daily, on=["date", "ingredient_id"], how="left")
        .merge(opname_daily, on=["date", "ingredient_id"], how="left")
        .merge(restock_daily, on=["date", "ingredient_id"], how="left")
        .merge(daily_last_cost, on=["date", "ingredient_id"], how="left")
    )
    for col in ("usage_qty", "usage_cost", "waste_qty", "opname_diff_qty", "restock_qty"):
        panel[col] = panel[col].fillna(0.0)
    panel["total_outflow_qty"] = panel["usage_qty"] + panel["waste_qty"] + panel["opname_diff_qty"]

    # Sort strictly by ingredient_id, date for causal per-SKU computations
    panel = panel.sort_values(["ingredient_id", "date"]).reset_index(drop=True)

    # Per-SKU causal features (<= t-1) and future horizon targets
    sku_frames = []
    for ing_id, grp in panel.groupby("ingredient_id", sort=True):
        g = grp.sort_values("date").copy()
        lead_time = int(g["supplier_lead_time_days"].iloc[0])

        # Causal active unit cost: last known cost strictly <= t-1 (day 1 falls back to master cost without future bfill)
        observed_ffill = g["day_observed_unit_cost"].ffill().fillna(g["latest_master_unit_cost"])
        g["unit_cost_active"] = observed_ffill.shift(1).fillna(observed_ffill.iloc[0])

        # Causal lags & shifted rolling windows [t-w .. t-1]
        g["lag_1d_usage_qty"] = g["usage_qty"].shift(1)
        g["lag_7d_usage_qty"] = g["usage_qty"].shift(7)
        g["lag_14d_usage_qty"] = g["usage_qty"].shift(14)
        g["rolling_7d_usage_mean"] = g["usage_qty"].shift(1).rolling(7).mean()
        g["rolling_7d_usage_std"] = g["usage_qty"].shift(1).rolling(7).std()
        g["rolling_14d_usage_mean"] = g["usage_qty"].shift(1).rolling(14).mean()
        g["rolling_7d_waste_qty"] = g["waste_qty"].shift(1).rolling(7).sum()
        rolling_7d_shrink_qty = (g["waste_qty"] + g["opname_diff_qty"]).shift(1).rolling(7).sum()
        rolling_7d_usage_sum = g["usage_qty"].shift(1).rolling(7).sum()
        g["rolling_7d_shrinkage_rate"] = np.where(
            rolling_7d_usage_sum > 0,
            (rolling_7d_shrink_qty / rolling_7d_usage_sum) * 100.0,
            0.0,
        )

        # Days since last restock strictly < t
        last_restock_date = g["date"].where(g["restock_qty"] > 0).ffill().shift(1)
        g["days_since_last_restock"] = (g["date"] - last_restock_date).dt.days

        # Future targets: H+1 and Lead-Time sum [t+1 .. t+L]
        g["target_next_1d_usage_qty"] = g["usage_qty"].shift(-1)
        future_sum = pd.Series(0.0, index=g.index)
        for step in range(1, lead_time + 1):
            future_sum = future_sum + g["usage_qty"].shift(-step)
        g["target_lead_time_usage_qty"] = future_sum

        # Pure-calendar horizon features (100% known ahead of time, zero leakage)
        next_dates = g["date"] + pd.Timedelta(days=1)
        g["next_1d_day_of_week"] = next_dates.dt.dayofweek
        g["next_1d_is_weekend"] = (next_dates.dt.dayofweek >= 4).astype(int)
        g["next_1d_is_payday"] = ((next_dates.dt.day >= 25) | (next_dates.dt.day <= 5)).astype(int)

        wknd_cnt = np.zeros(len(g), dtype=float)
        pay_cnt = np.zeros(len(g), dtype=float)
        for step in range(1, lead_time + 1):
            f_dt = g["date"] + pd.Timedelta(days=step)
            wknd_cnt += (f_dt.dt.dayofweek >= 4).astype(float).to_numpy()
            pay_cnt += ((f_dt.dt.day >= 25) | (f_dt.dt.day <= 5)).astype(float).to_numpy()
        g["future_lt_weekend_days"] = wknd_cnt
        g["future_lt_payday_days"] = pay_cnt
        g["future_lt_weekend_share"] = np.round(wknd_cnt / max(1, lead_time), 4)
        g["future_lt_payday_share"] = np.round(pay_cnt / max(1, lead_time), 4)

        sku_frames.append(g)

    unified = pd.concat(sku_frames, ignore_index=True)

    # Extract causal key inflation prices (ING01 Espresso & ING03 Susu Creamy) for outlet-level price awareness
    espresso_price = (
        unified[unified["ingredient_id"] == "ING01"][["date", "unit_cost_active"]]
        .rename(columns={"unit_cost_active": "active_espresso_unit_cost"})
    )
    creamy_price = (
        unified[unified["ingredient_id"] == "ING03"][["date", "unit_cost_active"]]
        .rename(columns={"unit_cost_active": "active_creamy_milk_unit_cost"})
    )

    unified = (
        unified.merge(outlet_daily, on="date", how="left")
        .merge(espresso_price, on="date", how="left")
        .merge(creamy_price, on="date", how="left")
    )

    # Calendar & cyclical features known prior to day t
    unified["day_of_week"] = unified["date"].dt.dayofweek
    unified["month"] = unified["date"].dt.month
    unified["is_weekend"] = (unified["day_of_week"] >= 4).astype(int)  # Fri-Sun peak
    unified["is_payday"] = ((unified["date"].dt.day >= 25) | (unified["date"].dt.day <= 5)).astype(int)
    unified["dow_sin"] = np.round(np.sin(2 * np.pi * unified["day_of_week"] / 7.0), 4)
    unified["dow_cos"] = np.round(np.cos(2 * np.pi * unified["day_of_week"] / 7.0), 4)
    unified["month_sin"] = np.round(np.sin(2 * np.pi * (unified["month"] - 1) / 12.0), 4)
    unified["month_cos"] = np.round(np.cos(2 * np.pi * (unified["month"] - 1) / 12.0), 4)

    unified["dataset_split"] = _assign_temporal_split(unified["date"])
    unified = unified.drop(columns=["day_observed_unit_cost", "latest_master_unit_cost"])
    unified = unified.sort_values(["date", "ingredient_id"]).reset_index(drop=True)
    unified["date"] = unified["date"].dt.strftime("%Y-%m-%d")
    unified.attrs["regime_audit"] = regime_audit

    verify_anti_leakage(unified)

    if export_path is not None:
        export_path.parent.mkdir(parents=True, exist_ok=True)
        unified.to_csv(export_path, index=False)

    return unified


def verify_anti_leakage(df: pd.DataFrame) -> dict[str, Any]:
    """Automated assertion gate verifying zero target leakage, grid continuity, and causal integrity."""
    assert not df.duplicated(subset=["date", "ingredient_id"]).any(), "Duplikasi PK (date, ingredient_id) terdeteksi!"

    n_dates = df["date"].nunique()
    n_skus = df["ingredient_id"].nunique()
    assert len(df) == n_dates * n_skus, (
        f"Grid panel tidak kontinu: {len(df)} != {n_dates} hari x {n_skus} bahan."
    )

    # Verify shifted rolling_7d_usage_mean strictly equals mean of [t-7..t-1], never includes t
    sample_ing = df[df["ingredient_id"] == "ING01"].sort_values("date").reset_index(drop=True)
    if len(sample_ing) > 15:
        expected_r7 = sample_ing["usage_qty"].iloc[7:14].mean()
        actual_r7 = sample_ing["rolling_7d_usage_mean"].iloc[14]
        assert np.isclose(expected_r7, actual_r7, atol=1e-6), (
            f"Leakage terdeteksi pada rolling_7d_usage_mean: expected {expected_r7}, got {actual_r7}"
        )

        # Verify outlet_rolling_7d_orders strictly equals mean of [t-7..t-1]
        expected_ord_r7 = sample_ing["outlet_order_count"].iloc[7:14].mean()
        actual_ord_r7 = sample_ing["outlet_rolling_7d_orders"].iloc[14]
        assert np.isclose(expected_ord_r7, actual_ord_r7, atol=1e-6), (
            f"Leakage terdeteksi pada outlet_rolling_7d_orders: expected {expected_ord_r7}, got {actual_ord_r7}"
        )

        # Verify target_next_1d_usage_qty == usage_qty(t+1)
        assert np.isclose(
            sample_ing["target_next_1d_usage_qty"].iloc[10],
            sample_ing["usage_qty"].iloc[11],
            atol=1e-6,
        ), "Integritas target_next_1d_usage_qty gagal!"

        # Verify target_lead_time_usage_qty == sum(usage_qty[t+1..t+L])
        lt = int(sample_ing["supplier_lead_time_days"].iloc[10])
        expected_lt = sample_ing["usage_qty"].iloc[11 : 11 + lt].sum()
        assert np.isclose(
            sample_ing["target_lead_time_usage_qty"].iloc[10],
            expected_lt,
            atol=1e-6,
        ), "Integritas target_lead_time_usage_qty gagal!"

    # Verify chronological ordering and non-empty operational density of dataset_split (anti-ghost-split guard)
    split_dates = df.groupby("dataset_split")["date"].agg(["min", "max"])
    if {"train", "val", "test"}.issubset(split_dates.index):
        assert split_dates.loc["train", "max"] < split_dates.loc["val", "min"], "Train/Val split bocor!"
        assert split_dates.loc["val", "max"] < split_dates.loc["test", "min"], "Val/Test split bocor!"

    daily_outlet = df[["date", "dataset_split", "outlet_order_count"]].drop_duplicates(subset=["date"])
    for sp_name, sp_grp in df.groupby("dataset_split"):
        assert float(sp_grp["usage_qty"].sum()) > 0.0, (
            f"Ghost split terdeteksi: split '{sp_name}' memiliki total usage_qty = 0!"
        )
        sp_daily = daily_outlet[daily_outlet["dataset_split"] == sp_name]
        zero_day_ratio = float((sp_daily["outlet_order_count"] <= 0).mean()) if len(sp_daily) else 1.0
        assert zero_day_ratio < 0.50, (
            f"Ghost split terdeteksi: split '{sp_name}' memiliki {zero_day_ratio * 100:.1f}% hari tanpa order!"
        )

    out: dict[str, Any] = {
        "status": "PASS",
        "rows": int(len(df)),
        "unique_dates": int(n_dates),
        "unique_ingredients": int(n_skus),
        "columns": int(len(df.columns)),
        "splits": df["dataset_split"].value_counts().to_dict(),
    }
    if "regime_audit" in df.attrs and df.attrs["regime_audit"] is not None:
        out["regime_audit"] = df.attrs["regime_audit"]
    return out


if __name__ == "__main__":
    df_out = build_unified_training_table()
    summary = verify_anti_leakage(df_out)
    print("Unified ML Training Table built & verified:", summary)
