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


def _allocate_shared_stock(
    stock_map: dict[str, float],
    recipes_by_menu: dict[str, list[tuple[str, float]]],
    mix_weights: dict[str, float],
) -> tuple[str | None, int, dict[str, int]]:
    """
    Deterministic 2-step shared-stock allocation matching real cafe operations:
    1. Compute strict full-menu limit before the 1st ingredient bottleneck runs out.
    2. Continue proportionally allocating remaining ingredients to still-producible menus
       so cafe service keeps running when a specialty flavor (e.g. Kojo/Matcha) runs out.
    Returns: (first_bottleneck_ing_id, strict_full_menu_portions, realistic_portions_by_menu)
    """
    menu_ids = sorted(recipes_by_menu.keys())
    if not menu_ids:
        return None, 0, {}

    total_w = sum(max(0.0, float(mix_weights.get(m, 0.0))) for m in menu_ids)
    norm_mix = {
        m: (max(0.0, float(mix_weights.get(m, 0.0))) / total_w) if total_w > 0 else (1.0 / len(menu_ids))
        for m in menu_ids
    }

    # 1. Strict full-menu limit (before first ingredient forces any menu out of stock)
    ing_per_cup: dict[str, float] = {}
    for m in menu_ids:
        w = norm_mix[m]
        for iid, qty in recipes_by_menu[m]:
            ing_per_cup[iid] = ing_per_cup.get(iid, 0.0) + (w * qty)

    first_bn_id: str | None = None
    min_total_cups = float("inf")
    for iid in sorted(ing_per_cup.keys()):
        req = ing_per_cup[iid]
        if req <= 0:
            continue
        limit = max(0.0, float(stock_map.get(iid, 0.0))) / req
        if limit < min_total_cups:
            min_total_cups = limit
            first_bn_id = iid

    strict_full_menu_portions = (
        int(math.floor(min_total_cups)) if math.isfinite(min_total_cups) else 0
    )

    # 2. Realistic cafe continuity allocation
    rem = {iid: max(0.0, float(val)) for iid, val in stock_map.items()}
    alloc = {m: 0 for m in menu_ids}

    def can_make(menu_id: str, qty_cups: int = 1) -> bool:
        comps = recipes_by_menu[menu_id]
        if not comps:
            return False
        return all(rem.get(iid, 0.0) + 1e-9 >= qty * qty_cups for iid, qty in comps)

    active = [m for m in menu_ids if can_make(m, 1)]
    while active:
        w_sum = sum(norm_mix[m] for m in active)
        ing_req: dict[str, float] = {}
        for m in active:
            w = norm_mix[m] / w_sum if w_sum > 0 else (1.0 / len(active))
            for iid, qty in recipes_by_menu[m]:
                ing_req[iid] = ing_req.get(iid, 0.0) + (w * qty)

        max_batch = float("inf")
        for iid, req in ing_req.items():
            if req > 0:
                max_batch = min(max_batch, rem.get(iid, 0.0) / req)

        order_by_mix = sorted(active, key=lambda m: (-norm_mix[m], m))
        progressed = False
        if math.isfinite(max_batch) and max_batch >= 1.0:
            for m in order_by_mix:
                w = norm_mix[m] / w_sum if w_sum > 0 else (1.0 / len(active))
                add_q = int(math.floor(max_batch * w))
                if add_q > 0 and can_make(m, add_q):
                    for iid, qty in recipes_by_menu[m]:
                        rem[iid] = max(0.0, rem[iid] - qty * add_q)
                    alloc[m] += add_q
                    progressed = True

        if not progressed:
            for m in order_by_mix:
                if can_make(m, 1):
                    for iid, qty in recipes_by_menu[m]:
                        rem[iid] = max(0.0, rem[iid] - qty)
                    alloc[m] += 1
                    progressed = True

        if not progressed:
            break
        active = [m for m in active if can_make(m, 1)]

    return first_bn_id, strict_full_menu_portions, alloc


