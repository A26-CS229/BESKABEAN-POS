"""Automated test suite for BeskaBean Hybrid Replenishment AI Service."""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import joblib
import pandas as pd
import pytest
from fastapi.testclient import TestClient

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = AI_SERVICE_DIR.parent
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from api import app
from src.data_loader import OperationalDataset, _normalize_postgres_url, load_operational_data
from src.paths import EVAL_REPORT_PATH, LATEST_OUTPUT_PATH, MODEL_BUNDLE_PATH, POLICY_PATH
from src.policy_store import (
    delete_supplier,
    load_policy,
    update_ingredient_procurement,
    upsert_supplier,
)
from src.replenishment_engine import (
    compute_production_capacity,
    generate_replenishment_plan,
    simulate_cost_valuation,
)
from src.unified_feature_store import (
    build_unified_training_table,
    detect_operational_regime,
    verify_anti_leakage,
)


def test_unified_training_table_and_anti_leakage() -> None:
    dataset = load_operational_data(prefer_db=False)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    gate = verify_anti_leakage(unified_df)

    assert gate["status"] == "PASS"
    assert gate["rows"] == 3650
    assert gate["unique_dates"] == 365
    assert gate["unique_ingredients"] == 10
    assert {"outlet_rolling_7d_orders", "outlet_hpp_aktual", "future_lt_weekend_days", "category", "supplier_id"}.issubset(
        unified_df.columns
    )


def test_hybrid_model_quality_gate_and_quantiles() -> None:
    assert MODEL_BUNDLE_PATH.exists(), "Model bundle belum dibuat (jalankan train_pipeline.py)."
    assert EVAL_REPORT_PATH.exists(), "Evaluation report belum dibuat."
    assert LATEST_OUTPUT_PATH.exists(), "Latest replenishment output JSON belum dibuat."

    report = json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
    qg = report["quality_gate"]
    assert qg["passed"] is True
    assert qg["hybrid_lead_time_wape_pct"] < qg["ma14_lead_time_wape_pct"]
    assert qg["hybrid_next_1d_wape_pct"] < qg["ma14_next_1d_wape_pct"]
    assert qg["hybrid_lead_time_wape_pct"] <= qg["calendar_lookup_lead_time_wape_pct"] + 0.15
    assert qg["hybrid_next_1d_wape_pct"] <= qg["calendar_lookup_next_1d_wape_pct"] + 0.15

    lt_test = report["horizons"]["lead_time"]["splits"]["test"]
    assert lt_test["hybrid_ensemble"]["wape_pct"] < lt_test["standalone_xgboost"]["wape_pct"]
    assert abs(lt_test["hybrid_ensemble"]["bias_pct"]) < 4.0
    assert 80.0 <= lt_test["hybrid_ensemble"]["p90_coverage_pct"] <= 98.0

    # Verify latest predictions satisfy non-negativity and P90 >= P50
    bundle = joblib.load(MODEL_BUNDLE_PATH)
    dataset = load_operational_data(prefer_db=False)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    preds = bundle["forecaster"].predict_latest(unified_df)
    assert len(preds) == 10
    assert (preds["pred_next_1d_p50"] >= 0).all()
    assert (preds["pred_next_1d_p90"] >= preds["pred_next_1d_p50"]).all()
    assert (preds["pred_lead_time_p90"] >= preds["pred_lead_time_p50"]).all()


