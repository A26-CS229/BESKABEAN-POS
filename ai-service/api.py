"""Lightweight FastAPI service exposing Hybrid Replenishment AI & Supplier Config endpoints."""

from __future__ import annotations

import json
import math
import os
import secrets
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Annotated, Any

import joblib
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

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

def _parse_allowed_origins() -> list[str]:
    raw = os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["http://localhost:3000"]


def _load_cached_model_bundle(force_reload: bool = False) -> dict[str, Any]:
    _ensure_model_artifacts()
    current_mtime = MODEL_BUNDLE_PATH.stat().st_mtime
    cached_bundle = getattr(app.state, "model_bundle", None)
    cached_mtime = getattr(app.state, "model_bundle_mtime", None)
    if force_reload or cached_bundle is None or cached_mtime != current_mtime:
        cached_bundle = joblib.load(MODEL_BUNDLE_PATH)
        app.state.model_bundle = cached_bundle
        app.state.model_bundle_mtime = current_mtime
    return cached_bundle


def verify_api_key(
    x_api_key: Annotated[str | None, Header(alias="X-API-Key")] = None,
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> None:
    expected = os.getenv("AI_SERVICE_API_KEY", "").strip()
    is_prod = os.getenv("APP_ENV", "").strip().lower() == "production" or (
        os.getenv("NODE_ENV", "").strip().lower() == "production"
    )
    if not expected:
        if is_prod:
            raise HTTPException(
                status_code=503,
                detail="Service misconfigured: AI_SERVICE_API_KEY must be set in production.",
            )
        return
    provided = (x_api_key or "").strip()
    if not provided and authorization and authorization.lower().startswith("bearer "):
        provided = authorization[7:].strip()
    if not provided or not secrets.compare_digest(provided, expected):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: valid AI_SERVICE_API_KEY required.",
        )


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    if MODEL_BUNDLE_PATH.exists():
        application.state.model_bundle = joblib.load(MODEL_BUNDLE_PATH)
        application.state.model_bundle_mtime = MODEL_BUNDLE_PATH.stat().st_mtime
    else:
        application.state.model_bundle = None
        application.state.model_bundle_mtime = None
    yield
    application.state.model_bundle = None
    application.state.model_bundle_mtime = None


app = FastAPI(
    title="BeskaBean Replenishment AI Service",
    version="1.0.0",
    description=(
        "Hybrid Forecasting & Inventory Replenishment API (Per-SKU Time-Series + Global XGBoost P50/P90) "
        "powered by 1 Unified ML Training Table."
    ),
    lifespan=lifespan,
)

_allowed_origins = _parse_allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials="*" not in _allowed_origins,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


class HealthResponse(BaseModel):
    status: str
    model_ready: bool
    latest_output_ready: bool
    unified_table_ready: bool
    model_version: str | None = None
    trained_at: str | None = None
    data_source: str | None = None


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

    @field_validator("moq", "order_step")
    @classmethod
    def validate_finite_positive(cls, value: float | None) -> float | None:
        if value is not None and not math.isfinite(value):
            raise ValueError("Nilai harus berupa angka finite.")
        return value