def compute_production_capacity(
    ingredients_df: pd.DataFrame,
    recipes_df: pd.DataFrame,
    order_items_df: pd.DataFrame | None = None,
    orders_df: pd.DataFrame | None = None,
    recommended_order_by_ing: dict[str, float] | None = None,
) -> dict[str, Any]:
    """
    Compute 2 complementary production-capacity perspectives from live ingredient stock:
    1. Independent Max Yield per menu + Bottleneck Ingredient + HPP/portion.
    2. Shared-Stock Realistic Allocation (following recent sales mix + cafe continuity)
       for both current stock and post-PO restock scenario.
    """
    if recipes_df is None or len(recipes_df) == 0 or len(ingredients_df) == 0:
        return {"summary": None, "menus": []}

    ing_map: dict[str, dict[str, Any]] = {}
    for _, r in ingredients_df.iterrows():
        iid = str(r["ingredient_id"])
        phys = float(r.get("physical_stock", 0.0) or 0.0)
        res = float(r.get("reserved_stock", 0.0) or 0.0)
        avail = max(0.0, phys - res)
        ing_map[iid] = {
            "name": str(r.get("ingredient_name", iid)),
            "unit": str(r.get("unit", "unit")),
            "unit_cost": float(r.get("unit_cost", 0.0) or 0.0),
            "available_stock": avail,
        }

    # Build menu metadata (name, unit_price) & recent sales mix from order_items (+ orders if available)
    menu_meta: dict[str, dict[str, Any]] = {}
    mix_counts: dict[str, float] = {}
    if order_items_df is not None and len(order_items_df) > 0:
        oi = order_items_df.copy()
        if orders_df is not None and len(orders_df) > 0 and "order_id" in oi.columns and "order_id" in orders_df.columns:
            ord_sub = orders_df[["order_id", "created_at", "status"]].copy()
            ord_sub["created_at"] = pd.to_datetime(ord_sub["created_at"], errors="coerce")
            valid_ord = ord_sub[ord_sub["status"].astype(str).str.upper() == "COMPLETED"]
            if len(valid_ord) > 0:
                max_dt = valid_ord["created_at"].max()
                if pd.notna(max_dt):
                    cutoff = max_dt - pd.Timedelta(days=180)
                    recent_ord = valid_ord[valid_ord["created_at"] >= cutoff]
                    # Only restrict to last 180d when sample size is statistically meaningful
                    # (prevents a few live/test orders after a long calendar gap from distorting sales_mix)
                    if len(recent_ord) >= 100:
                        oi = oi[oi["order_id"].isin(recent_ord["order_id"])]
                    else:
                        oi = oi[oi["order_id"].isin(valid_ord["order_id"])]

        for mid, grp in oi.groupby("menu_id"):
            m_str = str(mid)
            qty_sum = float(pd.to_numeric(grp["qty"], errors="coerce").fillna(0).sum())
            rev_sum = float(pd.to_numeric(grp["subtotal"], errors="coerce").fillna(0).sum())
            if qty_sum > 0:
                price = rev_sum / qty_sum
            else:
                valid_prices = pd.to_numeric(grp["unit_price"], errors="coerce").dropna()
                price = float(valid_prices.iloc[-1]) if len(valid_prices) > 0 else 0.0
            m_name = str(grp["menu_name"].dropna().iloc[-1]) if "menu_name" in grp.columns and len(grp["menu_name"].dropna()) > 0 else m_str
            menu_meta[m_str] = {"menu_name": m_name, "unit_price": round(price, 2)}
            mix_counts[m_str] = max(0.0, qty_sum)

    recipes_by_menu: dict[str, list[tuple[str, float]]] = {}
    for mid, grp in recipes_df.groupby("menu_id"):
        m_str = str(mid)
        comps = [
            (str(r["ingredient_id"]), max(1e-6, float(r["qty_required"])))
            for _, r in grp.iterrows()
        ]
        recipes_by_menu[m_str] = comps
        if m_str not in menu_meta:
            menu_meta[m_str] = {"menu_name": m_str, "unit_price": 0.0}

    total_mix_qty = sum(mix_counts.get(m, 0.0) for m in recipes_by_menu)
    sales_mix = {
        m: (mix_counts.get(m, 0.0) / total_mix_qty) if total_mix_qty > 0 else (1.0 / len(recipes_by_menu))
        for m in recipes_by_menu
    }

    avail_stock_map = {iid: info["available_stock"] for iid, info in ing_map.items()}
    rec_map = recommended_order_by_ing or {}
    post_stock_map = {
        iid: avail_stock_map[iid] + max(0.0, float(rec_map.get(iid, 0.0)))
        for iid in avail_stock_map
    }

    first_bn_cur, strict_cur, shared_cur = _allocate_shared_stock(
        avail_stock_map, recipes_by_menu, sales_mix
    )
    first_bn_post, strict_post, shared_post = _allocate_shared_stock(
        post_stock_map, recipes_by_menu, sales_mix
    )

    menus_out: list[dict[str, Any]] = []
    for m_id, comps in recipes_by_menu.items():
        hpp = sum(qty * ing_map.get(iid, {}).get("unit_cost", 0.0) for iid, qty in comps)
        unit_price = float(menu_meta[m_id]["unit_price"])
        margin_pct = ((unit_price - hpp) / unit_price * 100.0) if unit_price > 0 else 0.0

        readiness = []
        for iid, qty in comps:
            info = ing_map.get(iid, {"name": iid, "unit": "unit", "unit_cost": 0.0, "available_stock": 0.0})
            supp = int(math.floor(info["available_stock"] / qty))
            readiness.append(
                {
                    "ingredient_id": iid,
                    "ingredient_name": info["name"],
                    "qty_required": round(qty, 3),
                    "unit": info["unit"],
                    "available_stock": round(info["available_stock"], 2),
                    "supported_portions": supp,
                    "is_bottleneck": False,
                    "cost_contribution_rp": round(qty * info["unit_cost"], 2),
                }
            )
        readiness.sort(key=lambda x: (x["supported_portions"], x["ingredient_id"]))
        bn_row = readiness[0]
        bn_row["is_bottleneck"] = True
        max_indep = int(bn_row["supported_portions"])

        post_max_indep = min(
            int(math.floor(post_stock_map.get(iid, 0.0) / qty)) for iid, qty in comps
        )

        menus_out.append(
            {
                "menu_id": m_id,
                "menu_name": menu_meta[m_id]["menu_name"],
                "unit_price": round(unit_price, 2),
                "hpp_per_unit": round(hpp, 2),
                "gross_margin_pct": round(margin_pct, 1),
                "sales_mix_pct": round(sales_mix[m_id] * 100.0, 2),
                "max_independent_portions": max_indep,
                "bottleneck_ingredient_id": bn_row["ingredient_id"],
                "bottleneck_ingredient_name": bn_row["ingredient_name"],
                "realistic_shared_portions": int(shared_cur.get(m_id, 0)),
                "post_restock_max_portions": int(post_max_indep),
                "post_restock_shared_portions": int(shared_post.get(m_id, 0)),
                "recipe_readiness": readiness,
            }
        )

    # Sort by criticality: most constrained menu (lowest independent max portions) first
    menus_out.sort(
        key=lambda x: (
            x["max_independent_portions"],
            x["realistic_shared_portions"],
            x["menu_id"],
        )
    )

    tot_cur_portions = sum(m["realistic_shared_portions"] for m in menus_out)
    tot_cur_hpp = round(sum(m["realistic_shared_portions"] * m["hpp_per_unit"] for m in menus_out), 2)
    tot_cur_rev = round(sum(m["realistic_shared_portions"] * m["unit_price"] for m in menus_out), 2)

    tot_post_portions = sum(m["post_restock_shared_portions"] for m in menus_out)
    tot_post_hpp = round(sum(m["post_restock_shared_portions"] * m["hpp_per_unit"] for m in menus_out), 2)
    tot_post_rev = round(sum(m["post_restock_shared_portions"] * m["unit_price"] for m in menus_out), 2)

    most_constrained = menus_out[0] if menus_out else None

    return {
        "summary": {
            "total_menus": len(menus_out),
            "total_realistic_portions_current": int(tot_cur_portions),
            "strict_full_menu_portions_current": int(strict_cur),
            "first_bottleneck_ingredient_id": first_bn_cur,
            "first_bottleneck_ingredient_name": ing_map[first_bn_cur]["name"] if first_bn_cur in ing_map else "-",
            "total_hpp_current_rp": tot_cur_hpp,
            "total_potential_revenue_current_rp": tot_cur_rev,
            "total_gross_profit_current_rp": round(tot_cur_rev - tot_cur_hpp, 2),
            "total_realistic_portions_post_restock": int(tot_post_portions),
            "strict_full_menu_portions_post_restock": int(strict_post),
            "additional_portions_after_restock": int(max(0, tot_post_portions - tot_cur_portions)),
            "post_restock_first_bottleneck_name": ing_map[first_bn_post]["name"] if first_bn_post in ing_map else "-",
            "total_hpp_post_restock_rp": tot_post_hpp,
            "total_potential_revenue_post_restock_rp": tot_post_rev,
            "additional_revenue_after_restock_rp": round(max(0.0, tot_post_rev - tot_cur_rev), 2),
            "most_constrained_menu_name": most_constrained["menu_name"] if most_constrained else "-",
            "most_constrained_max_portions": int(most_constrained["max_independent_portions"]) if most_constrained else 0,
            "most_constrained_bottleneck_name": most_constrained["bottleneck_ingredient_name"] if most_constrained else "-",
        },
        "menus": menus_out,
    }