def test_replenishment_optimizer_available_stock_moq_and_shelf_life() -> None:
    bundle = joblib.load(MODEL_BUNDLE_PATH)
    dataset = load_operational_data(prefer_db=False)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    preds = bundle["forecaster"].predict_latest(unified_df)

    # Simulate very long review period (14d) to verify perishable 14-day dairy triggers shelf-life protection
    plan = generate_replenishment_plan(
        predictions_df=preds,
        ingredients_df=dataset.ingredients,
        policy=load_policy(),
        evaluation_report=bundle.get("evaluation_report"),
        data_source="csv",
        review_period_override=14,
    )

    assert len(plan["items"]) == 10
    assert len(plan["by_category"]) >= 5
    assert len(plan["by_supplier"]) == 5

    for item in plan["items"]:
        expected_avail = max(0.0, round(item["physical_stock"] - item["reserved_stock"], 2))
        assert abs(item["available_stock"] - expected_avail) <= 0.05
        if item["recommended_order_qty"] > 0:
            assert item["recommended_order_qty"] >= item["moq"]

    dairy_14d = [it for it in plan["items"] if it["ingredient_id"] in ("ING02", "ING03")]
    assert len(dairy_14d) == 2
    for milk in dairy_14d:
        # Shelf-life cap ensures recommended quantity doesn't blindly order 14 full days on top of existing stock
        assert milk["recommended_order_qty"] <= milk["shelf_life_cap_qty"] + milk["moq"]

    for sup in plan["by_supplier"]:
        assert "PURCHASE ORDER" in sup["whatsapp_draft"]


def test_hpp_valuation_moving_average_vs_fifo() -> None:
    # 1 July 2025 Espresso Blend Beska inflation case: Rp 220 -> Rp 233.20/g
    sim = simulate_cost_valuation(
        initial_stock=4000,
        initial_unit_cost=220.0,
        restock_qty=5000,
        restock_unit_cost=233.2,
        usage_qty=5500,
    )
    total_in_value = (4000 * 220.0) + (5000 * 233.2)

    assert sim["moving_average"]["new_active_unit_cost"] == pytest.approx(227.33, abs=0.02)
    assert sim["moving_average"]["realized_hpp"] == pytest.approx(1250333.33, abs=5.0)
    assert sim["fifo"]["used_from_old_batch"] == 4000.0
    assert sim["fifo"]["used_from_new_batch"] == 1500.0
    assert sim["fifo"]["realized_hpp"] == pytest.approx(1229800.0, abs=1.0)
    assert sim["hpp_difference_ma_minus_fifo"] > 0

    # Conservation of inventory cost holds under both valuation methods
    ma_total = sim["moving_average"]["realized_hpp"] + sim["moving_average"]["ending_inventory_value"]
    fifo_total = sim["fifo"]["realized_hpp"] + sim["fifo"]["ending_inventory_value"]
    assert ma_total == pytest.approx(total_in_value, abs=5.0)
    assert fifo_total == pytest.approx(total_in_value, abs=1.0)


def test_policy_supplier_crud_isolated(tmp_path: Path) -> None:
    tmp_policy = tmp_path / "replenishment_policy.json"
    shutil.copy2(POLICY_PATH, tmp_policy)

    created = upsert_supplier(
        {
            "supplier_id": "SUP99",
            "supplier_name": "PT Uji Pemasok Sementara",
            "category_focus": ["coffee"],
            "lead_time_days": 2,
        },
        path=tmp_policy,
    )
    assert created["supplier_id"] == "SUP99"

    # Cannot delete supplier currently linked to ING01
    with pytest.raises(ValueError):
        delete_supplier("SUP01", path=tmp_policy)

    # Can remap ING01 -> SUP99, then remap back -> delete SUP99
    updated = update_ingredient_procurement("ING01", {"supplier_id": "SUP99", "moq": 6000}, path=tmp_policy)
    assert updated["supplier_id"] == "SUP99"
    assert updated["moq"] == 6000.0

    update_ingredient_procurement("ING01", {"supplier_id": "SUP01", "moq": 5000}, path=tmp_policy)
    assert delete_supplier("SUP99", path=tmp_policy) is True


