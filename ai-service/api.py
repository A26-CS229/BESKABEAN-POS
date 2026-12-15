"""Lightweight FastAPI service exposing Hybrid Replenishment AI & Supplier Config endpoints."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import joblib
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

AI_SERVICE_ROOT = Path(__file__).resolve().parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from src.data_loader import load_operational_data
from src.paths import EVAL_REPORT_PATH, LATEST_OUTPUT_PATH, MODEL_BUNDLE_PATH, UNIFIED_TABLE_PATH
from src.policy_store import (
    delete_supplier,
    load_policy,
    update_ingredient_procurement,
    upsert_supplier,
)
from src.replenishment_engine import generate_replenishment_plan, simulate_cost_valuation
from src.train_pipeline import run_batch_retraining
from src.unified_feature_store import build_unified_training_table

app = FastAPI(
    title="BeskaBean Replenishment AI Service",
    version="1.0.0",
    description=(
        "Hybrid Forecasting & Inventory Replenishment API (Per-SKU Time-Series + Global XGBoost P50/P90) "
        "powered by 1 Unified ML Training Table."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SupplierPayload(BaseModel):
    supplier_id: str = Field(..., min_length=2, max_length=20)
    supplier_name: str = Field(..., min_length=2, max_length=120)
    category_focus: list[str] = Field(default_factory=lambda: ["other"])
    lead_time_days: int = Field(default=3, ge=1, le=30)
    delivery_schedule: str = Field(default="Senin & Kamis 07:15 WIB")
    contact_pic: str = Field(default="-")
    contact_phone: str = Field(default="-")
    notes: str = Field(default="")


class ProcurementUpdatePayload(BaseModel):
    category: str | None = None
    supplier_id: str | None = None
    moq: float | None = Field(default=None, gt=0)
    order_step: float | None = Field(default=None, gt=0)
    review_period_days: int | None = Field(default=None, ge=1, le=30)
    max_coverage_days: int | None = Field(default=None, ge=1, le=180)


class ValuationSimPayload(BaseModel):
    initial_stock: float = Field(..., ge=0)
    initial_unit_cost: float = Field(..., ge=0)
    restock_qty: float = Field(..., ge=0)
    restock_unit_cost: float = Field(..., ge=0)
    usage_qty: float = Field(..., ge=0)


def _ensure_model_artifacts() -> None:
    if not MODEL_BUNDLE_PATH.exists() or not LATEST_OUTPUT_PATH.exists():
        run_batch_retraining(prefer_db=False, force_promote=True)


@app.get("/health")
def health() -> dict[str, Any]:
    eval_data = (
        json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        if EVAL_REPORT_PATH.exists()
        else None
    )
    return {
        "status": "ok",
        "model_ready": MODEL_BUNDLE_PATH.exists(),
        "latest_output_ready": LATEST_OUTPUT_PATH.exists(),
        "unified_table_ready": UNIFIED_TABLE_PATH.exists(),
        "model_version": eval_data.get("model_version") if eval_data else None,
        "trained_at": eval_data.get("trained_at") if eval_data else None,
        "data_source": eval_data.get("data_source") if eval_data else None,
    }


@app.get("/api/v1/replenishment")
def get_replenishment(
    live_refresh: bool = Query(default=False, description="Re-compute against live data loader."),
    review_period_days: int | None = Query(default=None, ge=1, le=21),
    include_shrinkage_buffer: bool = Query(default=True),
) -> dict[str, Any]:
    _ensure_model_artifacts()
    if not live_refresh and review_period_days is None and include_shrinkage_buffer and LATEST_OUTPUT_PATH.exists():
        return json.loads(LATEST_OUTPUT_PATH.read_text(encoding="utf-8"))

    bundle = joblib.load(MODEL_BUNDLE_PATH)
    dataset = load_operational_data(prefer_db=live_refresh)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    preds = bundle["forecaster"].predict_latest(unified_df)
    daily_series = bundle["forecaster"].forecast_daily_series(
        unified_df, horizon_days=14, history_days=21
    )
    plan = generate_replenishment_plan(
        predictions_df=preds,
        ingredients_df=dataset.ingredients,
        policy=load_policy(),
        evaluation_report=bundle.get("evaluation_report"),
        data_source=dataset.source,
        review_period_override=review_period_days,
        include_shrinkage_buffer=include_shrinkage_buffer,
        recipes_df=dataset.recipes,
        order_items_df=dataset.order_items,
        orders_df=dataset.orders,
        daily_series_by_ing=daily_series,
    )
    plan["model_version"] = bundle.get("model_version")
    return plan


@app.get("/api/v1/evaluation")
def get_evaluation() -> dict[str, Any]:
    _ensure_model_artifacts()
    return json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))


@app.post("/api/v1/retrain")
def trigger_retrain(
    prefer_db: bool = Query(default=False),
    force_promote: bool = Query(default=False),
) -> dict[str, Any]:
    result = run_batch_retraining(prefer_db=prefer_db, force_promote=force_promote)
    return {
        "status": "completed",
        "model_version": result["report"]["model_version"],
        "quality_gate": result["report"]["quality_gate"],
        "summary": result["replenishment_plan"]["summary"],
    }


@app.get("/api/v1/suppliers")
def list_suppliers() -> dict[str, Any]:
    policy = load_policy()
    return {
        "updated_at": policy.get("updated_at"),
        "warehouse_rules": policy.get("warehouse_rules", {}),
        "suppliers": policy.get("suppliers", []),
        "ingredient_procurement": policy.get("ingredient_procurement", {}),
    }


@app.post("/api/v1/suppliers", status_code=201)
def create_or_update_supplier(payload: SupplierPayload) -> dict[str, Any]:
    try:
        saved = upsert_supplier(payload.model_dump())
        return {"supplier": saved}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/v1/suppliers/{supplier_id}")
def remove_supplier(supplier_id: str) -> dict[str, Any]:
    try:
        deleted = delete_supplier(supplier_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Supplier tidak ditemukan.")
        return {"deleted": True, "supplier_id": supplier_id.upper()}
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.patch("/api/v1/procurement/{ingredient_id}")
def patch_procurement(ingredient_id: str, payload: ProcurementUpdatePayload) -> dict[str, Any]:
    try:
        updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        updated = update_ingredient_procurement(ingredient_id, updates)
        return {"ingredient_id": ingredient_id, "procurement": updated}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/hpp/simulate")
def simulate_hpp(payload: ValuationSimPayload) -> dict[str, Any]:
    return simulate_cost_valuation(**payload.model_dump())
