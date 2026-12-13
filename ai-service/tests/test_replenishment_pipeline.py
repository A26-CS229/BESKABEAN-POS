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
from src.data_loader import load_operational_data
from src.paths import EVAL_REPORT_PATH, LATEST_OUTPUT_PATH, MODEL_BUNDLE_PATH, POLICY_PATH
from src.policy_store import (
    delete_supplier,
    load_policy,
    update_ingredient_procurement,
    upsert_supplier,
)
from src.replenishment_engine import generate_replenishment_plan, simulate_cost_valuation
from src.unified_feature_store import build_unified_training_table, verify_anti_leakage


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
    assert qg["hybrid_lead_time_wape_pct"] < qg["naive_lead_time_wape_pct"]
    assert qg["hybrid_next_1d_wape_pct"] < qg["naive_next_1d_wape_pct"]

    lt_test = report["horizons"]["lead_time"]["splits"]["test"]
    assert lt_test["hybrid_ensemble"]["wape_pct"] <= lt_test["statistical_ts"]["wape_pct"]
    assert lt_test["hybrid_ensemble"]["wape_pct"] <= lt_test["global_xgboost"]["wape_pct"]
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