def test_rag_md_aligned_with_policy_suppliers() -> None:
    policy = load_policy()
    rag_text = (REPO_ROOT / "data" / "RAG.md").read_text(encoding="utf-8")

    for sup in policy["suppliers"]:
        assert sup["supplier_id"] in rag_text, f"{sup['supplier_id']} belum sinkron di data/RAG.md"
        assert sup["supplier_name"] in rag_text, f"{sup['supplier_name']} belum sinkron di data/RAG.md"

    for ing_id in policy["ingredient_procurement"]:
        assert ing_id in rag_text, f"{ing_id} belum sinkron di data/RAG.md"


def test_fastapi_endpoints() -> None:
    client = TestClient(app)

    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.json()["model_ready"] is True

    r_rep = client.get("/api/v1/replenishment")
    assert r_rep.status_code == 200
    body = r_rep.json()
    assert len(body["items"]) == 10
    assert len(body["by_supplier"]) == 5
    assert "summary" in body

    r_eval = client.get("/api/v1/evaluation")
    assert r_eval.status_code == 200
    assert r_eval.json()["quality_gate"]["passed"] is True

    r_sup = client.get("/api/v1/suppliers")
    assert r_sup.status_code == 200
    assert len(r_sup.json()["suppliers"]) >= 5

    r_sim = client.post(
        "/api/v1/hpp/simulate",
        json={
            "initial_stock": 4000,
            "initial_unit_cost": 220,
            "restock_qty": 5000,
            "restock_unit_cost": 233.2,
            "usage_qty": 5500,
        },
    )
    assert r_sim.status_code == 200
    assert r_sim.json()["fifo"]["realized_hpp"] == pytest.approx(1229800.0, abs=1.0)


def test_production_capacity_conservation_and_bottlenecks() -> None:
    dataset = load_operational_data(prefer_db=False)
    latest = json.loads(LATEST_OUTPUT_PATH.read_text(encoding="utf-8"))
    rec_map = {it["ingredient_id"]: float(it["recommended_order_qty"]) for it in latest["items"]}

    cap = compute_production_capacity(
        ingredients_df=dataset.ingredients,
        recipes_df=dataset.recipes,
        order_items_df=dataset.order_items,
        orders_df=dataset.orders,
        recommended_order_by_ing=rec_map,
    )
    assert cap["summary"] is not None
    assert len(cap["menus"]) == 10

    # Conservation check: realistic shared-stock allocation must never exceed available stock of any ingredient
    avail = {
        str(r["ingredient_id"]): max(0.0, float(r["physical_stock"]) - float(r["reserved_stock"]))
        for _, r in dataset.ingredients.iterrows()
    }
    used = {iid: 0.0 for iid in avail}
    for m in cap["menus"]:
        portions = m["realistic_shared_portions"]
        assert 0 <= portions <= m["max_independent_portions"]
        assert m["hpp_per_unit"] > 0
        for comp in m["recipe_readiness"]:
            used[comp["ingredient_id"]] += portions * comp["qty_required"]
    for iid, req_total in used.items():
        assert req_total <= avail[iid] + 1e-6, f"Over-allocated {iid}: {req_total} > {avail[iid]}"

    # Post-restock capacity must strictly improve over current constrained stock
    s = cap["summary"]
    assert s["total_realistic_portions_current"] > 0
    assert s["total_realistic_portions_post_restock"] > s["total_realistic_portions_current"]
    assert s["additional_portions_after_restock"] > 0
    assert s["total_hpp_current_rp"] > 0
    assert s["total_potential_revenue_current_rp"] > s["total_hpp_current_rp"]


def test_continuous_21d_history_and_14d_calendar_aware_series() -> None:
    latest = json.loads(LATEST_OUTPUT_PATH.read_text(encoding="utf-8"))
    assert len(latest["items"]) == 10
    for item in latest["items"]:
        hist = item["demand_history_21d"]
        fcast = item["demand_forecast_14d"]
        sim = item["stock_simulation_14d"]
        assert len(hist) == 21
        assert len(fcast) == 14
        assert len(sim) == 15  # H0 .. H14

        # Predictions must be calendar-aware (varying between weekday vs weekend/payday) and P90 >= P50
        p50_vals = [p["pred_p50"] for p in fcast]
        assert max(p50_vals) > min(p50_vals), f"{item['ingredient_id']} forecast is unexpectedly flat"
        for pt in fcast:
            assert pt["pred_p90"] >= pt["pred_p50"] >= 0


