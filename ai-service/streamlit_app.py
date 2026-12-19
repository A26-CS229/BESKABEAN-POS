"""
BeskaBean POS — ML Model Monitoring Dashboard
(Standalone Streamlit App connected directly to the Hybrid AI Engine & Unified Feature Store).

Pemisahan peran (tanpa overlap):
- Next.js `ForecastView.tsx` : Eksekusi operasional harian (daftar order, proyeksi stok, kapasitas produksi,
                               draft WA PO, kelola Supplier & MOQ).
- Streamlit `streamlit_app.py`: Fokus 100% pada ML Model Monitoring — Performance & P90 Calibration,
                                Data Health & Drift, serta Retraining & Model Registry.
"""

from __future__ import annotations

import hashlib
import html
import json
import os
import secrets
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
import streamlit as st
from dotenv import load_dotenv

AI_SERVICE_ROOT = Path(__file__).resolve().parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from src.data_loader import has_local_processed_csvs, load_operational_data, sanitize_connection_error
from src.paths import (
    EVAL_REPORT_PATH,
    LATEST_OUTPUT_PATH,
    MODEL_BUNDLE_PATH,
    POLICY_PATH,
    REPO_ROOT,
    RETRAINING_HISTORY_PATH,
    UNIFIED_TABLE_PATH,
)
from src.train_pipeline import run_batch_retraining
from src.unified_feature_store import build_unified_training_table, verify_anti_leakage

WIB = timezone(timedelta(hours=7))
_DB_ENV_KEYS: tuple[str, ...] = ("READONLY_DATABASE_URL", "DIRECT_URL", "DATABASE_URL")
_ACCESS_KEY_ENV = "STREAMLIT_ACCESS_KEY"
_TRUTHY_PARAMS = frozenset({"1", "true", "yes"})

CORE_BENCHMARK_METHODS: list[tuple[str, str]] = [
    ("rumus_ma14", "Rumus Baku: Moving Average 14 Hari"),
    ("rumus_calendar_lookup", "Rumus Baku: Lookup Kalender (Wknd+Payday)"),
    ("standalone_xgboost", "ML Mentah: Standalone XGBoost (Raw Lags)"),
    ("hybrid_ensemble", "Model Final: Parsimonious Residual Hybrid"),
    ("noise_floor_oracle", "[Batas Teoritis] Irreducible Noise Floor"),
]

# Dual-theme high-contrast palette (verified >= 3.5:1 contrast on both Streamlit Dark & Light)
PALETTE = {
    "actual": "#EA580C",       # Deep Orange — garis utama Aktual & Lead-Time Hero
    "hybrid_p50": "#3B82F6",   # Bright Cobalt Blue — Prediksi Hybrid P50
    "hybrid_p90": "#A855F7",   # Vivid Purple — Batas atas P90 & target kalibrasi
    "hybrid_band": "rgba(168, 85, 247, 0.22)",
    "ma14": "#64748B",         # Balanced Slate-500 — Baseline MA-14
    "cal_lookup": "#0891B2",   # Crisp Cyan-600 — Calendar Lookup / Baseline tren
    "raw_xgb": "#D97706",      # Vivid Amber-600 — Watch / Split Val
    "noise_floor": "#059669",  # Rich Emerald-600 — Noise Floor / Stable / Kalibrasi sehat
    "danger": "#EF4444",       # Vivid Red-500 — P90 Breach / High Shift / Threshold bahaya
    "ref_line": "#94A3B8",     # Crisp Slate-400 — Garis nol / referensi netral
    "daily_raw": "rgba(148, 163, 184, 0.65)",
    "grid": "rgba(148, 163, 184, 0.22)",
}

GRADIENT_REGIME = ["#0891B2", "#0284C7", "#3B82F6", "#8B5CF6"]
GRADIENT_IMPORTANCE = ["#0891B2", "#3B82F6", "#8B5CF6", "#EA580C"]


def _read_streamlit_secret(key: str) -> str | None:
    try:
        value = st.secrets.get(key)
    except Exception:
        return None
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _get_secret_or_env(key: str) -> str | None:
    env_val = os.getenv(key, "").strip()
    if env_val:
        return env_val
    return _read_streamlit_secret(key)


def _sync_runtime_secrets() -> None:
    """Populate database connection env vars from local dotenv or Streamlit Secrets when unset."""
    load_dotenv(REPO_ROOT / ".env.local", override=False)
    load_dotenv(REPO_ROOT / ".env", override=False)
    for key in _DB_ENV_KEYS:
        if not os.getenv(key, "").strip():
            secret_val = _read_streamlit_secret(key)
            if secret_val:
                os.environ[key] = secret_val


def _get_active_db_fingerprint() -> str:
    for key in _DB_ENV_KEYS:
        val = os.getenv(key, "").strip()
        if val:
            return hashlib.sha256(val.encode("utf-8")).hexdigest()[:12]
    return "none"


def _is_embedded_view() -> bool:
    """Detect embed hint via non-reserved query params (Streamlit strips `embed`)."""
    embedded = str(st.query_params.get("embedded", "")).strip().lower()
    sidebar = str(st.query_params.get("sidebar", "")).strip().lower()
    return embedded in _TRUTHY_PARAMS or sidebar == "collapsed"


def _configure_page() -> None:
    st.set_page_config(
        page_title="BeskaBean ML Model Monitoring",
        page_icon="📈",
        layout="wide",
        initial_sidebar_state="collapsed" if _is_embedded_view() else "expanded",
    )


def _require_access_key() -> bool:
    """Enforce an optional access-key gate when STREAMLIT_ACCESS_KEY is configured."""
    expected_key = _get_secret_or_env(_ACCESS_KEY_ENV)
    if not expected_key:
        return False

    expected_digest = hashlib.sha256(expected_key.encode("utf-8")).hexdigest()
    if st.session_state.get("_access_digest") == expected_digest:
        return True

    _, gate_col, _ = st.columns([1, 1.4, 1])
    with gate_col:
        with st.container(border=True):
            st.subheader("Akses Terbatas: Monitoring ML")
            st.caption(
                "Masukkan kunci akses developer untuk membuka dashboard evaluasi dan retraining model BeskaBean."
            )
            with st.form("developer_access_gate", clear_on_submit=False):
                entered_key = st.text_input(
                    "Kunci Akses Developer",
                    type="password",
                    autocomplete="current-password",
                )
                submitted = st.form_submit_button(
                    "Buka Dashboard",
                    type="primary",
                    width="stretch",
                )
            if submitted:
                candidate = entered_key.strip()
                if not candidate:
                    st.error("Kunci akses wajib diisi.")
                elif secrets.compare_digest(
                    candidate.encode("utf-8"),
                    expected_key.encode("utf-8"),
                ):
                    st.session_state["_access_digest"] = expected_digest
                    st.rerun()
                else:
                    st.error("Kunci akses tidak valid. Periksa kembali nilai STREAMLIT_ACCESS_KEY.")
    st.stop()


def _keep_non_empty(widget_key: str, fallback_key: str) -> None:
    val = st.session_state.get(widget_key)
    if val is None:
        st.session_state[widget_key] = st.session_state[fallback_key]
    else:
        st.session_state[fallback_key] = val