class ValuationSimPayload(BaseModel):
    initial_stock: float = Field(..., ge=0)
    initial_unit_cost: float = Field(..., ge=0)
    restock_qty: float = Field(..., ge=0)
    restock_unit_cost: float = Field(..., ge=0)
    usage_qty: float = Field(..., ge=0)

    @field_validator(
        "initial_stock",
        "initial_unit_cost",
        "restock_qty",
        "restock_unit_cost",
        "usage_qty",
    )
    @classmethod
    def validate_finite_nonneg(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Nilai harus berupa angka finite.")
        return value


class StockPredictIngredientInput(BaseModel):
    ingredient_id: str = Field(..., min_length=1, max_length=20)
    physical_stock: float = Field(..., ge=0)
    available_stock: float = Field(..., ge=0)
    reorder_point: float = Field(..., ge=0)
    lead_time_days: int = Field(..., ge=1, le=365)
    avg_daily_usage_28d: float = Field(..., ge=0)
    stddev_daily_usage_28d: float = Field(..., ge=0)


class StockPredictRequest(BaseModel):
    as_of_date: str = Field(..., min_length=10, max_length=10)
    horizon_days: int = Field(default=14, ge=1, le=60)
    ingredients: list[StockPredictIngredientInput]


@app.post("/predict/stock", dependencies=[Depends(verify_api_key)])
def predict_stock(payload: StockPredictRequest) -> dict[str, Any]:
    """Contract-compatible endpoint for Next.js `requestMlStockForecast()`."""
    _ensure_model_artifacts()
    latest = (
        json.loads(LATEST_OUTPUT_PATH.read_text(encoding="utf-8"))
        if LATEST_OUTPUT_PATH.exists()
        else {}
    )
    item_by_id = {
        str(it.get("ingredient_id", "")).upper(): it for it in latest.get("items", [])
    }
    policy = load_policy()
    proc_map = policy.get("ingredient_procurement", {})
    wib = timezone(timedelta(hours=7))
    try:
        base_dt = datetime.strptime(payload.as_of_date, "%Y-%m-%d").replace(tzinfo=wib)
    except ValueError:
        base_dt = datetime.now(wib)

    predictions: list[dict[str, Any]] = []
    for ing in payload.ingredients:
        iid = ing.ingredient_id.strip().upper()
        art = item_by_id.get(iid)
        proc = proc_map.get(iid, {})
        moq = max(1.0, float(proc.get("moq", 100.0)))
        step = max(1.0, float(proc.get("order_step", 50.0)))
        review_days = max(1, int(proc.get("review_period_days", 7)))

        pred_daily = (
            max(0.0, float(art["avg_daily_demand"]))
            if art and art.get("avg_daily_demand") is not None
            else max(0.0, float(ing.avg_daily_usage_28d))
        )
        available = max(0.0, float(ing.available_stock))
        lead_time = max(1, int(ing.lead_time_days))

        if pred_daily > 0:
            days_until = round(available / pred_daily, 2)
            stockout_date = (
                (base_dt + timedelta(days=int(math.floor(days_until)))).strftime("%Y-%m-%d")
                if days_until <= 3650
                else None
            )
        else:
            days_until = None
            stockout_date = None

        safety_stock = (
            max(0.0, float(art["dynamic_safety_stock"]))
            if art and art.get("dynamic_safety_stock") is not None
            else 1.65 * max(0.0, float(ing.stddev_daily_usage_28d)) * math.sqrt(lead_time)
        )
        dynamic_rop = pred_daily * lead_time + safety_stock

        if available <= 0 or available <= ing.reorder_point or available <= dynamic_rop or (
            days_until is not None and days_until <= lead_time
        ):
            urgency = "critical"
        elif days_until is not None and days_until <= lead_time + review_days:
            urgency = "warning"
        else:
            urgency = "safe"

        if urgency == "safe":
            recommended = 0.0
        else:
            raw_deficit = max(0.0, (pred_daily * (lead_time + review_days) + safety_stock) - available)
            if raw_deficit <= 0:
                recommended = 0.0
            elif raw_deficit <= moq:
                recommended = moq
            else:
                recommended = math.ceil(raw_deficit / step) * step

        raw_conf = art.get("confidence_score") if art else None
        confidence = (
            min(1.0, max(0.0, float(raw_conf)))
            if isinstance(raw_conf, (int, float)) and math.isfinite(raw_conf)
            else None
        )

        predictions.append(
            {
                "ingredient_id": ing.ingredient_id,
                "predicted_daily_usage": round(pred_daily, 3),
                "days_until_depleted": days_until,
                "stockout_date": stockout_date,
                "recommended_restock_qty": round(recommended, 2),
                "urgency": urgency,
                "confidence": confidence,
            }
        )

    return {
        "model_version": str(latest.get("model_version") or "hybrid-replenishment-v1"),
        "generated_at": datetime.now(wib).isoformat(timespec="seconds"),
        "predictions": predictions,
    }


def _ensure_model_artifacts() -> None:
    if not MODEL_BUNDLE_PATH.exists() or not LATEST_OUTPUT_PATH.exists():
        run_batch_retraining(prefer_db=False, force_promote=True)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    eval_data = (
        json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        if EVAL_REPORT_PATH.exists()
        else None
    )
    return HealthResponse(
        status="ok",
        model_ready=MODEL_BUNDLE_PATH.exists(),
        latest_output_ready=LATEST_OUTPUT_PATH.exists(),
        unified_table_ready=UNIFIED_TABLE_PATH.exists(),
        model_version=eval_data.get("model_version") if eval_data else None,
        trained_at=eval_data.get("trained_at") if eval_data else None,
        data_source=eval_data.get("data_source") if eval_data else None,
    )


@app.get("/api/v1/replenishment", dependencies=[Depends(verify_api_key)])
def get_replenishment(
    live_refresh: bool = Query(default=False, description="Re-compute against live data loader."),
    review_period_days: int | None = Query(default=None, ge=1, le=21),
    include_shrinkage_buffer: bool = Query(default=True),
) -> dict[str, Any]:
    _ensure_model_artifacts()
    if not live_refresh and review_period_days is None and include_shrinkage_buffer and LATEST_OUTPUT_PATH.exists():
        return json.loads(LATEST_OUTPUT_PATH.read_text(encoding="utf-8"))

    bundle = _load_cached_model_bundle()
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


@app.get("/api/v1/evaluation", dependencies=[Depends(verify_api_key)])
def get_evaluation() -> dict[str, Any]:
    _ensure_model_artifacts()
    return json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))