def test_normalize_postgres_url_preserves_sslmode_and_strips_pgbouncer() -> None:
    # Remote Supabase transaction pooler URL: strip pgbouncer/connection_limit, auto-add sslmode=require
    pooler = "postgresql://postgres.ref:p%40ss@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"
    norm_pooler = _normalize_postgres_url(pooler)
    assert "pgbouncer=" not in norm_pooler
    assert "connection_limit=" not in norm_pooler
    assert "sslmode=require" in norm_pooler
    assert "p%40ss" in norm_pooler

    # Existing sslmode & legacy postgres:// scheme preserved and normalized
    legacy = "postgres://user:pass@db.example.supabase.co:5432/postgres?pgbouncer=true&sslmode=verify-full&application_name=beskabean"
    norm_legacy = _normalize_postgres_url(legacy)
    assert norm_legacy.startswith("postgresql://")
    assert "pgbouncer=" not in norm_legacy
    assert "sslmode=verify-full" in norm_legacy
    assert "application_name=beskabean" in norm_legacy

    # Local dev host should not be forced into sslmode=require
    local = "postgresql://postgres:postgres@localhost:54322/postgres?pgbouncer=true"
    norm_local = _normalize_postgres_url(local)
    assert "pgbouncer=" not in norm_local
    assert "sslmode=" not in norm_local


