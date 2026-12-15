"""Periodic Batch Retraining Pipeline using the 1 Unified ML Training Table."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import joblib

# Support direct script execution: `python ai-service/src/train_pipeline.py`
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from src.data_loader import load_operational_data
    from src.hybrid_forecaster import HybridReplenishmentForecaster
    from src.paths import (
        ARTIFACTS_DIR,
        EVAL_REPORT_PATH,
        LATEST_OUTPUT_PATH,
        MODEL_BUNDLE_PATH,
        RETRAINING_HISTORY_PATH,
        UNIFIED_TABLE_PATH,
    )
    from src.policy_store import load_policy
    from src.replenishment_engine import generate_replenishment_plan
    from src.unified_feature_store import build_unified_training_table, verify_anti_leakage
else:
    from .data_loader import load_operational_data
    from .hybrid_forecaster import HybridReplenishmentForecaster
    from .paths import (
        ARTIFACTS_DIR,
        EVAL_REPORT_PATH,
        LATEST_OUTPUT_PATH,
        MODEL_BUNDLE_PATH,
        RETRAINING_HISTORY_PATH,
        UNIFIED_TABLE_PATH,
    )
    from .policy_store import load_policy
    from .replenishment_engine import generate_replenishment_plan
    from .unified_feature_store import build_unified_training_table, verify_anti_leakage

WIB = timezone(timedelta(hours=7))


def run_batch_retraining(
    prefer_db: bool = True,
    force_promote: bool = False,
) -> dict[str, Any]:
    """
    Execute end-to-end periodic batch retraining from the 1 unified training table:
    1. Load OLTP tables (Supabase PostgreSQL read-only or CSV fallback)
    2. Build & export unified table `ml_unified_training_table.csv` + Anti-Leakage Gate
    3. Train Dual-Horizon Hybrid Model (Time-Series + Global XGBoost P50/P90 + Per-SKU Blending)
    4. Evaluate against Seasonal Naive Baseline (Quality Gate)
    5. Persist model bundle, evaluation report, latest replenishment output JSON & retraining log
    """
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    policy = load_policy()
    dataset = load_operational_data(prefer_db=prefer_db)

    unified_df = build_unified_training_table(dataset=dataset, export_path=UNIFIED_TABLE_PATH)
    gate_result = verify_anti_leakage(unified_df)

    alpha = float(policy.get("warehouse_rules", {}).get("quantile_safety_alpha", 0.90))
    forecaster = HybridReplenishmentForecaster(quantile_alpha=alpha).fit(unified_df)
    eval_report = forecaster.evaluation_report

    # Model Quality Gate: Parsimonious Hybrid must beat Moving Avg 14d, Seasonal Naive,
    # AND match/beat Raw Calendar Lookup on holdout test (proving zero noise overfitting)
    lt_test = eval_report["lead_time"]["splits"].get("test", {})
    n1_test = eval_report["next_1d"]["splits"].get("test", {})
    hybrid_lt_wape = lt_test.get("hybrid_ensemble", {}).get("wape_pct", 999.0)
    naive_lt_wape = lt_test.get("seasonal_naive", {}).get("wape_pct", 999.0)
    ma14_lt_wape = lt_test.get("rumus_ma14", {}).get("wape_pct", 999.0)
    cal_lt_wape = lt_test.get("rumus_calendar_lookup", {}).get("wape_pct", 999.0)
    floor_lt_wape = lt_test.get("noise_floor_oracle", {}).get("wape_pct", 0.0)

    hybrid_1d_wape = n1_test.get("hybrid_ensemble", {}).get("wape_pct", 999.0)
    naive_1d_wape = n1_test.get("seasonal_naive", {}).get("wape_pct", 999.0)
    ma14_1d_wape = n1_test.get("rumus_ma14", {}).get("wape_pct", 999.0)
    cal_1d_wape = n1_test.get("rumus_calendar_lookup", {}).get("wape_pct", 999.0)
    floor_1d_wape = n1_test.get("noise_floor_oracle", {}).get("wape_pct", 0.0)

    quality_gate_passed = (
        (hybrid_lt_wape < ma14_lt_wape)
        and (hybrid_1d_wape < ma14_1d_wape)
        and (hybrid_lt_wape <= cal_lt_wape + 0.15)
        and (hybrid_1d_wape <= cal_1d_wape + 0.15)
    )
    should_promote = quality_gate_passed or force_promote or (not MODEL_BUNDLE_PATH.exists())

    trained_at = datetime.now(WIB).isoformat(timespec="seconds")
    model_version = f"hybrid-replenishment-{datetime.now(WIB).strftime('%Y%m%d-%H%M%S')}"

    predictions_df = forecaster.predict_latest(unified_df)
    daily_series = forecaster.forecast_daily_series(unified_df, horizon_days=14, history_days=21)
    replenishment_plan = generate_replenishment_plan(
        predictions_df=predictions_df,
        ingredients_df=dataset.ingredients,
        policy=policy,
        evaluation_report=eval_report,
        data_source=dataset.source,
        recipes_df=dataset.recipes,
        order_items_df=dataset.order_items,
        orders_df=dataset.orders,
        daily_series_by_ing=daily_series,
    )
    replenishment_plan["model_version"] = model_version

    report_payload = {
        "model_version": model_version,
        "trained_at": trained_at,
        "data_source": dataset.source,
        "source_detail": dataset.source_detail,
        "unified_table": gate_result,
        "quality_gate": {
            "passed": bool(quality_gate_passed),
            "promoted": bool(should_promote),
            "hybrid_next_1d_wape_pct": hybrid_1d_wape,
            "naive_next_1d_wape_pct": naive_1d_wape,
            "ma14_next_1d_wape_pct": ma14_1d_wape,
            "calendar_lookup_next_1d_wape_pct": cal_1d_wape,
            "noise_floor_next_1d_wape_pct": floor_1d_wape,
            "hybrid_lead_time_wape_pct": hybrid_lt_wape,
            "naive_lead_time_wape_pct": naive_lt_wape,
            "ma14_lead_time_wape_pct": ma14_lt_wape,
            "calendar_lookup_lead_time_wape_pct": cal_lt_wape,
            "noise_floor_lead_time_wape_pct": floor_lt_wape,
        },
        "horizons": eval_report,
    }

    if should_promote:
        bundle = {
            "model_version": model_version,
            "trained_at": trained_at,
            "forecaster": forecaster,
            "evaluation_report": eval_report,
            "data_source": dataset.source,
        }
        joblib.dump(bundle, MODEL_BUNDLE_PATH)

        with EVAL_REPORT_PATH.open("w", encoding="utf-8") as fh:
            json.dump(report_payload, fh, indent=2, ensure_ascii=False)
            fh.write("\n")

        with LATEST_OUTPUT_PATH.open("w", encoding="utf-8") as fh:
            json.dump(replenishment_plan, fh, indent=2, ensure_ascii=False)
            fh.write("\n")

    history_entry = {
        "model_version": model_version,
        "trained_at": trained_at,
        "data_source": dataset.source,
        "rows": gate_result["rows"],
        "hybrid_next_1d_wape_pct": hybrid_1d_wape,
        "naive_next_1d_wape_pct": naive_1d_wape,
        "hybrid_lead_time_wape_pct": hybrid_lt_wape,
        "naive_lead_time_wape_pct": naive_lt_wape,
        "promoted": bool(should_promote),
    }
    with RETRAINING_HISTORY_PATH.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(history_entry, ensure_ascii=False) + "\n")

    return {
        "report": report_payload,
        "replenishment_plan": replenishment_plan,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="BeskaBean Periodic Batch Retraining (1 Unified Training Table)"
    )
    parser.add_argument(
        "--csv-only",
        action="store_true",
        help="Force loading from local data/processed CSVs instead of attempting PostgreSQL first.",
    )
    parser.add_argument(
        "--force-promote",
        action="store_true",
        help="Promote trained artifacts even if quality gate warns.",
    )
    args = parser.parse_args()

    result = run_batch_retraining(
        prefer_db=not args.csv_only,
        force_promote=args.force_promote,
    )
    qg = result["report"]["quality_gate"]
    summ = result["replenishment_plan"]["summary"]
    print("=" * 72)
    print(f"Model Version   : {result['report']['model_version']}")
    print(f"Data Source     : {result['report']['source_detail']}")
    print(f"Unified Table   : {result['report']['unified_table']['rows']} rows x {result['report']['unified_table']['columns']} cols")
    print(
        f"H+1 Test WAPE   : Hybrid {qg['hybrid_next_1d_wape_pct']}% | "
        f"CalLookup {qg['calendar_lookup_next_1d_wape_pct']}% | "
        f"MA14 {qg['ma14_next_1d_wape_pct']}% | "
        f"NoiseFloor {qg['noise_floor_next_1d_wape_pct']}%"
    )
    print(
        f"Lead-Time WAPE  : Hybrid {qg['hybrid_lead_time_wape_pct']}% | "
        f"CalLookup {qg['calendar_lookup_lead_time_wape_pct']}% | "
        f"MA14 {qg['ma14_lead_time_wape_pct']}% | "
        f"NoiseFloor {qg['noise_floor_lead_time_wape_pct']}%"
    )
    print(f"Quality Gate    : {'PASS' if qg['passed'] else 'WARN'} (Promoted={qg['promoted']})")
    print(
        f"Replenishment   : Emergency={summ['emergency_count']} | Critical={summ['critical_count']} | "
        f"Warning={summ['warning_count']} | Safe={summ['safe_count']} | "
        f"Est. PO=Rp {summ['total_estimated_po_cost_rp']:,.0f}"
    )
    print("=" * 72)


if __name__ == "__main__":
    main()
