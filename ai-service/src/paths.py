"""Centralized path definitions for BeskaBean AI Replenishment Service."""

from __future__ import annotations

from pathlib import Path

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = AI_SERVICE_DIR.parent
DATA_DIR = REPO_ROOT / "data"
PROCESSED_DATA_DIR = DATA_DIR / "processed"
CONFIG_DIR = AI_SERVICE_DIR / "config"
ARTIFACTS_DIR = AI_SERVICE_DIR / "artifacts"

POLICY_PATH = CONFIG_DIR / "replenishment_policy.json"
UNIFIED_TABLE_PATH = PROCESSED_DATA_DIR / "ml_unified_training_table.csv"

MODEL_BUNDLE_PATH = ARTIFACTS_DIR / "hybrid_replenishment_bundle.joblib"
EVAL_REPORT_PATH = ARTIFACTS_DIR / "evaluation_report.json"
LATEST_OUTPUT_PATH = ARTIFACTS_DIR / "latest_replenishment_output.json"
RETRAINING_HISTORY_PATH = ARTIFACTS_DIR / "retraining_history.jsonl"