@app.post("/api/v1/retrain", dependencies=[Depends(verify_api_key)])
def trigger_retrain(
    prefer_db: bool = Query(default=False),
    force_promote: bool = Query(default=False),
) -> dict[str, Any]:
    result = run_batch_retraining(prefer_db=prefer_db, force_promote=force_promote)
    if MODEL_BUNDLE_PATH.exists():
        _load_cached_model_bundle(force_reload=True)
    return {
        "status": "completed",
        "model_version": result["report"]["model_version"],
        "quality_gate": result["report"]["quality_gate"],
        "summary": result["replenishment_plan"]["summary"],
    }


@app.get("/api/v1/suppliers", dependencies=[Depends(verify_api_key)])
def list_suppliers() -> dict[str, Any]:
    policy = load_policy()
    return {
        "updated_at": policy.get("updated_at"),
        "warehouse_rules": policy.get("warehouse_rules", {}),
        "suppliers": policy.get("suppliers", []),
        "ingredient_procurement": policy.get("ingredient_procurement", {}),
    }


@app.post("/api/v1/suppliers", status_code=201, dependencies=[Depends(verify_api_key)])
def create_or_update_supplier(payload: SupplierPayload) -> dict[str, Any]:
    try:
        saved = upsert_supplier(payload.model_dump())
        return {"supplier": saved}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.delete("/api/v1/suppliers/{supplier_id}", dependencies=[Depends(verify_api_key)])
def remove_supplier(supplier_id: str) -> dict[str, Any]:
    try:
        deleted = delete_supplier(supplier_id)
        if not deleted:
            raise HTTPException(status_code=404, detail="Supplier tidak ditemukan.")
        return {"deleted": True, "supplier_id": supplier_id.upper()}
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc


@app.patch("/api/v1/procurement/{ingredient_id}", dependencies=[Depends(verify_api_key)])
def patch_procurement(ingredient_id: str, payload: ProcurementUpdatePayload) -> dict[str, Any]:
    try:
        updates = {k: v for k, v in payload.model_dump().items() if v is not None}
        updated = update_ingredient_procurement(ingredient_id, updates)
        return {"ingredient_id": ingredient_id, "procurement": updated}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/v1/hpp/simulate", dependencies=[Depends(verify_api_key)])
def simulate_hpp(payload: ValuationSimPayload) -> dict[str, Any]:
    return simulate_cost_valuation(**payload.model_dump())
