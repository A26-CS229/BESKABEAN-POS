"""Inventory Replenishment Optimizer & HPP Valuation Engine (Moving Average vs FIFO)."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

import numpy as np
import pandas as pd

from .policy_store import get_ingredient_procurement, load_policy

WIB = timezone(timedelta(hours=7))


def simulate_cost_valuation(
    initial_stock: float,
    initial_unit_cost: float,
    restock_qty: float,
    restock_unit_cost: float,
    usage_qty: float,
) -> dict[str, Any]:
    """
    Compare Moving Average (Weighted Average Cost) vs FIFO when supplier prices change.

    Demonstrates the 3 HPP phases:
    1. Pre-sale (estimasi modal sebelum restock baru)
    2. Restock (update valuasi biaya saat pasokan baru masuk)
    3. Realized Transaction (HPP terealisasi saat pemakaian bahan `usage_qty`)
    """
    init_qty = max(0.0, float(initial_stock))
    init_cost = max(0.0, float(initial_unit_cost))
    add_qty = max(0.0, float(restock_qty))
    add_cost = max(0.0, float(restock_unit_cost))
    total_available = init_qty + add_qty
    used = min(max(0.0, float(usage_qty)), total_available)

    # 1. Moving Average (Weighted Average Cost)
    if total_available > 0:
        ma_unit_cost = ((init_qty * init_cost) + (add_qty * add_cost)) / total_available
    else:
        ma_unit_cost = add_cost
    ma_realized_hpp = used * ma_unit_cost
    ma_ending_stock = total_available - used
    ma_ending_value = ma_ending_stock * ma_unit_cost

    # 2. FIFO (habiskan batch lama dulu, baru batch baru)
    used_from_old = min(used, init_qty)
    used_from_new = max(0.0, used - used_from_old)
    fifo_realized_hpp = (used_from_old * init_cost) + (used_from_new * add_cost)
    fifo_effective_unit_cost = (fifo_realized_hpp / used) if used > 0 else init_cost
    rem_old = init_qty - used_from_old
    rem_new = add_qty - used_from_new
    fifo_ending_value = (rem_old * init_cost) + (rem_new * add_cost)
    fifo_next_unit_cost = init_cost if rem_old > 0 else add_cost

    return {
        "inputs": {
            "initial_stock": round(init_qty, 3),
            "initial_unit_cost": round(init_cost, 2),
            "restock_qty": round(add_qty, 3),
            "restock_unit_cost": round(add_cost, 2),
            "usage_qty": round(used, 3),
        },
        "moving_average": {
            "new_active_unit_cost": round(ma_unit_cost, 2),
            "realized_hpp": round(ma_realized_hpp, 2),
            "ending_stock": round(ma_ending_stock, 3),
            "ending_inventory_value": round(ma_ending_value, 2),
        },
        "fifo": {
            "used_from_old_batch": round(used_from_old, 3),
            "used_from_new_batch": round(used_from_new, 3),
            "effective_used_unit_cost": round(fifo_effective_unit_cost, 2),
            "next_active_batch_cost": round(fifo_next_unit_cost, 2),
            "realized_hpp": round(fifo_realized_hpp, 2),
            "ending_stock": round(rem_old + rem_new, 3),
            "ending_inventory_value": round(fifo_ending_value, 2),
            "remaining_batches": [
                {"batch": "Batch Lama", "qty": round(rem_old, 3), "unit_cost": round(init_cost, 2)},
                {"batch": "Batch Baru", "qty": round(rem_new, 3), "unit_cost": round(add_cost, 2)},
            ],
        },
        "hpp_difference_ma_minus_fifo": round(ma_realized_hpp - fifo_realized_hpp, 2),
    }


def _round_to_moq_and_step(raw_qty: float, moq: float, order_step: float) -> float:
    if raw_qty <= 0:
        return 0.0
    step = max(1.0, float(order_step))
    min_q = max(step, float(moq))
    if raw_qty <= min_q:
        return min_q
    return math.ceil(raw_qty / step) * step


def generate_replenishment_plan(
    predictions_df: pd.DataFrame,
    ingredients_df: pd.DataFrame,
    policy: dict[str, Any] | None = None,
    evaluation_report: dict[str, Any] | None = None,
    data_source: str = "csv",
    review_period_override: int | None = None,
    include_shrinkage_buffer: bool = True,
    max_shelf_life_ratio_override: float | None = None,
) -> dict[str, Any]:
    """
    Transform Hybrid ML demand forecasts (P50 & P90) + live stock into structured,
    category-grouped & supplier-grouped replenishment recommendations.
    """
    pol = policy if policy is not None else load_policy()
    rules = pol.get("warehouse_rules", {})
    emergency_ratio = float(rules.get("emergency_rop_ratio_threshold", 0.65))
    shrink_tol = float(rules.get("shrinkage_tolerance_pct", 2.5))
    max_sl_ratio = (
        float(max_shelf_life_ratio_override)
        if max_shelf_life_ratio_override is not None
        else float(rules.get("max_shelf_life_coverage_ratio", 0.70))
    )

    ing_lookup = ingredients_df.set_index("ingredient_id").to_dict(orient="index")
    items: list[dict[str, Any]] = []
    projections_7d: list[dict[str, Any]] = []

    for _, row in predictions_df.sort_values("ingredient_id").iterrows():
        ing_id = str(row["ingredient_id"])
        live = ing_lookup.get(ing_id, {})
        proc = get_ingredient_procurement(
            ing_id,
            policy=pol,
            fallback_category=str(live.get("category", row.get("category", "other"))),
        )

        physical_stock = float(live.get("physical_stock", 0.0))
        reserved_stock = float(live.get("reserved_stock", 0.0))
        available_stock = max(0.0, physical_stock - reserved_stock)
        unit_cost = float(live.get("unit_cost", row.get("unit_cost_active", 0.0)))
        static_rop = float(live.get("reorder_point", row.get("reorder_point", 0.0)))
        shelf_life_days = int(live.get("shelf_life_days", row.get("shelf_life_days", 30)))
        lead_time_days = int(live.get("supplier_lead_time_days", row.get("supplier_lead_time_days", 3)))

        pred_1d_p50 = max(0.1, float(row["pred_next_1d_p50"]))
        pred_1d_p90 = max(pred_1d_p50, float(row["pred_next_1d_p90"]))
        pred_lt_p50 = max(pred_1d_p50 * lead_time_days * 0.5, float(row["pred_lead_time_p50"]))
        pred_lt_p90 = max(pred_lt_p50, float(row["pred_lead_time_p90"]))
        rolling_std = float(row.get("rolling_7d_usage_std", 0.0) or 0.0)
        rolling_shrink_pct = float(row.get("rolling_7d_shrinkage_rate", 0.0) or 0.0)

        # Effective daily consumption rate (with controlled shrinkage buffer <= tolerance)
        shrink_multiplier = (
            1.0 + (min(max(0.0, rolling_shrink_pct), shrink_tol) / 100.0)
            if include_shrinkage_buffer
            else 1.0
        )
        avg_daily_demand = max(pred_1d_p50, pred_lt_p50 / max(1, lead_time_days)) * shrink_multiplier
        lt_demand_adj = pred_lt_p50 * shrink_multiplier
        lt_p90_adj = pred_lt_p90 * shrink_multiplier

        # Dynamic Safety Stock from P90 quantile spread (with statistical std floor)
        quantile_ss = max(0.0, lt_p90_adj - lt_demand_adj)
        stat_ss_floor = 1.28 * rolling_std * math.sqrt(max(1, lead_time_days))
        dynamic_safety_stock = max(quantile_ss, stat_ss_floor)
        dynamic_rop = lt_demand_adj + dynamic_safety_stock

        days_until_depleted = round(available_stock / max(avg_daily_demand, 1e-3), 1)
        stock_to_dynamic_rop = round(available_stock / max(dynamic_rop, 1e-3), 3)
        stock_to_static_rop = round(available_stock / max(static_rop, 1e-3), 3) if static_rop > 0 else 1.0

        review_days = (
            int(review_period_override)
            if review_period_override is not None
            else int(proc["review_period_days"])
        )
        max_safe_days = min(shelf_life_days * max_sl_ratio, float(proc["max_coverage_days"]))
        shelf_life_cap_qty = max_safe_days * avg_daily_demand

        # Urgency classification aligned with RAG.md emergency rule (<= 65% ROP)
        if available_stock <= (dynamic_rop * emergency_ratio) or days_until_depleted <= lead_time_days:
            urgency = "emergency"
            po_schedule_action = "Emergency Restock Segera (Sabtu/Minggu / Express)"
        elif available_stock <= dynamic_rop or available_stock <= static_rop:
            urgency = "critical"
            po_schedule_action = "Wajib Masuk PO Rutin Terdekat (Senin/Kamis 07:15)"
        elif days_until_depleted <= (lead_time_days + review_days):
            urgency = "warning"
            po_schedule_action = "Jadwalkan di PO Rutin Berikutnya"
        else:
            urgency = "safe"
            po_schedule_action = "Stok Aman — Pantau Harian"

        # Calculate anti-stockout & anti-overstock order quantity
        target_order_up_to = min(
            lt_demand_adj + (avg_daily_demand * review_days) + dynamic_safety_stock,
            shelf_life_cap_qty,
        )
        # Ensure target is at least dynamic_rop when feasible within shelf life
        target_order_up_to = max(target_order_up_to, min(dynamic_rop, shelf_life_cap_qty))

        moq = float(proc["moq"])
        order_step = float(proc["order_step"])
        overstock_risk_note: str | None = None
        shelf_life_capped = False

        if urgency == "safe":
            raw_order_qty = 0.0
            recommended_qty = 0.0
        else:
            raw_order_qty = max(0.0, target_order_up_to - available_stock)
            if raw_order_qty <= 0 and urgency in ("emergency", "critical"):
                # Even if available is near cap, guarantee enough stock through lead time + review
                raw_order_qty = max(0.0, (lt_demand_adj + avg_daily_demand * review_days) - available_stock)

            rounded_qty = _round_to_moq_and_step(raw_order_qty, moq=moq, order_step=order_step)
            expected_on_arrival = max(0.0, available_stock - lt_demand_adj)
            post_arrival_stock = expected_on_arrival + rounded_qty

            # Perishable Shelf-Life Protection (especially 14-day Dairy)
            if shelf_life_days <= 30 and post_arrival_stock > shelf_life_cap_qty:
                max_safe_order = max(0.0, shelf_life_cap_qty - expected_on_arrival)
                if max_safe_order >= moq:
                    recommended_qty = max(moq, math.floor(max_safe_order / order_step) * order_step)
                    shelf_life_capped = True
                    overstock_risk_note = (
                        f"Dibatasi Shelf-Life Cap ({round(max_safe_days, 1)} hari) agar bahan "
                        f"umur simpan {shelf_life_days} hari tidak basi."
                    )
                else:
                    recommended_qty = moq
                    overstock_risk_note = (
                        f"MOQ pemasok ({int(moq)} {row['unit']}) mendekati batas aman umur simpan "
                        f"{shelf_life_days} hari — pertimbangkan split delivery / rotasi FEFO ketat."
                    )
            else:
                recommended_qty = rounded_qty

        estimated_po_cost = round(recommended_qty * unit_cost, 2)
        manual_overstock_upper_cost = round((recommended_qty * 1.35) * unit_cost, 2)
        estimated_overstock_savings = round(max(0.0, manual_overstock_upper_cost - estimated_po_cost), 2)

        # Confidence score derived from SKU test WAPE if available
        confidence_score = 0.90
        sku_wape_pct: float | None = None
        if evaluation_report:
            lt_skus = evaluation_report.get("lead_time", {}).get("per_ingredient_test", [])
            matched = next((s for s in lt_skus if s["ingredient_id"] == ing_id), None)
            if matched:
                sku_wape_pct = float(matched["hybrid_ensemble"]["wape_pct"])
                confidence_score = round(float(np.clip(1.0 - (sku_wape_pct / 100.0), 0.70, 0.99)), 2)

        items.append(
            {
                "ingredient_id": ing_id,
                "ingredient_name": str(row["ingredient_name"]),
                "category": proc["category"],
                "unit": str(row["unit"]),
                "supplier_id": proc["supplier_id"],
                "supplier_name": proc["supplier_name"],
                "delivery_schedule": proc["delivery_schedule"],
                "moq": moq,
                "order_step": order_step,
                "shelf_life_days": shelf_life_days,
                "supplier_lead_time_days": lead_time_days,
                "unit_cost": round(unit_cost, 2),
                "physical_stock": round(physical_stock, 2),
                "reserved_stock": round(reserved_stock, 2),
                "available_stock": round(available_stock, 2),
                "static_rop": round(static_rop, 2),
                "dynamic_rop": round(dynamic_rop, 2),
                "dynamic_safety_stock": round(dynamic_safety_stock, 2),
                "shelf_life_cap_qty": round(shelf_life_cap_qty, 2),
                "pred_next_1d_p50": round(pred_1d_p50, 2),
                "pred_next_1d_p90": round(pred_1d_p90, 2),
                "pred_lead_time_p50": round(lt_demand_adj, 2),
                "pred_lead_time_p90": round(lt_p90_adj, 2),
                "avg_daily_demand": round(avg_daily_demand, 2),
                "days_until_depleted": days_until_depleted,
                "stock_to_dynamic_rop_ratio": stock_to_dynamic_rop,
                "stock_to_static_rop_ratio": stock_to_static_rop,
                "urgency": urgency,
                "po_schedule_action": po_schedule_action,
                "raw_order_qty": round(raw_order_qty, 2),
                "recommended_order_qty": round(recommended_qty, 2),
                "estimated_po_cost_rp": estimated_po_cost,
                "estimated_overstock_savings_rp": estimated_overstock_savings,
                "shelf_life_capped": shelf_life_capped,
                "overstock_risk_note": overstock_risk_note,
                "rolling_7d_shrinkage_rate_pct": round(rolling_shrink_pct, 2),
                "sku_test_wape_pct": sku_wape_pct,
                "confidence_score": confidence_score,
            }
        )

        # Build 7-day stock projection curve (without restock vs with recommended restock arriving on day L)
        sim_no_order = available_stock
        sim_with_order = available_stock
        for day_offset in range(0, 8):
            if day_offset > 0:
                sim_no_order = max(0.0, sim_no_order - avg_daily_demand)
                sim_with_order = max(0.0, sim_with_order - avg_daily_demand)
                if day_offset == lead_time_days and recommended_qty > 0:
                    sim_with_order += recommended_qty
            projections_7d.append(
                {
                    "ingredient_id": ing_id,
                    "ingredient_name": str(row["ingredient_name"]),
                    "category": proc["category"],
                    "day_offset": day_offset,
                    "stock_without_restock": round(sim_no_order, 2),
                    "stock_with_restock": round(sim_with_order, 2),
                    "dynamic_rop": round(dynamic_rop, 2),
                    "shelf_life_cap_qty": round(shelf_life_cap_qty, 2),
                }
            )

    # Sort items by urgency severity then days_until_depleted
    urgency_rank = {"emergency": 0, "critical": 1, "warning": 2, "safe": 3}
    items.sort(key=lambda x: (urgency_rank.get(x["urgency"], 9), x["days_until_depleted"]))

    # Group by Category
    by_category: list[dict[str, Any]] = []
    categories_seen = sorted({it["category"] for it in items})
    for cat in categories_seen:
        cat_items = [it for it in items if it["category"] == cat]
        by_category.append(
            {
                "category": cat,
                "ingredient_count": len(cat_items),
                "urgent_count": sum(1 for it in cat_items if it["urgency"] in ("emergency", "critical")),
                "warning_count": sum(1 for it in cat_items if it["urgency"] == "warning"),
                "safe_count": sum(1 for it in cat_items if it["urgency"] == "safe"),
                "total_estimated_po_cost_rp": round(
                    sum(it["estimated_po_cost_rp"] for it in cat_items), 2
                ),
                "items": cat_items,
            }
        )

    # Group by Supplier (Purchase Order Drafts)
    by_supplier: list[dict[str, Any]] = []
    supplier_ids_seen = sorted({it["supplier_id"] for it in items})
    for sid in supplier_ids_seen:
        sup_items = [it for it in items if it["supplier_id"] == sid]
        order_items = [it for it in sup_items if it["recommended_order_qty"] > 0]
        sup_name = sup_items[0]["supplier_name"]
        schedule = sup_items[0]["delivery_schedule"]
        total_po_rp = round(sum(it["estimated_po_cost_rp"] for it in order_items), 2)

        wa_lines = [
            f"*PURCHASE ORDER — {sup_name.upper()}*",
            "Outlet: BeskaBean Coffee Roastery Cabang UPN Veteran Jakarta",
            f"Jadwal Kirim: {schedule}",
            "",
        ]
        if order_items:
            for it in order_items:
                tag = "[EMERGENCY]" if it["urgency"] == "emergency" else f"[{it['urgency'].upper()}]"
                wa_lines.append(
                    f"• {tag} *{it['ingredient_name']}* ({it['category']}): "
                    f"{int(it['recommended_order_qty']):,} {it['unit']} "
                    f"(Est. Rp {int(it['estimated_po_cost_rp']):,} | Sisa ~{it['days_until_depleted']} hari)"
                )
            wa_lines.append("")
            wa_lines.append(f"*Total Estimasi PO:* Rp {int(total_po_rp):,}")
        else:
            wa_lines.append("Belum ada kebutuhan order mendesak saat ini.")

        by_supplier.append(
            {
                "supplier_id": sid,
                "supplier_name": sup_name,
                "delivery_schedule": schedule,
                "ingredient_count": len(sup_items),
                "order_item_count": len(order_items),
                "urgent_count": sum(1 for it in sup_items if it["urgency"] in ("emergency", "critical")),
                "total_estimated_po_cost_rp": total_po_rp,
                "whatsapp_draft": "\n".join(wa_lines),
                "items": sup_items,
            }
        )

    lt_test_metrics = (
        evaluation_report.get("lead_time", {}).get("splits", {}).get("test", {})
        if evaluation_report
        else {}
    )
    next1d_test_metrics = (
        evaluation_report.get("next_1d", {}).get("splits", {}).get("test", {})
        if evaluation_report
        else {}
    )

    return {
        "schema_version": "1.0.0",
        "generated_at": datetime.now(WIB).isoformat(timespec="seconds"),
        "forecast_reference_date": str(predictions_df["date"].max()),
        "data_source": data_source,
        "model_architecture": "Hybrid (Per-SKU Holt-Winters + Ridge TS & Global Panel XGBoost P50/P90)",
        "valuation_method_default": rules.get("default_valuation_method", "moving_average"),
        "summary": {
            "total_ingredients": len(items),
            "emergency_count": sum(1 for it in items if it["urgency"] == "emergency"),
            "critical_count": sum(1 for it in items if it["urgency"] == "critical"),
            "warning_count": sum(1 for it in items if it["urgency"] == "warning"),
            "safe_count": sum(1 for it in items if it["urgency"] == "safe"),
            "total_estimated_po_cost_rp": round(sum(it["estimated_po_cost_rp"] for it in items), 2),
            "estimated_overstock_savings_rp": round(
                sum(it["estimated_overstock_savings_rp"] for it in items), 2
            ),
            "hybrid_next_1d_wape_pct": next1d_test_metrics.get("hybrid_ensemble", {}).get("wape_pct"),
            "naive_next_1d_wape_pct": next1d_test_metrics.get("seasonal_naive", {}).get("wape_pct"),
            "hybrid_lead_time_wape_pct": lt_test_metrics.get("hybrid_ensemble", {}).get("wape_pct"),
            "naive_lead_time_wape_pct": lt_test_metrics.get("seasonal_naive", {}).get("wape_pct"),
            "hybrid_lead_time_p90_coverage_pct": lt_test_metrics.get("hybrid_ensemble", {}).get(
                "p90_coverage_pct"
            ),
        },
        "items": items,
        "by_category": by_category,
        "by_supplier": by_supplier,
        "projections_7d": projections_7d,
    }