def _segmented_choice(
    label: str,
    options: list[str],
    labels: dict[str, str],
    key: str,
    default: str,
    help_text: str | None = None,
) -> str:
    """Single-select segmented control that prevents accidental deselection to None."""
    fallback_key = f"_last_{key}"
    if fallback_key not in st.session_state or st.session_state[fallback_key] not in options:
        st.session_state[fallback_key] = default
    if key not in st.session_state or st.session_state[key] not in options:
        st.session_state[key] = st.session_state[fallback_key]

    selected = st.segmented_control(
        label,
        options=options,
        format_func=lambda opt: labels.get(opt, opt),
        selection_mode="single",
        key=key,
        help=help_text,
        on_change=_keep_non_empty,
        args=(key, fallback_key),
        width="stretch",
    )
    return str(selected or st.session_state[fallback_key])


def _apply_chart_theme(fig: go.Figure) -> go.Figure:
    """Apply consistent transparent canvas and crisp dual-theme gridlines."""
    fig.update_layout(
        paper_bgcolor="rgba(0, 0, 0, 0)",
        plot_bgcolor="rgba(0, 0, 0, 0)",
    )
    fig.update_xaxes(showgrid=True, gridcolor=PALETTE["grid"], zeroline=False)
    fig.update_yaxes(showgrid=True, gridcolor=PALETTE["grid"], zeroline=False)
    return fig


def _fmt_num(val: float | int | None, decimals: int = 2, suffix: str = "") -> str:
    if val is None or (isinstance(val, float) and not np.isfinite(val)):
        return "-"
    return f"{val:.{decimals}f}{suffix}"


def _fmt_short_ts(iso_str: str | None) -> str:
    if not iso_str:
        return "-"
    try:
        dt = datetime.fromisoformat(str(iso_str))
        return dt.strftime("%d %b %H:%M")
    except ValueError:
        return str(iso_str)[:16]


def _fmt_file_mtime(path: Path) -> str:
    if not path.exists():
        return "-"
    dt = datetime.fromtimestamp(path.stat().st_mtime, tz=WIB)
    return dt.strftime("%Y-%m-%d %H:%M WIB")


def _fmt_file_size(path: Path) -> str:
    if not path.exists():
        return "-"
    size_kb = path.stat().st_size / 1024.0
    if size_kb >= 1024.0:
        return f"{size_kb / 1024.0:.2f} MB"
    return f"{size_kb:.1f} KB"


@st.cache_resource(show_spinner=False)
def _load_model_bundle(mtime: float) -> dict[str, Any]:
    _ = mtime
    return joblib.load(MODEL_BUNDLE_PATH)


@st.cache_data(ttl=120, show_spinner=False)
def _load_cached_data(
    prefer_db: bool,
    policy_mtime: float,
    db_fingerprint: str,
) -> tuple[Any, pd.DataFrame, dict[str, Any] | None]:
    _ = (policy_mtime, db_fingerprint)
    dataset = load_operational_data(prefer_db=prefer_db)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    return dataset, unified_df, unified_df.attrs.get("regime_audit")


def _ensure_artifacts(prefer_db: bool) -> str | None:
    if MODEL_BUNDLE_PATH.exists() and EVAL_REPORT_PATH.exists():
        return None
    try:
        with st.spinner("Artefak model belum ditemukan. Menjalankan Batch Retraining perdana..."):
            run_batch_retraining(prefer_db=prefer_db, force_promote=True)
        return None
    except Exception as exc:
        return sanitize_connection_error(exc)


def _compute_demand_drift(unified_df: pd.DataFrame) -> pd.DataFrame:
    """Compute per-SKU mean/std demand shift across Train, Val, and Test splits."""
    rows: list[dict[str, Any]] = []
    for (ing_id, ing_name), grp in unified_df.groupby(["ingredient_id", "ingredient_name"], sort=True):
        tr = pd.to_numeric(grp.loc[grp["dataset_split"] == "train", "usage_qty"], errors="coerce").dropna()
        va = pd.to_numeric(grp.loc[grp["dataset_split"] == "val", "usage_qty"], errors="coerce").dropna()
        te = pd.to_numeric(grp.loc[grp["dataset_split"] == "test", "usage_qty"], errors="coerce").dropna()

        tr_mean = float(tr.mean()) if len(tr) else 0.0
        tr_std = float(tr.std(ddof=0)) if len(tr) else 0.0
        va_mean = float(va.mean()) if len(va) else 0.0
        te_mean = float(te.mean()) if len(te) else 0.0

        val_shift_pct = ((va_mean - tr_mean) / tr_mean * 100.0) if tr_mean > 0 else 0.0
        test_shift_pct = ((te_mean - tr_mean) / tr_mean * 100.0) if tr_mean > 0 else 0.0
        z_shift = ((te_mean - tr_mean) / tr_std) if tr_std > 1e-6 else 0.0

        abs_shift = abs(test_shift_pct)
        if abs_shift >= 15.0:
            status = "High Shift"
        elif abs_shift >= 8.0:
            status = "Watch"
        else:
            status = "Stable"

        rows.append(
            {
                "Kode": str(ing_id),
                "Bahan Baku": str(ing_name),
                "Unit": str(grp["unit"].iloc[0]),
                "Train Mean": round(tr_mean, 1),
                "Val Mean": round(va_mean, 1),
                "Test Mean": round(te_mean, 1),
                "Val vs Train (%)": round(val_shift_pct, 2),
                "Test vs Train (%)": round(test_shift_pct, 2),
                "Z-Shift (Test)": round(z_shift, 2),
                "Drift Status": status,
            }
        )
    return pd.DataFrame(rows)