def generate_replenishment_plan(
    predictions_df: pd.DataFrame,
    ingredients_df: pd.DataFrame,
    policy: dict[str, Any] | None = None,
    evaluation_report: dict[str, Any] | None = None,
    data_source: str = "csv",
    review_period_override: int | None = None,
    include_shrinkage_buffer: bool = True,
    max_shelf_life_ratio_override: float | None = None,
    recipes_df: pd.DataFrame | None = None,
    order_items_df: pd.DataFrame | None = None,
    orders_df: pd.DataFrame | None = None,
    daily_series_by_ing: dict[str, dict[str, Any]] | None = None,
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
            perishable_threshold = int(rules.get("perishable_shelf_life_threshold_days", 30))
            safe_step = max(1.0, order_step)

            # Perishable Shelf-Life Protection (especially 14-day Dairy)
            # Never force +1 MOQ when rounded_qty == 0 (already sufficient or over cap).
            if rounded_qty <= 0:
                recommended_qty = 0.0
            elif shelf_life_days <= perishable_threshold and post_arrival_stock > shelf_life_cap_qty:
                max_safe_order = max(0.0, shelf_life_cap_qty - expected_on_arrival)
                if max_safe_order >= moq:
                    recommended_qty = max(moq, math.floor(max_safe_order / safe_step) * safe_step)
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

        # Calendar-aware 14-day stock simulation using daily Hybrid P50 & P90 series
        ing_series = (daily_series_by_ing or {}).get(ing_id, {})
        hist_21d: list[dict[str, Any]] = ing_series.get("history_21d", [])
        fcast_14d: list[dict[str, Any]] = ing_series.get("forecast_14d", [])

        ref_date_str = str(row.get("date", predictions_df["date"].max()))[:10]
        ref_dt = pd.to_datetime(ref_date_str)
        if not fcast_14d:
            fcast_14d = []
            for step in range(1, 15):
                fk = ref_dt + pd.Timedelta(days=step)
                fcast_14d.append(
                    {
                        "date": fk.strftime("%Y-%m-%d"),
                        "day_offset": step,
                        "pred_p50": round(avg_daily_demand, 1),
                        "pred_p90": round(avg_daily_demand * 1.25, 1),
                        "is_weekend": 1 if fk.dayofweek >= 4 else 0,
                        "is_payday": 1 if (fk.day >= 25 or fk.day <= 5) else 0,
                    }
                )

        lt_slice = fcast_14d[: max(1, lead_time_days)]
        lt_weekend_days = int(sum(int(d["is_weekend"]) for d in lt_slice))
        lt_payday_days = int(sum(int(d["is_payday"]) for d in lt_slice))

        stock_sim_14d: list[dict[str, Any]] = [
            {
                "day_offset": 0,
                "date": ref_date_str,
                "is_weekend": 1 if ref_dt.dayofweek >= 4 else 0,
                "is_payday": 1 if (ref_dt.day >= 25 or ref_dt.day <= 5) else 0,
                "stock_no_order_p50": round(available_stock, 1),
                "stock_with_order_p50": round(available_stock, 1),
                "stock_with_order_p90": round(available_stock, 1),
            }
        ]
        sim_no_p50 = available_stock
        sim_with_p50 = available_stock
        sim_with_p90 = available_stock
        projected_stockout_date: str | None = None

        for pt in fcast_14d:
            d_off = int(pt["day_offset"])
            dem_p50 = float(pt["pred_p50"]) * shrink_multiplier
            dem_p90 = float(pt["pred_p90"]) * shrink_multiplier

            sim_no_p50 = max(0.0, sim_no_p50 - dem_p50)
            if sim_no_p50 <= 0.0 and projected_stockout_date is None:
                projected_stockout_date = str(pt["date"])

            sim_with_p50 = max(0.0, sim_with_p50 - dem_p50)
            sim_with_p90 = max(0.0, sim_with_p90 - dem_p90)
            if d_off == lead_time_days and recommended_qty > 0:
                sim_with_p50 += recommended_qty
                sim_with_p90 += recommended_qty

            stock_sim_14d.append(
                {
                    "day_offset": d_off,
                    "date": str(pt["date"]),
                    "is_weekend": int(pt["is_weekend"]),
                    "is_payday": int(pt["is_payday"]),
                    "stock_no_order_p50": round(sim_no_p50, 1),
                    "stock_with_order_p50": round(sim_with_p50, 1),
                    "stock_with_order_p90": round(sim_with_p90, 1),
                }
            )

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
                "review_period_days": review_days,
                "review_period_demand": round(avg_daily_demand * review_days, 2),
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
                "lead_time_weekend_days": lt_weekend_days,
                "lead_time_payday_days": lt_payday_days,
                "projected_stockout_date": projected_stockout_date,
                "sku_test_wape_pct": sku_wape_pct,
                "confidence_score": confidence_score,
                "demand_history_21d": hist_21d,
                "demand_forecast_14d": fcast_14d,
                "stock_simulation_14d": stock_sim_14d,
            }
        )

        # Build 7-day stock projection curve (using calendar-aware simulation)
        for sim_pt in stock_sim_14d[:8]:
            projections_7d.append(
                {
                    "ingredient_id": ing_id,
                    "ingredient_name": str(row["ingredient_name"]),
                    "category": proc["category"],
                    "day_offset": int(sim_pt["day_offset"]),
                    "stock_without_restock": float(sim_pt["stock_no_order_p50"]),
                    "stock_with_restock": float(sim_pt["stock_with_order_p50"]),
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

    production_capacity = (
        compute_production_capacity(
            ingredients_df=ingredients_df,
            recipes_df=recipes_df,
            order_items_df=order_items_df,
            orders_df=orders_df,
            recommended_order_by_ing={
                it["ingredient_id"]: float(it["recommended_order_qty"]) for it in items
            },
        )
        if recipes_df is not None and len(recipes_df) > 0
        else None
    )

    return {
        "schema_version": "1.0.0",
        "generated_at": datetime.now(WIB).isoformat(timespec="seconds"),
        "forecast_reference_date": str(predictions_df["date"].max()),
        "data_source": data_source,
        "model_architecture": "Parsimonious Residual Hybrid (Empirical Bayes Adaptive Calendar + Regularized XGBoost Residual & Quantile P90)",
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
        "production_capacity": production_capacity,
    }