def test_operational_regime_isolates_long_gap_and_2026_live_orders() -> None:
    """
    Regression test for critical bug: seeded 2025 DB + a few live/test POS orders in Dec 2026
    must NOT create ~350 fake zero-demand days or push Val/Test into empty ghost periods.
    """
    base_ds = load_operational_data(prefer_db=False)

    extra_orders = pd.DataFrame(
        [
            {"order_id": "ORD_TEST_26_1", "created_at": "2026-12-15 10:15:00", "status": "COMPLETED", "order_channel": "Dine-in", "discount_amount": 0.0},
            {"order_id": "ORD_TEST_26_2", "created_at": "2026-12-17 14:20:00", "status": "COMPLETED", "order_channel": "Takeaway", "discount_amount": 0.0},
            {"order_id": "ORD_TEST_26_3", "created_at": "2026-12-18 19:05:00", "status": "COMPLETED", "order_channel": "Dine-in", "discount_amount": 0.0},
        ]
    )
    extra_items = pd.DataFrame(
        [
            {"item_id": "ITM_TEST_26_1", "order_id": "ORD_TEST_26_1", "menu_id": "MN01", "menu_name": "Kopi Beska Creamy", "qty": 2, "unit_price": 24000.0, "subtotal": 48000.0},
            {"item_id": "ITM_TEST_26_2", "order_id": "ORD_TEST_26_2", "menu_id": "MN01", "menu_name": "Kopi Beska Creamy", "qty": 1, "unit_price": 24000.0, "subtotal": 24000.0},
            {"item_id": "ITM_TEST_26_3", "order_id": "ORD_TEST_26_3", "menu_id": "MN01", "menu_name": "Kopi Beska Creamy", "qty": 1, "unit_price": 24000.0, "subtotal": 24000.0},
        ]
    )
    extra_logs = pd.DataFrame(
        [
            {"log_id": "LOG_TEST_26_1", "ingredient_id": "ING01", "mutation_type": "DEDUCT", "qty_change": -36.0, "unit_cost_recorded": 233.2, "reference_order_id": "ORD_TEST_26_1", "notes": "POS test", "timestamp": "2026-12-15 10:15:00"},
            {"log_id": "LOG_TEST_26_2", "ingredient_id": "ING01", "mutation_type": "DEDUCT", "qty_change": -18.0, "unit_cost_recorded": 233.2, "reference_order_id": "ORD_TEST_26_2", "notes": "POS test", "timestamp": "2026-12-17 14:20:00"},
            {"log_id": "LOG_TEST_26_3", "ingredient_id": "ING01", "mutation_type": "DEDUCT", "qty_change": -18.0, "unit_cost_recorded": 233.2, "reference_order_id": "ORD_TEST_26_3", "notes": "POS test", "timestamp": "2026-12-18 19:05:00"},
        ]
    )

    gap_ds = OperationalDataset(
        ingredients=base_ds.ingredients.copy(),
        recipes=base_ds.recipes.copy(),
        orders=pd.concat([base_ds.orders, extra_orders], ignore_index=True),
        order_items=pd.concat([base_ds.order_items, extra_items], ignore_index=True),
        inventory_logs=pd.concat([base_ds.inventory_logs, extra_logs], ignore_index=True),
        source="postgres",
        source_detail="Simulated 2025 seed + Dec 2026 live test orders",
    )

    unified = build_unified_training_table(dataset=gap_ds, export_path=None)
    gate = verify_anti_leakage(unified)

    # Historical 2025 regime remains clean: 365 days x 10 ingredients, zero ghost gap rows
    assert gate["status"] == "PASS"
    assert gate["rows"] == 3650
    assert gate["unique_dates"] == 365
    assert unified["date"].min() == "2025-01-01"
    assert unified["date"].max() == "2025-12-31"
    assert gate["splits"] == {"train": 2730, "val": 610, "test": 310}

    # Regime audit transparently reports the gap & isolated live/test orders
    audit = gate["regime_audit"]
    assert audit["gap_filtered"] is True
    assert audit["max_gap_days_detected"] >= 340
    assert audit["isolated_post_regime_days"] == 3
    assert audit["isolated_post_regime_orders"] == 3
    assert audit["raw_max_date"] == "2026-12-18"

    # Production capacity sales_mix must NOT collapse to only MN01 from the 3 Dec 2026 test orders
    cap = compute_production_capacity(
        ingredients_df=gap_ds.ingredients,
        recipes_df=gap_ds.recipes,
        order_items_df=gap_ds.order_items,
        orders_df=gap_ds.orders,
    )
    assert len(cap["menus"]) == 10
    assert all(m["sales_mix_pct"] > 0 for m in cap["menus"])


def test_operational_regime_promotes_matured_new_segment_and_rejects_ghost_split() -> None:
    # 1. Once a new post-gap live regime matures (>= 60 continuous operational days), it is automatically selected
    old_dates = pd.date_range("2025-01-01", "2025-12-31", freq="D")
    new_dates = pd.date_range("2026-10-01", "2026-12-18", freq="D")  # 79 continuous days >= 60
    all_ord_dates = pd.concat([pd.Series(old_dates), pd.Series(new_dates)], ignore_index=True)
    synth_orders = pd.DataFrame({"date": all_ord_dates, "status": "COMPLETED"})
    synth_logs = pd.DataFrame({"date": all_ord_dates, "mutation_type": "DEDUCT"})

    sel_start, sel_end, audit = detect_operational_regime(synth_orders, synth_logs)
    assert sel_start == pd.Timestamp("2026-10-01")
    assert sel_end == pd.Timestamp("2026-12-18")
    assert audit["gap_filtered"] is True
    assert audit["isolated_post_regime_days"] == 0

    # 2. Anti-ghost-split guard in verify_anti_leakage must raise if any split is all-zero
    dataset = load_operational_data(prefer_db=False)
    unified = build_unified_training_table(dataset=dataset, export_path=None)
    corrupted = unified.copy()
    corrupted.loc[corrupted["dataset_split"] == "val", ["usage_qty", "outlet_order_count"]] = 0.0
    with pytest.raises(AssertionError, match="Ghost split"):
        verify_anti_leakage(corrupted)