def main() -> None:
    _configure_page()
    _sync_runtime_secrets()
    access_gate_enabled = _require_access_key()

    has_local_csv = has_local_processed_csvs()
    db_fingerprint = _get_active_db_fingerprint()
    has_db_config = db_fingerprint != "none"
    default_prefer_db = (not has_local_csv) or has_db_config

    artifact_init_error = _ensure_artifacts(prefer_db=default_prefer_db)

    eval_report: dict[str, Any] = {}
    if EVAL_REPORT_PATH.exists():
        try:
            eval_report = json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            artifact_init_error = artifact_init_error or sanitize_connection_error(exc)
    qg = eval_report.get("quality_gate", {})

    # ------------------------------------------------------------------
    # Sidebar (Compact & Clean): Kontrol Evaluasi & Kartu Status Model Aktif
    # ------------------------------------------------------------------
    with st.sidebar:
        st.markdown("### Kontrol Evaluasi")
        if has_local_csv:
            data_source_choice = _segmented_choice(
                label="Sumber Data",
                options=["postgres", "csv"],
                labels={"postgres": "PostgreSQL", "csv": "CSV Lokal"},
                key="ctrl_data_source",
                default="postgres" if has_db_config else "csv",
                help_text="Membaca Supabase PostgreSQL (dengan fallback CSV lokal) atau langsung memakai CSV di data/processed.",
            )
            prefer_db = data_source_choice == "postgres"
        else:
            prefer_db = True
            st.markdown("**Sumber Data**")
            st.caption("PostgreSQL (Supabase). File CSV lokal tidak disertakan pada deployment ini.")

        horizon_choice = _segmented_choice(
            label="Horizon Model",
            options=["lead_time", "next_1d"],
            labels={"lead_time": "Lead-Time", "next_1d": "H+1 Besok"},
            key="ctrl_horizon",
            default="lead_time",
            help_text="Lead-Time [t+1..t+L] dipakai untuk Dynamic ROP; H+1 untuk pemakaian harian besok.",
        )
        split_choice = _segmented_choice(
            label="Split Benchmark",
            options=["test", "val"],
            labels={"test": "Test (Des)", "val": "Val (Okt–Nov)"},
            key="ctrl_split",
            default="test",
            help_text="Bandingkan metrik pada Holdout Test Desember 2025 atau Validation Oktober–November 2025.",
        )

        st.divider()
        gate_passed = bool(qg.get("passed"))
        gate_promoted = bool(qg.get("promoted"))
        if not eval_report:
            gate_badge, gate_icon, gate_color = "Belum Tersedia", "⚠️", "gray"
        elif gate_passed and gate_promoted:
            gate_badge, gate_icon, gate_color = "PASS · Promoted", "✅", "green"
        elif gate_promoted:
            gate_badge, gate_icon, gate_color = "WARN · Force Promoted", "⚠️", "orange"
        else:
            gate_badge, gate_icon, gate_color = "WARN · Ditahan", "🛑", "red"

        h_meta = eval_report.get("horizons", {}).get(horizon_choice, {})
        hp_meta = h_meta.get("hyperparameters", {})

        raw_version = str(eval_report.get("model_version", "-"))
        short_version = raw_version.replace("hybrid-replenishment-", "")
        lt_wape_txt = _fmt_num(qg.get("hybrid_lead_time_wape_pct"), 2, "%")
        lt_floor_txt = _fmt_num(qg.get("noise_floor_lead_time_wape_pct"), 2, "%")
        n1_wape_txt = _fmt_num(qg.get("hybrid_next_1d_wape_pct"), 2, "%")
        n1_floor_txt = _fmt_num(qg.get("noise_floor_next_1d_wape_pct"), 2, "%")
        trained_txt = f"{_fmt_short_ts(eval_report.get('trained_at'))} WIB"
        gamma_val = hp_meta.get("adaptive_level_gamma", 0.0)
        beta_val = hp_meta.get("residual_xgb_beta", 0.0)
        p90_factor = hp_meta.get("conformal_p90_factor", "-")

        with st.container(border=True):
            st.markdown("**Status Model Aktif**")
            st.badge(gate_badge, icon=gate_icon, color=gate_color)
            st.markdown(
                f"""
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0 10px 0;">
                  <div style="border:1px solid rgba(148,163,184,0.25);border-radius:8px;padding:6px 8px;">
                    <div style="font-size:0.70rem;opacity:0.72;white-space:nowrap;">LT WAPE</div>
                    <div style="font-size:1.15rem;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;line-height:1.3;">{html.escape(lt_wape_txt)}</div>
                    <div style="font-size:0.66rem;opacity:0.72;white-space:nowrap;">Floor {html.escape(lt_floor_txt)}</div>
                  </div>
                  <div style="border:1px solid rgba(148,163,184,0.25);border-radius:8px;padding:6px 8px;">
                    <div style="font-size:0.70rem;opacity:0.72;white-space:nowrap;">H+1 WAPE</div>
                    <div style="font-size:1.15rem;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;line-height:1.3;">{html.escape(n1_wape_txt)}</div>
                    <div style="font-size:0.66rem;opacity:0.72;white-space:nowrap;">Floor {html.escape(n1_floor_txt)}</div>
                  </div>
                </div>
                <div style="display:flex;flex-direction:column;gap:3px;font-size:0.75rem;line-height:1.4;">
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <span style="opacity:0.68;">Versi</span>
                    <code title="{html.escape(raw_version)}" style="font-size:0.72rem;white-space:nowrap;">{html.escape(short_version)}</code>
                  </div>
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <span style="opacity:0.68;">Dilatih</span>
                    <span style="white-space:nowrap;">{html.escape(trained_txt)}</span>
                  </div>
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <span style="opacity:0.68;">Gate γ / β</span>
                    <code style="font-size:0.72rem;white-space:nowrap;">{html.escape(str(gamma_val))} / {html.escape(str(beta_val))}</code>
                  </div>
                  <div style="display:flex;justify-content:space-between;gap:6px;">
                    <span style="opacity:0.68;">Conformal P90</span>
                    <code style="font-size:0.72rem;white-space:nowrap;">× {html.escape(str(p90_factor))}</code>
                  </div>
                </div>
                """,
                unsafe_allow_html=True,
            )

        if access_gate_enabled:
            st.divider()
            if st.button("Kunci Dashboard", width="stretch"):
                st.session_state.pop("_access_digest", None)
                st.rerun()

    policy_mtime = POLICY_PATH.stat().st_mtime if POLICY_PATH.exists() else 0.0
    dataset: Any | None = None
    unified_df = pd.DataFrame()
    regime_audit: dict[str, Any] | None = None
    data_load_error: str | None = None
    try:
        with st.spinner("Memuat data operasional dan tabel fitur..."):
            dataset, unified_df, regime_audit = _load_cached_data(
                prefer_db=prefer_db,
                policy_mtime=policy_mtime,
                db_fingerprint=db_fingerprint,
            )
    except Exception as exc:
        data_load_error = sanitize_connection_error(exc)

    source_label = dataset.source_detail if dataset is not None else "Sumber data belum terhubung"
    date_min = str(unified_df["date"].min())[:10] if len(unified_df) else "-"
    date_max = str(unified_df["date"].max())[:10] if len(unified_df) else "-"

    st.title("📈 BeskaBean ML Model Monitoring")
    st.caption(
        f"Parsimonious Residual Hybrid • Sumber: `{source_label}` • "
        f"Periode: `{date_min} → {date_max}` ({len(unified_df):,} baris) • "
        f"Operasional PO & Supplier di Next.js `ForecastView`"
    )

    if artifact_init_error:
        st.warning(f"Artefak model belum dapat dimuat otomatis: {artifact_init_error}")

    if data_load_error:
        st.error(
            f"Gagal memuat data operasional: {data_load_error}. "
            "Atur READONLY_DATABASE_URL (atau DIRECT_URL / DATABASE_URL) di Streamlit Community Cloud "
            "(Settings > Secrets), lalu muat ulang."
        )
        if st.button("Coba Muat Ulang Data"):
            st.cache_data.clear()
            st.rerun()

    tab1, tab2, tab3 = st.tabs(
        [
            "📈 Performance & Calibration",
            "🔍 Data Health & Drift",
            "🔄 Retraining & Registry",
        ]
    )

    # ==================================================================
    # TAB 1: PERFORMANCE & CALIBRATION (HIGH-SIGNAL, ZERO DUPLICATION)
    # ==================================================================
    with tab1:
        h_eval = eval_report.get("horizons", {}).get(horizon_choice, {})
        splits_map = h_eval.get("splits", {})
        active_split = splits_map.get(split_choice, {})
        val_split = splits_map.get("val", {})
        test_split = splits_map.get("test", {})
        horizon_label = "Lead-Time [t+1..t+L]" if horizon_choice == "lead_time" else "H+1 (Besok)"
        split_label = "Test" if split_choice == "test" else "Val"

        if active_split:
            hyb_m = active_split.get("hybrid_ensemble", {})
            ma14_m = active_split.get("rumus_ma14", {})
            floor_m = active_split.get("noise_floor_oracle", {})

            hyb_wape = hyb_m.get("wape_pct")
            ma14_wape = ma14_m.get("wape_pct")
            floor_wape = floor_m.get("wape_pct")
            val_wape = val_split.get("hybrid_ensemble", {}).get("wape_pct")
            test_wape = test_split.get("hybrid_ensemble", {}).get("wape_pct")
            p90_cov = hyb_m.get("p90_coverage_pct")
            bias_pct = hyb_m.get("bias_pct")

            k1, k2, k3, k4, k5 = st.columns(5)
            k1.metric(
                f"Hybrid WAPE ({split_label})",
                _fmt_num(hyb_wape, 2, "%"),
                delta=(
                    f"{hyb_wape - ma14_wape:+.2f}% vs MA-14"
                    if hyb_wape is not None and ma14_wape is not None
                    else None
                ),
                delta_color="inverse",
            )
            k2.metric(
                "Gap (Test − Val)",
                _fmt_num(
                    (test_wape - val_wape) if (test_wape is not None and val_wape is not None) else None,
                    2,
                    "%",
                ),
                delta=(
                    f"Val {val_wape:.2f}% → Test {test_wape:.2f}%"
                    if val_wape is not None and test_wape is not None
                    else None
                ),
                delta_color="off",
                help="Selisih WAPE Test vs Validation. Nilai kecil menandakan tidak ada overfitting antar periode.",
            )
            k3.metric(
                "Noise Floor",
                _fmt_num(floor_wape, 2, "%"),
                delta=(
                    f"+{hyb_wape - floor_wape:.2f}% jarak ke floor"
                    if hyb_wape is not None and floor_wape is not None
                    else None
                ),
                delta_color="off",
                help="Batas bawah error acak harian (oracle in-split) pada split terpilih.",
            )
            k4.metric(
                "P90 Coverage",
                _fmt_num(p90_cov, 2, "%"),
                delta=(
                    f"{p90_cov - 90.0:+.2f}% vs target 90%"
                    if p90_cov is not None
                    else None
                ),
                delta_color="off",
                help="Proporsi aktual <= prediksi P90 (zona sehat kalibrasi: 80%–98%).",
            )
            k5.metric(
                "Forecast Bias",
                _fmt_num(bias_pct, 2, "%"),
                delta=f"Pinball P90: {_fmt_num(hyb_m.get('pinball_p90'), 2)}",
                delta_color="off",
                help="Bias mendekati 0% berarti model tidak sistematis under/over-forecast.",
            )

            # 1. Full-width Actual vs P50/P90 Chart with direct P90 Breach markers
            sample_rows = h_eval.get("test_predictions_sample", [])
            if sample_rows:
                st.divider()
                samp_df = pd.DataFrame(sample_rows)
                sku_names = sorted(samp_df["ingredient_name"].unique())
                ctrl1, ctrl2, ctrl3 = st.columns([2, 1, 1])
                chosen_sku = ctrl1.selectbox(
                    f"Diagnostik Time-Series ({horizon_label} — Test Holdout)",
                    options=sku_names,
                    index=0,
                )
                show_ma14 = ctrl2.checkbox("Tampilkan MA-14", value=True)
                show_cal = ctrl3.checkbox("Tampilkan Calendar Lookup", value=False)

                sub_s = samp_df[samp_df["ingredient_name"] == chosen_sku].sort_values("date").copy()
                breach_s = sub_s[sub_s["actual"] > sub_s["hybrid_p90"]]

                fig_ts = go.Figure()
                fig_ts.add_trace(
                    go.Scatter(
                        x=sub_s["date"],
                        y=sub_s["hybrid_p90"],
                        mode="lines",
                        line=dict(color=PALETTE["hybrid_p90"], width=1.9, dash="dot"),
                        name="Hybrid P90 (Batas Aman)",
                    )
                )
                fig_ts.add_trace(
                    go.Scatter(
                        x=sub_s["date"],
                        y=sub_s["hybrid_p50"],
                        mode="lines",
                        fill="tonexty",
                        fillcolor=PALETTE["hybrid_band"],
                        line=dict(color=PALETTE["hybrid_p50"], width=2.8),
                        name="Hybrid P50",
                    )
                )
                fig_ts.add_trace(
                    go.Scatter(
                        x=sub_s["date"],
                        y=sub_s["actual"],
                        mode="lines+markers",
                        line=dict(color=PALETTE["actual"], width=2.8),
                        marker=dict(size=6, color=PALETTE["actual"]),
                        name="Aktual",
                    )
                )
                if len(breach_s) > 0:
                    fig_ts.add_trace(
                        go.Scatter(
                            x=breach_s["date"],
                            y=breach_s["actual"],
                            mode="markers",
                            marker=dict(
                                symbol="x",
                                size=11,
                                color=PALETTE["danger"],
                                line=dict(width=2, color=PALETTE["danger"]),
                            ),
                            name=f"P90 Breach ({len(breach_s)} hari)",
                        )
                    )
                if show_ma14 and "rumus_ma14" in sub_s.columns:
                    fig_ts.add_trace(
                        go.Scatter(
                            x=sub_s["date"],
                            y=sub_s["rumus_ma14"],
                            mode="lines",
                            line=dict(color=PALETTE["ma14"], width=1.9, dash="dash"),
                            name="MA-14",
                        )
                    )
                if show_cal and "rumus_calendar_lookup" in sub_s.columns:
                    fig_ts.add_trace(
                        go.Scatter(
                            x=sub_s["date"],
                            y=sub_s["rumus_calendar_lookup"],
                            mode="lines",
                            line=dict(color=PALETTE["cal_lookup"], width=1.9, dash="dashdot"),
                            name="Calendar Lookup",
                        )
                    )
                fig_ts.update_layout(
                    height=380,
                    hovermode="x unified",
                    title=dict(
                        text=f"{chosen_sku} — Aktual vs Prediksi P50/P90 (P90 Breach: {len(breach_s)}/{len(sub_s)} hari)",
                        font=dict(size=14),
                    ),
                    xaxis_title="Tanggal (Test Set Desember 2025)",
                    yaxis_title="Kuantitas Pemakaian",
                    legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                    margin=dict(l=10, r=10, t=55, b=10),
                )
                _apply_chart_theme(fig_ts)
                st.plotly_chart(fig_ts, width="stretch")

            # 2. Clean 2-Chart Per-SKU Comparison: Hybrid vs Noise Floor + P90 Calibration
            per_ing = h_eval.get("per_ingredient_test", [])
            if per_ing:
                sku_df = pd.DataFrame(
                    [
                        {
                            "Kode": r["ingredient_id"],
                            "Bahan Baku": r["ingredient_name"],
                            "Kategori": r["category"],
                            "MA-14 WAPE (%)": r["rumus_ma14"]["wape_pct"],
                            "Cal Lookup (%)": r["rumus_calendar_lookup"]["wape_pct"],
                            "Raw XGB (%)": r["standalone_xgboost"]["wape_pct"],
                            "Hybrid WAPE (%)": r["hybrid_ensemble"]["wape_pct"],
                            "Noise Floor (%)": r["noise_floor_oracle"]["wape_pct"],
                            "Gap vs Floor (%)": round(
                                r["hybrid_ensemble"]["wape_pct"] - r["noise_floor_oracle"]["wape_pct"], 2
                            ),
                            "Bias (%)": r["hybrid_ensemble"]["bias_pct"],
                            "P90 Coverage (%)": r["hybrid_ensemble"].get("p90_coverage_pct"),
                        }
                        for r in per_ing
                    ]
                )

                c_wape, c_cal = st.columns(2)
                with c_wape:
                    fig_wape = px.bar(
                        sku_df.melt(
                            id_vars=["Bahan Baku"],
                            value_vars=["Hybrid WAPE (%)", "Noise Floor (%)"],
                            var_name="Seri",
                            value_name="WAPE (%)",
                        ),
                        x="Bahan Baku",
                        y="WAPE (%)",
                        color="Seri",
                        barmode="group",
                        color_discrete_map={
                            "Hybrid WAPE (%)": PALETTE["hybrid_p50"],
                            "Noise Floor (%)": PALETTE["noise_floor"],
                        },
                        title="Hybrid WAPE vs Noise Floor per SKU",
                    )
                    fig_wape.update_layout(
                        height=340,
                        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                        margin=dict(l=10, r=10, t=55, b=10),
                    )
                    _apply_chart_theme(fig_wape)
                    st.plotly_chart(fig_wape, width="stretch")

                with c_cal:
                    fig_cal = go.Figure()
                    fig_cal.add_hrect(
                        y0=80,
                        y1=98,
                        fillcolor="rgba(16, 185, 129, 0.16)",
                        line_width=1,
                        line_color="rgba(16, 185, 129, 0.45)",
                        annotation_text="Zona Sehat (80–98%)",
                        annotation_position="top left",
                        annotation_font_color="#10B981",
                    )
                    fig_cal.add_trace(
                        go.Bar(
                            x=sku_df["Bahan Baku"],
                            y=sku_df["P90 Coverage (%)"],
                            marker_color=[
                                PALETTE["noise_floor"] if (v is not None and 80.0 <= v <= 98.0) else PALETTE["actual"]
                                for v in sku_df["P90 Coverage (%)"]
                            ],
                            name="P90 Coverage (%)",
                            hovertemplate="<b>%{x}</b><br>P90 Coverage: %{y:.2f}%<extra></extra>",
                        )
                    )
                    fig_cal.add_hline(
                        y=90.0,
                        line_dash="dash",
                        line_width=2,
                        line_color=PALETTE["hybrid_p90"],
                        annotation_text="Target 90%",
                        annotation_font_color=PALETTE["hybrid_p90"],
                    )
                    fig_cal.update_layout(
                        height=340,
                        title="Kalibrasi P90 Coverage per SKU",
                        yaxis_title="Coverage (%)",
                        yaxis_range=[0, 108],
                        margin=dict(l=10, r=10, t=45, b=10),
                    )
                    _apply_chart_theme(fig_cal)
                    st.plotly_chart(fig_cal, width="stretch")

            # 3. Streamlined Benchmark Table (5 core methods, zero duplicate cols, no cross-unit MAE/RMSE)
            st.subheader(f"Ringkasan Benchmark — {horizon_label}")
            comp_rows = []
            for mkey, label in CORE_BENCHMARK_METHODS:
                m_act = active_split.get(mkey, {})
                m_val = val_split.get(mkey, {})
                m_test = test_split.get(mkey, {})
                if not m_act:
                    continue
                comp_rows.append(
                    {
                        "Metode": label,
                        "Val WAPE (%)": m_val.get("wape_pct"),
                        "Test WAPE (%)": m_test.get("wape_pct"),
                        f"Bias ({split_label}, %)": m_act.get("bias_pct"),
                        f"P90 Coverage ({split_label}, %)": m_act.get("p90_coverage_pct"),
                        f"Pinball P90 ({split_label})": m_act.get("pinball_p90"),
                    }
                )
            st.dataframe(pd.DataFrame(comp_rows), width="stretch", hide_index=True)

            if per_ing:
                with st.expander("Detail Breakdown 10 Bahan Baku (MA-14, Cal Lookup, Raw XGB, Hybrid, Bias)"):
                    st.dataframe(sku_df, width="stretch", hide_index=True)
        else:
            st.info(
                "Laporan evaluasi belum tersedia untuk horizon dan split yang dipilih. "
                "Jalankan Batch Retraining pada tab Retraining & Registry setelah sumber data terhubung."
            )

    # ==================================================================
    # TAB 2: DATA HEALTH & DRIFT (UNIFIED CHECKS + CORE DRIFT SIGNALS)
    # ==================================================================
    with tab2:
        _render_data_health_tab(
            dataset_loaded=dataset is not None,
            unified_df=unified_df,
            eval_report=eval_report,
            horizon_choice=horizon_choice,
            regime_audit=regime_audit,
        )

    # ==================================================================
    # TAB 3: RETRAINING & REGISTRY (ACTION-FIRST, CLEAN VERSION TREND)
    # ==================================================================
    with tab3:
        retrain_feedback = st.session_state.pop("retrain_feedback", None)
        if retrain_feedback:
            if retrain_feedback["level"] == "success":
                st.success(retrain_feedback["message"])
            elif retrain_feedback["level"] == "error":
                st.error(retrain_feedback["message"])
            else:
                st.warning(retrain_feedback["message"])

        hyb_lt = qg.get("hybrid_lead_time_wape_pct")
        ma14_lt = qg.get("ma14_lead_time_wape_pct")
        cal_lt = qg.get("calendar_lookup_lead_time_wape_pct")
        hyb_1d = qg.get("hybrid_next_1d_wape_pct")
        ma14_1d = qg.get("ma14_next_1d_wape_pct")
        cal_1d = qg.get("calendar_lookup_next_1d_wape_pct")

        gate_checks = [
            {
                "Kriteria Quality Gate": "Hybrid Lead-Time WAPE < MA-14 Lead-Time WAPE",
                "Nilai Model": _fmt_num(hyb_lt, 2, "%"),
                "Ambang Batas": f"< {_fmt_num(ma14_lt, 2, '%')}",
                "Status": "PASS" if (hyb_lt is not None and ma14_lt is not None and hyb_lt < ma14_lt) else "FAIL",
            },
            {
                "Kriteria Quality Gate": "Hybrid H+1 WAPE < MA-14 H+1 WAPE",
                "Nilai Model": _fmt_num(hyb_1d, 2, "%"),
                "Ambang Batas": f"< {_fmt_num(ma14_1d, 2, '%')}",
                "Status": "PASS" if (hyb_1d is not None and ma14_1d is not None and hyb_1d < ma14_1d) else "FAIL",
            },
            {
                "Kriteria Quality Gate": "Hybrid Lead-Time WAPE <= Calendar Lookup + 0,15%",
                "Nilai Model": _fmt_num(hyb_lt, 2, "%"),
                "Ambang Batas": f"<= {_fmt_num((cal_lt + 0.15) if cal_lt is not None else None, 2, '%')}",
                "Status": "PASS" if (hyb_lt is not None and cal_lt is not None and hyb_lt <= cal_lt + 0.15) else "FAIL",
            },
            {
                "Kriteria Quality Gate": "Hybrid H+1 WAPE <= Calendar Lookup + 0,15%",
                "Nilai Model": _fmt_num(hyb_1d, 2, "%"),
                "Ambang Batas": f"<= {_fmt_num((cal_1d + 0.15) if cal_1d is not None else None, 2, '%')}",
                "Status": "PASS" if (hyb_1d is not None and cal_1d is not None and hyb_1d <= cal_1d + 0.15) else "FAIL",
            },
        ]

        artifact_paths = [
            ("Model Bundle (.joblib)", MODEL_BUNDLE_PATH),
            ("Evaluation Report (.json)", EVAL_REPORT_PATH),
            ("Latest Forecast Output (.json)", LATEST_OUTPUT_PATH),
            ("Unified Training Table (.csv)", UNIFIED_TABLE_PATH),
        ]
        ready_cnt = sum(1 for _, p in artifact_paths if p.exists())

        # 1. Top Row: Quality Gate Rules + Direct Retraining Action Panel
        reg_l, reg_r = st.columns([3, 2])
        with reg_l:
            st.subheader("Audit Quality Gate Aktif")
            st.dataframe(pd.DataFrame(gate_checks), width="stretch", hide_index=True)

        with reg_r:
            st.subheader("Eksekusi Batch Retraining")
            with st.container(border=True):
                st.caption(
                    f"Artefak produksi: **{ready_cnt}/{len(artifact_paths)} siap** · "
                    f"Update terakhir: {_fmt_file_mtime(MODEL_BUNDLE_PATH)}"
                )
                force_promote = st.checkbox(
                    "Force Promote jika Quality Gate WARN",
                    value=False,
                    help="Default aman: model baru hanya menggantikan artefak produksi jika lulus seluruh syarat Quality Gate.",
                )
                if st.button(
                    "🔄 Jalankan Batch Retraining Sekarang",
                    type="primary",
                    width="stretch",
                    disabled=dataset is None,
                ):
                    try:
                        with st.spinner("Membangun ulang 1 tabel terpadu & melatih ulang Parsimonious Residual Hybrid..."):
                            res = run_batch_retraining(prefer_db=prefer_db, force_promote=force_promote)
                    except Exception as exc:
                        st.error(f"Batch Retraining gagal: {sanitize_connection_error(exc)}")
                    else:
                        st.cache_resource.clear()
                        st.cache_data.clear()
                        res_qg = res["report"]["quality_gate"]
                        if res_qg.get("promoted"):
                            st.session_state["retrain_feedback"] = {
                                "level": "success",
                                "message": (
                                    f"Retraining selesai & DIPROMOSIKAN! Versi: {res['report']['model_version']} | "
                                    f"Lead-Time WAPE: {res_qg['hybrid_lead_time_wape_pct']}% | "
                                    f"H+1 WAPE: {res_qg['hybrid_next_1d_wape_pct']}%"
                                ),
                            }
                        else:
                            st.session_state["retrain_feedback"] = {
                                "level": "warning",
                                "message": (
                                    f"Retraining selesai tetapi DITAHAN oleh Quality Gate (artefak lama dipertahankan). "
                                    f"Versi kandidat: {res['report']['model_version']} | "
                                    f"Lead-Time WAPE: {res_qg['hybrid_lead_time_wape_pct']}%"
                                ),
                            }
                        st.rerun()
                if dataset is None:
                    st.caption("Tombol dinonaktifkan karena sumber data operasional belum terhubung.")
                elif not has_local_csv:
                    st.caption(
                        "Catatan hosting: artefak hasil retraining disimpan sementara di container ini "
                        "dan tidak otomatis memperbarui artefak pada aplikasi Next.js/Vercel."
                    )

        # 2. Version Performance Trend (clean short date labels on X-axis)
        if RETRAINING_HISTORY_PATH.exists():
            hist_lines = [
                json.loads(line)
                for line in RETRAINING_HISTORY_PATH.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            if hist_lines:
                st.divider()
                st.subheader("Tren Performa Lintas Versi Model")
                hist_df = pd.DataFrame(hist_lines)
                hist_df["short_label"] = [
                    f"#{i + 1} · {_fmt_short_ts(ts)}"
                    for i, ts in enumerate(hist_df.get("trained_at", []))
                ]

                fig_hist = go.Figure()
                fig_hist.add_trace(
                    go.Scatter(
                        x=hist_df["short_label"],
                        y=hist_df["hybrid_lead_time_wape_pct"],
                        customdata=hist_df["model_version"],
                        mode="lines+markers",
                        name="Hybrid Lead-Time WAPE (%)",
                        line=dict(color=PALETTE["actual"], width=3.0),
                        marker=dict(size=9, color=PALETTE["actual"]),
                        hovertemplate="<b>%{customdata}</b><br>Lead-Time WAPE: %{y:.2f}%<extra></extra>",
                    )
                )
                fig_hist.add_trace(
                    go.Scatter(
                        x=hist_df["short_label"],
                        y=hist_df["hybrid_next_1d_wape_pct"],
                        customdata=hist_df["model_version"],
                        mode="lines+markers",
                        name="Hybrid H+1 WAPE (%)",
                        line=dict(color=PALETTE["hybrid_p50"], width=2.6),
                        marker=dict(size=8, color=PALETTE["hybrid_p50"]),
                        hovertemplate="<b>%{customdata}</b><br>H+1 WAPE: %{y:.2f}%<extra></extra>",
                    )
                )
                if "naive_lead_time_wape_pct" in hist_df.columns:
                    fig_hist.add_trace(
                        go.Scatter(
                            x=hist_df["short_label"],
                            y=hist_df["naive_lead_time_wape_pct"],
                            mode="lines",
                            name="Baseline Lead-Time WAPE (%)",
                            line=dict(color=PALETTE["cal_lookup"], width=2.0, dash="dash"),
                            hovertemplate="Baseline Lead-Time WAPE: %{y:.2f}%<extra></extra>",
                        )
                    )
                fig_hist.update_layout(
                    height=310,
                    hovermode="x unified",
                    xaxis_title="Run Retraining (Kronologis)",
                    yaxis_title="Test WAPE (%)",
                    legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                    margin=dict(l=10, r=10, t=45, b=10),
                )
                _apply_chart_theme(fig_hist)
                st.plotly_chart(fig_hist, width="stretch")

                display_hist = hist_df.drop(columns=["short_label"]).iloc[::-1]
                st.dataframe(display_hist, width="stretch", hide_index=True)
                st.download_button(
                    label="⬇️ Unduh Riwayat Retraining (CSV)",
                    data=display_hist.to_csv(index=False).encode("utf-8"),
                    file_name="beskabean_retraining_history.csv",
                    mime="text/csv",
                )

        with st.expander(f"Detail File Artefak Produksi ({ready_cnt}/{len(artifact_paths)} Ready)"):
            artifact_rows = [
                {
                    "Artefak": label,
                    "Status": "Ready" if p.exists() else "Missing",
                    "Ukuran": _fmt_file_size(p),
                    "Terakhir Diperbarui": _fmt_file_mtime(p),
                }
                for label, p in artifact_paths
            ]
            st.dataframe(pd.DataFrame(artifact_rows), width="stretch", hide_index=True)


def _render_data_health_tab(
    *,
    dataset_loaded: bool,
    unified_df: pd.DataFrame,
    eval_report: dict[str, Any],
    horizon_choice: str,
    regime_audit: dict[str, Any] | None,
) -> None:
    if not dataset_loaded or unified_df.empty:
        st.warning(
            "Tab Data Health & Drift membutuhkan data operasional aktif. "
            "Hubungkan database Supabase pada menu Secrets, lalu klik Coba Muat Ulang Data."
        )
        return

    live_gate = verify_anti_leakage(unified_df)
    latest_preds_df: pd.DataFrame | None = None
    bundle_error: str | None = None
    if not MODEL_BUNDLE_PATH.exists():
        bundle_error = "File model bundle (.joblib) belum tersedia."
    else:
        try:
            bundle = _load_model_bundle(MODEL_BUNDLE_PATH.stat().st_mtime)
            latest_preds_df = bundle["forecaster"].predict_latest(unified_df)
        except Exception as exc:
            bundle_error = sanitize_connection_error(exc)

    if bundle_error:
        st.error(
            f"Model bundle tidak dapat dimuat atau dijalankan ({bundle_error}). "
            "Jalankan Batch Retraining pada tab Retraining & Registry untuk membangun ulang bundle sesuai versi library server."
        )

    core_cols = [c for c in ["usage_qty", "unit_cost_active", "rolling_7d_usage_mean", "outlet_order_count"] if c in unified_df.columns]
    missing_pct = float(unified_df[core_cols].isna().mean().mean() * 100.0) if core_cols else 0.0
    splits_cnt = live_gate.get("splits", {})
    if latest_preds_df is not None and len(latest_preds_df):
        non_neg_ok = bool(
            (latest_preds_df["pred_next_1d_p50"] >= 0).all()
            and (latest_preds_df["pred_lead_time_p50"] >= 0).all()
        )
        quantile_ok = bool(
            (latest_preds_df["pred_next_1d_p90"] >= latest_preds_df["pred_next_1d_p50"]).all()
            and (latest_preds_df["pred_lead_time_p90"] >= latest_preds_df["pred_lead_time_p50"]).all()
        )
        ref_inf_date = str(latest_preds_df["date"].max())[:10]
        non_neg_label = "PASS" if non_neg_ok else "FAIL"
        quantile_label = "PASS" if quantile_ok else "FAIL"
    else:
        ref_inf_date = "-"
        non_neg_label = "N/A"
        quantile_label = "N/A"

    # 1. Single Unified Health Check Strip (Data Integrity + Inference Sanity)
    d1, d2, d3, d4 = st.columns(4)
    d1.metric(
        "Anti-Leakage Gate",
        live_gate.get("status", "PASS"),
        help=f"Dimensi: {live_gate.get('rows', len(unified_df)):,} × {live_gate.get('columns', len(unified_df.columns))} | "
        f"Train {splits_cnt.get('train', 0)} / Val {splits_cnt.get('val', 0)} / Test {splits_cnt.get('test', 0)}",
    )
    d2.metric(
        "Missing Rate Fitur Inti",
        f"{missing_pct:.2f}%",
        help="Persentase nilai kosong pada fitur inti (usage, unit_cost_active, rolling_7d, outlet_orders).",
    )
    d3.metric(
        "Inferensi Non-Negatif",
        non_neg_label,
        help=f"Tanggal referensi inferensi terbaru: {ref_inf_date}",
    )
    d4.metric(
        "Monotonik (P90 >= P50)",
        quantile_label,
        help=f"Verifikasi kuantil seluruh 10 bahan pada {ref_inf_date}",
    )

    # 2. Core Drift Monitoring Charts (Retraining Trigger Signals)
    st.divider()
    active_regime = regime_audit or live_gate.get("regime_audit")
    if active_regime and active_regime.get("gap_filtered"):
        gap_days = active_regime["max_gap_days_detected"]
        iso_days = active_regime["isolated_post_regime_days"]
        iso_orders = active_regime["isolated_post_regime_orders"]
        hdr_l, hdr_r = st.columns([5, 2], vertical_alignment="center")
        hdr_l.markdown("##### Sinyal Demand Drift & Tren Order Outlet")
        with hdr_r:
            with st.popover(
                f"Isolasi Gap ({gap_days}h)",
                icon="⚠️",
                help=(
                    f"Celah kosong {gap_days} hari & {iso_days} hari aktivitas baru ({iso_orders} order) "
                    "diisolasi dari split Train/Val/Test. Klik untuk detail."
                ),
                width="content",
            ):
                st.markdown("**Isolasi Celah Non-Operasional Aktif**")
                st.markdown(
                    f"- **Periode Matang:** `{active_regime['regime_start']} → {active_regime['regime_end']}`\n"
                    f"- **Celah Kosong:** `{gap_days} hari`\n"
                    f"- **Data Baru Diisolasi:** `{iso_days} hari` ({iso_orders} order s.d. `{active_regime['raw_max_date']}`)"
                )
                st.caption(
                    "Transaksi baru diisolasi dari Train/Val/Test agar tidak memicu ratusan hari `0` palsu "
                    "(stok fisik tetap dibaca *live*). Pipeline otomatis beralih setelah segmen baru mencapai "
                    f"≥{active_regime['min_mature_segment_days']} hari operasional kontinu."
                )

    drift_df = _compute_demand_drift(unified_df)
    dr_left, dr_right = st.columns(2)
    with dr_left:
        fig_drift = px.bar(
            drift_df.sort_values("Test vs Train (%)"),
            x="Test vs Train (%)",
            y="Bahan Baku",
            orientation="h",
            color="Drift Status",
            color_discrete_map={
                "Stable": PALETTE["noise_floor"],
                "Watch": PALETTE["raw_xgb"],
                "High Shift": PALETTE["danger"],
            },
            hover_data=["Train Mean", "Val Mean", "Test Mean", "Z-Shift (Test)"],
            title="Demand Drift per Bahan Baku (Test vs Train, %)",
        )
        fig_drift.add_vline(x=0, line_color=PALETTE["ref_line"], line_width=1.6)
        fig_drift.add_vline(
            x=15,
            line_dash="dot",
            line_width=1.6,
            line_color=PALETTE["danger"],
            annotation_text="+15%",
            annotation_font_color=PALETTE["danger"],
        )
        fig_drift.add_vline(
            x=-15,
            line_dash="dot",
            line_width=1.6,
            line_color=PALETTE["danger"],
            annotation_text="-15%",
            annotation_font_color=PALETTE["danger"],
        )
        fig_drift.update_layout(height=370, margin=dict(l=10, r=10, t=40, b=10))
        _apply_chart_theme(fig_drift)
        st.plotly_chart(fig_drift, width="stretch")

    with dr_right:
        outlet_daily = (
            unified_df[["date", "dataset_split", "outlet_order_count", "outlet_rolling_7d_orders"]]
            .drop_duplicates(subset=["date"])
            .sort_values("date")
            .copy()
        )
        outlet_daily["date_dt"] = pd.to_datetime(outlet_daily["date"])
        fig_trend = go.Figure()
        fig_trend.add_trace(
            go.Scatter(
                x=outlet_daily["date_dt"],
                y=outlet_daily["outlet_order_count"],
                mode="lines",
                line=dict(color=PALETTE["daily_raw"], width=1.4),
                name="Order Harian Outlet",
            )
        )
        fig_trend.add_trace(
            go.Scatter(
                x=outlet_daily["date_dt"],
                y=outlet_daily["outlet_rolling_7d_orders"],
                mode="lines",
                line=dict(color=PALETTE["actual"], width=2.8),
                name="Rolling 7-Hari Order",
            )
        )
        for sp_name, color in [("val", PALETTE["raw_xgb"]), ("test", PALETTE["hybrid_p50"])]:
            sp_dates = outlet_daily.loc[outlet_daily["dataset_split"] == sp_name, "date_dt"]
            if len(sp_dates):
                start_dt = sp_dates.min()
                fig_trend.add_vline(x=start_dt, line_dash="dash", line_width=2, line_color=color)
                fig_trend.add_annotation(
                    x=start_dt,
                    y=1.0,
                    yref="paper",
                    text=f"Mulai {sp_name.upper()}",
                    showarrow=False,
                    yshift=8,
                    font=dict(color=color, size=11),
                )
        fig_trend.update_layout(
            height=370,
            title="Tren Volume Order Outlet Lintas Split (Train / Val / Test)",
            xaxis_title="Tanggal",
            yaxis_title="Jumlah Order / Hari",
            hovermode="x unified",
            legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
            margin=dict(l=10, r=10, t=55, b=10),
        )
        _apply_chart_theme(fig_trend)
        st.plotly_chart(fig_trend, width="stretch")

    # 3. Optional Drill-Down Expanders (Zero TMI Clutter on Default View)
    with st.expander("Inspeksi Internal Model (Regime Multipliers & Top 10 Feature Importance P90)"):
        h_sig = eval_report.get("horizons", {}).get(horizon_choice, {})
        reg_mult = h_sig.get("global_regime_multipliers", {})
        top_feats = h_sig.get("top_quantile_features", [])

        sig_left, sig_right = st.columns(2)
        with sig_left:
            if reg_mult:
                reg_df = pd.DataFrame(
                    [
                        {"Rezim Kalender": "Weekday Non-Payday (0,0)", "Multiplier": reg_mult.get("wknd0_pay0")},
                        {"Rezim Kalender": "Weekday Payday (0,1)", "Multiplier": reg_mult.get("wknd0_pay1")},
                        {"Rezim Kalender": "Weekend Non-Payday (1,0)", "Multiplier": reg_mult.get("wknd1_pay0")},
                        {"Rezim Kalender": "Weekend + Payday (1,1)", "Multiplier": reg_mult.get("wknd1_pay1")},
                    ]
                )
                max_mult = float(pd.to_numeric(reg_df["Multiplier"], errors="coerce").max() or 1.5)
                fig_reg = px.bar(
                    reg_df,
                    x="Rezim Kalender",
                    y="Multiplier",
                    text="Multiplier",
                    color="Multiplier",
                    color_continuous_scale=GRADIENT_REGIME,
                    title="Global Regime Multipliers (Train Split)",
                )
                fig_reg.add_hline(
                    y=1.0,
                    line_dash="dash",
                    line_width=1.8,
                    line_color=PALETTE["ref_line"],
                    annotation_text="Baseline (1.0)",
                )
                fig_reg.update_traces(texttemplate="%{text:.3f}", textposition="outside")
                fig_reg.update_layout(
                    height=320,
                    coloraxis_showscale=False,
                    yaxis_range=[0, max_mult * 1.18],
                    margin=dict(l=10, r=10, t=40, b=10),
                )
                _apply_chart_theme(fig_reg)
                st.plotly_chart(fig_reg, width="stretch")

        with sig_right:
            if top_feats:
                feat_df = pd.DataFrame(top_feats).sort_values("importance", ascending=True)
                max_imp = float(pd.to_numeric(feat_df["importance"], errors="coerce").max() or 0.2)
                fig_fi = px.bar(
                    feat_df,
                    x="importance",
                    y="feature",
                    orientation="h",
                    color="importance",
                    color_continuous_scale=GRADIENT_IMPORTANCE,
                    text="importance",
                    title="Top 10 Feature Importance: XGBoost Quantile P90",
                    labels={"importance": "Gain / Importance", "feature": "Fitur"},
                )
                fig_fi.update_traces(texttemplate="%{text:.3f}", textposition="outside")
                fig_fi.update_layout(
                    height=320,
                    coloraxis_showscale=False,
                    xaxis_range=[0, max_imp * 1.2],
                    margin=dict(l=10, r=10, t=40, b=10),
                )
                _apply_chart_theme(fig_fi)
                st.plotly_chart(fig_fi, width="stretch")
                st.caption(
                    "Catatan: Model P90 dilatih global lintas 10 SKU, sehingga atribut SKU (seperti `shelf_life_days` / "
                    "`ingredient_id`) dominan untuk membedakan lebar interval P90 antar-bahan."
                )

    with st.expander(f"Statistik Drift & Output Inferensi Mentah Terbaru ({ref_inf_date})"):
        st.markdown("##### Statistik Demand Drift (Train / Val / Test)")
        st.dataframe(drift_df, width="stretch", hide_index=True)

        st.markdown("##### Output Prediksi Mentah Terbaru per SKU (P50 & P90)")
        if latest_preds_df is not None and len(latest_preds_df):
            sanity_df = latest_preds_df[
                [
                    "ingredient_id",
                    "ingredient_name",
                    "unit",
                    "supplier_lead_time_days",
                    "pred_next_1d_p50",
                    "pred_next_1d_p90",
                    "pred_lead_time_p50",
                    "pred_lead_time_p90",
                ]
            ].copy()
            sanity_df["lt_p90_to_p50_ratio"] = np.where(
                sanity_df["pred_lead_time_p50"] > 0,
                np.round(sanity_df["pred_lead_time_p90"] / sanity_df["pred_lead_time_p50"], 2),
                1.0,
            )
            st.dataframe(
                sanity_df.rename(
                    columns={
                        "ingredient_id": "Kode",
                        "ingredient_name": "Bahan Baku",
                        "unit": "Satuan",
                        "supplier_lead_time_days": "LT (h)",
                        "pred_next_1d_p50": "H+1 P50",
                        "pred_next_1d_p90": "H+1 P90",
                        "pred_lead_time_p50": "LT P50",
                        "pred_lead_time_p90": "LT P90",
                        "lt_p90_to_p50_ratio": "Rasio P90/P50",
                    }
                ),
                width="stretch",
                hide_index=True,
            )
        else:
            st.info("Output prediksi mentah belum tersedia karena model bundle gagal dimuat.")


if __name__ == "__main__":
    main()
