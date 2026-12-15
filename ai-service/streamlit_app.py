"""
BeskaBean POS — ML Model Monitoring Dashboard
(Standalone Streamlit App connected directly to the Hybrid AI Engine & Unified Feature Store).

Pemisahan peran (tanpa overlap):
- Next.js `ForecastView.tsx` : Eksekusi operasional harian (daftar order, proyeksi stok, kapasitas produksi,
                               draft WA PO, kelola Supplier & MOQ).
- Streamlit `streamlit_app.py`: Fokus 100% pada ML Model Monitoring — Evaluasi & Diagnostik Error/Kalibrasi P90,
                                Data Health / Demand Drift / Feature Signal, serta Batch Retraining & Model Registry.
"""

from __future__ import annotations

import json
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

AI_SERVICE_ROOT = Path(__file__).resolve().parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from src.data_loader import load_operational_data
from src.paths import (
    EVAL_REPORT_PATH,
    LATEST_OUTPUT_PATH,
    MODEL_BUNDLE_PATH,
    POLICY_PATH,
    RETRAINING_HISTORY_PATH,
    UNIFIED_TABLE_PATH,
)
from src.train_pipeline import run_batch_retraining
from src.unified_feature_store import build_unified_training_table, verify_anti_leakage

WIB = timezone(timedelta(hours=7))

st.set_page_config(
    page_title="BeskaBean ML Model Monitoring — Parsimonious Residual Hybrid",
    page_icon="📈",
    layout="wide",
    initial_sidebar_state="expanded",
)

BENCHMARK_METHODS: list[tuple[str, str]] = [
    ("rumus_lag7", "Rumus Baku: Lag-7 (Seasonal Naive)"),
    ("rumus_ma7", "Rumus Baku: Moving Average 7 Hari"),
    ("rumus_ma14", "Rumus Baku: Moving Average 14 Hari"),
    ("rumus_calendar_lookup", "Rumus Baku: Lookup Kalender (Wknd+Payday)"),
    ("standalone_xgboost", "ML Mentah: Standalone XGBoost (Raw Lags)"),
    ("adaptive_calendar_base", "Stage 1: Empirical Bayes Adaptive Calendar"),
    ("hybrid_ensemble", "Model Final: Parsimonious Residual Hybrid"),
    ("noise_floor_oracle", "[Batas Teoritis] Irreducible Noise Floor"),
]

# Dual-theme high-contrast palette (verified >= 3.5:1 contrast on both Streamlit Dark & Light)
PALETTE = {
    "actual": "#EA580C",       # Deep Orange — garis/bar utama Aktual & Lead-Time Hero
    "hybrid_p50": "#3B82F6",   # Bright Cobalt Blue — Prediksi Hybrid P50
    "hybrid_p90": "#A855F7",   # Vivid Purple — Batas atas P90 & garis target kalibrasi
    "hybrid_band": "rgba(168, 85, 247, 0.22)",
    "ma14": "#64748B",         # Balanced Slate-500 — Baseline MA-14
    "cal_lookup": "#0891B2",   # Crisp Cyan-600 — Calendar Lookup / Residual negatif / Baseline tren
    "raw_xgb": "#D97706",      # Vivid Amber-600 — Raw XGBoost / Watch / Split Val
    "noise_floor": "#059669",  # Rich Emerald-600 — Noise Floor / Stable / Kalibrasi sehat
    "danger": "#EF4444",       # Vivid Red-500 — P90 Breach / High Shift / Threshold bahaya
    "ref_line": "#94A3B8",     # Crisp Slate-400 — Garis nol / referensi netral
    "daily_raw": "rgba(148, 163, 184, 0.65)",
    "grid": "rgba(148, 163, 184, 0.22)",
}

GRADIENT_REGIME = ["#0891B2", "#0284C7", "#3B82F6", "#8B5CF6"]
GRADIENT_IMPORTANCE = ["#0891B2", "#3B82F6", "#8B5CF6", "#EA580C"]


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


def _fmt_file_mtime(path: Path) -> str:
    if not path.exists():
        return "-"
    dt = datetime.fromtimestamp(path.stat().st_mtime, tz=WIB)
    return dt.strftime("%Y-%m-%d %H:%M:%S WIB")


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
def _load_cached_data(prefer_db: bool, policy_mtime: float) -> tuple[Any, pd.DataFrame]:
    _ = policy_mtime
    dataset = load_operational_data(prefer_db=prefer_db)
    unified_df = build_unified_training_table(dataset=dataset, export_path=None)
    return dataset, unified_df


def _ensure_artifacts() -> None:
    if not MODEL_BUNDLE_PATH.exists() or not EVAL_REPORT_PATH.exists():
        with st.spinner("Artefak model belum ditemukan — menjalankan Batch Retraining perdana..."):
            run_batch_retraining(prefer_db=False, force_promote=True)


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
    _ensure_artifacts()

    st.title("📈 BeskaBean ML Model Monitoring")
    st.caption(
        "Monitoring Akurasi, Kalibrasi P90, Data & Signal Drift, serta Batch Retraining Pipeline "
        "(Parsimonious Residual Hybrid • 1 Unified Table) — Operasional PO & Supplier tersedia di Next.js `ForecastView`"
    )

    eval_report: dict[str, Any] = (
        json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        if EVAL_REPORT_PATH.exists()
        else {}
    )
    qg = eval_report.get("quality_gate", {})

    # ------------------------------------------------------------------
    # Sidebar: Kontrol ML Monitoring & Kesehatan Model Aktif
    # ------------------------------------------------------------------
    with st.sidebar:
        st.header("Kontrol ML Monitoring")
        data_mode = st.radio(
            "Sumber Data",
            options=["Otomatis (PostgreSQL → Fallback CSV)", "CSV Lokal (data/processed)"],
            index=1,
        )
        prefer_db = data_mode.startswith("Otomatis")

        st.divider()
        st.subheader("Filter Evaluasi")
        horizon_choice = st.radio(
            "Horizon Model",
            options=["lead_time", "next_1d"],
            format_func=lambda x: "Lead-Time [t+1..t+L] (Utama ROP)"
            if x == "lead_time"
            else "H+1 (Pemakaian Besok)",
        )
        split_choice = st.radio(
            "Split Evaluasi Benchmark",
            options=["test", "val"],
            format_func=lambda x: "Test Holdout (Des 2025)"
            if x == "test"
            else "Validation (Okt–Nov 2025)",
        )

        st.divider()
        st.subheader("Kesehatan Model Aktif")
        gate_passed = bool(qg.get("passed"))
        gate_promoted = bool(qg.get("promoted"))
        gate_badge = "PASS · Promoted" if (gate_passed and gate_promoted) else ("WARN · Force Promoted" if gate_promoted else "WARN · Ditahan")
        h_meta = eval_report.get("horizons", {}).get(horizon_choice, {})
        hp_meta = h_meta.get("hyperparameters", {})

        st.write(f"**Versi:** `{eval_report.get('model_version', '-')}`")
        st.write(f"**Dilatih:** {eval_report.get('trained_at', '-')}")
        st.write(f"**Quality Gate:** `{gate_badge}`")
        st.write(
            f"**Lead-Time WAPE:** `{_fmt_num(qg.get('hybrid_lead_time_wape_pct'), 2, '%')}` "
            f"(Floor: `{_fmt_num(qg.get('noise_floor_lead_time_wape_pct'), 2, '%')}`)"
        )
        st.write(
            f"**H+1 WAPE:** `{_fmt_num(qg.get('hybrid_next_1d_wape_pct'), 2, '%')}` "
            f"(Floor: `{_fmt_num(qg.get('noise_floor_next_1d_wape_pct'), 2, '%')}`)"
        )
        st.write(
            f"**Shrinkage Gate (γ / β):** `{hp_meta.get('adaptive_level_gamma', 0.0)}` / "
            f"`{hp_meta.get('residual_xgb_beta', 0.0)}`"
        )
        st.write(f"**Conformal P90 Factor:** `{hp_meta.get('conformal_p90_factor', '-')}`")

    policy_mtime = POLICY_PATH.stat().st_mtime if POLICY_PATH.exists() else 0.0
    dataset, unified_df = _load_cached_data(prefer_db=prefer_db, policy_mtime=policy_mtime)
    bundle = _load_model_bundle(MODEL_BUNDLE_PATH.stat().st_mtime)
    live_gate = verify_anti_leakage(unified_df)
    latest_preds_df = bundle["forecaster"].predict_latest(unified_df)

    date_min = str(unified_df["date"].min())[:10] if len(unified_df) else "-"
    date_max = str(unified_df["date"].max())[:10] if len(unified_df) else "-"
    st.info(
        f"**Sumber Data:** `{dataset.source_detail}` | "
        f"**Periode:** `{date_min} → {date_max}` ({len(unified_df):,} baris) | "
        f"**Arsitektur:** Parsimonious Residual Hybrid (Empirical Bayes Adaptive Calendar + Regularized XGBoost Residual & Quantile P90)"
    )

    tab1, tab2, tab3 = st.tabs(
        [
            "📈 Model Performance & Error Diagnostics",
            "🔍 Data Health, Drift & Feature Signal",
            "🔄 Retraining Pipeline & Model Registry",
        ]
    )

    # ==================================================================
    # TAB 1: MODEL PERFORMANCE & ERROR DIAGNOSTICS
    # ==================================================================
    with tab1:
        h_eval = eval_report.get("horizons", {}).get(horizon_choice, {})
        splits_map = h_eval.get("splits", {})
        active_split = splits_map.get(split_choice, {})
        val_split = splits_map.get("val", {})
        test_split = splits_map.get("test", {})
        horizon_label = "Lead-Time [t+1..t+L]" if horizon_choice == "lead_time" else "H+1 (Besok)"
        split_label = "Test Holdout" if split_choice == "test" else "Validation"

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
                "Generalization Gap (Test − Val)",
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
                "Irreducible Noise Floor",
                _fmt_num(floor_wape, 2, "%"),
                delta=(
                    f"+{hyb_wape - floor_wape:.2f}% jarak dari floor"
                    if hyb_wape is not None and floor_wape is not None
                    else None
                ),
                delta_color="off",
                help="Batas bawah error acak harian (oracle in-split) pada split terpilih.",
            )
            k4.metric(
                "P90 Safety Coverage",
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
                help="Bias mendekati 0% berarti model tidak secara sistematis under-forecast atau over-forecast.",
            )

            st.subheader(f"Benchmark Metode — {horizon_label} ({split_label} vs Cross-Split Stability)")
            comp_rows = []
            for mkey, label in BENCHMARK_METHODS:
                m_act = active_split.get(mkey, {})
                m_val = val_split.get(mkey, {})
                m_test = test_split.get(mkey, {})
                if not m_act:
                    continue
                comp_rows.append(
                    {
                        "Metode": label,
                        f"{split_label} WAPE (%)": m_act.get("wape_pct"),
                        "Val WAPE (%)": m_val.get("wape_pct"),
                        "Test WAPE (%)": m_test.get("wape_pct"),
                        "Bias (%)": m_act.get("bias_pct"),
                        "MAE": m_act.get("mae"),
                        "RMSE": m_act.get("rmse"),
                        "Pinball P90": m_act.get("pinball_p90"),
                        "P90 Coverage (%)": m_act.get("p90_coverage_pct"),
                    }
                )
            st.dataframe(pd.DataFrame(comp_rows), width="stretch", hide_index=True)

            # Interactive Actual vs Predicted (P50 & P90 Band) + Daily Residual Chart
            sample_rows = h_eval.get("test_predictions_sample", [])
            if sample_rows:
                st.divider()
                st.subheader(f"Diagnostik Time-Series & Residual — {horizon_label} (Holdout Test)")
                samp_df = pd.DataFrame(sample_rows)
                sku_names = sorted(samp_df["ingredient_name"].unique())
                ctrl1, ctrl2, ctrl3 = st.columns([2, 1, 1])
                chosen_sku = ctrl1.selectbox("Pilih Bahan Baku", options=sku_names, index=0)
                show_ma14 = ctrl2.checkbox("Tampilkan MA-14", value=True)
                show_cal = ctrl3.checkbox("Tampilkan Calendar Lookup", value=False)

                sub_s = samp_df[samp_df["ingredient_name"] == chosen_sku].sort_values("date").copy()
                sub_s["residual"] = sub_s["actual"] - sub_s["hybrid_p50"]
                sub_s["p90_breach"] = sub_s["actual"] > sub_s["hybrid_p90"]

                col_ts, col_res = st.columns([3, 2])
                with col_ts:
                    fig_ts = go.Figure()
                    fig_ts.add_trace(
                        go.Scatter(
                            x=sub_s["date"],
                            y=sub_s["hybrid_p90"],
                            mode="lines",
                            line=dict(color=PALETTE["hybrid_p90"], width=1.9, dash="dot"),
                            name="Hybrid P90 (Upper Safety)",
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
                            name="Hybrid P50 (Point Forecast)",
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
                    if show_ma14 and "rumus_ma14" in sub_s.columns:
                        fig_ts.add_trace(
                            go.Scatter(
                                x=sub_s["date"],
                                y=sub_s["rumus_ma14"],
                                mode="lines",
                                line=dict(color=PALETTE["ma14"], width=1.9, dash="dash"),
                                name="Rumus MA-14",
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
                        height=360,
                        hovermode="x unified",
                        xaxis_title="Tanggal (Test Set)",
                        yaxis_title="Kuantitas Pemakaian",
                        legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                        margin=dict(l=10, r=10, t=35, b=10),
                    )
                    _apply_chart_theme(fig_ts)
                    st.plotly_chart(fig_ts, width="stretch")

                with col_res:
                    breach_cnt = int(sub_s["p90_breach"].sum())
                    total_pts = len(sub_s)
                    fig_res = go.Figure()
                    fig_res.add_trace(
                        go.Bar(
                            x=sub_s["date"],
                            y=sub_s["residual"],
                            marker_color=[
                                PALETTE["danger"]
                                if breach
                                else (PALETTE["hybrid_p50"] if r >= 0 else PALETTE["cal_lookup"])
                                for r, breach in zip(sub_s["residual"], sub_s["p90_breach"])
                            ],
                            name="Residual (Aktual − P50)",
                            hovertemplate="Tanggal: %{x}<br>Residual: %{y:+.1f}<extra></extra>",
                        )
                    )
                    fig_res.add_hline(y=0, line_color=PALETTE["ref_line"], line_width=1.6)
                    fig_res.update_layout(
                        height=360,
                        title=dict(
                            text=f"Residual Harian (P90 Breach: {breach_cnt}/{total_pts} hari)",
                            font=dict(size=13),
                        ),
                        xaxis_title="Tanggal",
                        yaxis_title="Aktual − Prediksi P50",
                        margin=dict(l=10, r=10, t=35, b=10),
                    )
                    _apply_chart_theme(fig_res)
                    st.plotly_chart(fig_res, width="stretch")
                    st.caption("Warna bar: Merah = P90 Breach • Biru = Aktual ≥ P50 • Cyan = Aktual < P50")

            # Per-SKU Error, Bias & P90 Calibration Diagnostics
            per_ing = h_eval.get("per_ingredient_test", [])
            if per_ing:
                st.divider()
                st.subheader(f"Breakdown per Bahan Baku: Signal vs Noise & Kalibrasi P90 ({horizon_label})")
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
                            value_vars=["MA-14 WAPE (%)", "Raw XGB (%)", "Hybrid WAPE (%)", "Noise Floor (%)"],
                            var_name="Metode",
                            value_name="WAPE (%)",
                        ),
                        x="Bahan Baku",
                        y="WAPE (%)",
                        color="Metode",
                        barmode="group",
                        color_discrete_map={
                            "MA-14 WAPE (%)": PALETTE["ma14"],
                            "Raw XGB (%)": PALETTE["raw_xgb"],
                            "Hybrid WAPE (%)": PALETTE["hybrid_p50"],
                            "Noise Floor (%)": PALETTE["noise_floor"],
                        },
                        title="Perbandingan WAPE per SKU vs Noise Floor",
                    )
                    fig_wape.update_layout(
                        height=360,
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
                        annotation_text="Zona Kalibrasi Sehat (80–98%)",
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
                        height=360,
                        title="Kalibrasi P90 Coverage per SKU",
                        yaxis_title="Coverage (%)",
                        yaxis_range=[0, 108],
                        margin=dict(l=10, r=10, t=45, b=10),
                    )
                    _apply_chart_theme(fig_cal)
                    st.plotly_chart(fig_cal, width="stretch")

                with st.expander("Lihat Tabel Lengkap Breakdown Evaluasi per Bahan Baku"):
                    st.dataframe(sku_df, width="stretch", hide_index=True)

    # ==================================================================
    # TAB 2: DATA HEALTH, DRIFT & FEATURE SIGNAL
    # ==================================================================
    with tab2:
        st.subheader("Integritas 1 Tabel Terpadu & Anti-Leakage Gate")
        core_cols = [c for c in ["usage_qty", "unit_cost_active", "rolling_7d_usage_mean", "outlet_order_count"] if c in unified_df.columns]
        missing_pct = float(unified_df[core_cols].isna().mean().mean() * 100.0) if core_cols else 0.0
        splits_cnt = live_gate.get("splits", {})

        d1, d2, d3, d4 = st.columns(4)
        d1.metric("Anti-Leakage Gate (Live)", live_gate.get("status", "PASS"))
        d2.metric("Dimensi Tabel Terpadu", f"{live_gate.get('rows', len(unified_df)):,} × {live_gate.get('columns', len(unified_df.columns))}")
        d3.metric(
            "Temporal Split",
            f"Tr {splits_cnt.get('train', 0)} / Va {splits_cnt.get('val', 0)} / Te {splits_cnt.get('test', 0)}",
        )
        d4.metric(
            "Missing Rate Fitur Inti",
            f"{missing_pct:.2f}%",
            help="Persentase nilai kosong pada kolom fitur inti (tidak termasuk warm-up lag awal bila ada).",
        )

        # Demand Drift & Concept Drift Monitoring
        st.divider()
        st.subheader("Monitoring Demand Drift (Train vs Val vs Test) & Sinyal Outlet")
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
                title="Pergeseran Rata-Rata Pemakaian Harian (Test vs Train, %)",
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
            fig_drift.update_layout(height=360, margin=dict(l=10, r=10, t=40, b=10))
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
                height=360,
                title="Tren Volume Order Outlet Lintas Split (Train / Val / Test)",
                xaxis_title="Tanggal",
                yaxis_title="Jumlah Order / Hari",
                hovermode="x unified",
                legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                margin=dict(l=10, r=10, t=55, b=10),
            )
            _apply_chart_theme(fig_trend)
            st.plotly_chart(fig_trend, width="stretch")

        with st.expander("Lihat Tabel Statistik Drift per Bahan Baku (Train / Val / Test)"):
            st.dataframe(drift_df, width="stretch", hide_index=True)

        # Model Internals: Regime Multipliers, Shrinkage Gate & XGBoost P90 Feature Importance
        st.divider()
        st.subheader(
            f"Inspeksi Sinyal Internal Model — "
            f"{'Lead-Time [t+1..t+L]' if horizon_choice == 'lead_time' else 'H+1 (Besok)'}"
        )
        h_sig = eval_report.get("horizons", {}).get(horizon_choice, {})
        reg_mult = h_sig.get("global_regime_multipliers", {})
        top_feats = h_sig.get("top_quantile_features", [])
        hp_sig = h_sig.get("hyperparameters", {})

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
                    title="Global Regime Multipliers (Belajar dari Train Split)",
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
                    height=340,
                    coloraxis_showscale=False,
                    yaxis_range=[0, max_mult * 1.18],
                    margin=dict(l=10, r=10, t=40, b=10),
                )
                _apply_chart_theme(fig_reg)
                st.plotly_chart(fig_reg, width="stretch")

            st.caption(
                f"Hyperparameter aktif: `gamma={hp_sig.get('adaptive_level_gamma', 0.0)}`, "
                f"`beta={hp_sig.get('residual_xgb_beta', 0.0)}`, "
                f"`conformal_p90={hp_sig.get('conformal_p90_factor', '-')}`, "
                f"`max_depth={hp_sig.get('xgb_max_depth', '-')}`, "
                f"`min_child_weight={hp_sig.get('xgb_min_child_weight', '-')}`, "
                f"`reg_lambda={hp_sig.get('xgb_reg_lambda', '-')}`."
            )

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
                    title="Top 10 Feature Importance — XGBoost Quantile P90",
                    labels={"importance": "Gain / Importance", "feature": "Fitur"},
                )
                fig_fi.update_traces(texttemplate="%{text:.3f}", textposition="outside")
                fig_fi.update_layout(
                    height=340,
                    coloraxis_showscale=False,
                    xaxis_range=[0, max_imp * 1.2],
                    margin=dict(l=10, r=10, t=40, b=10),
                )
                _apply_chart_theme(fig_fi)
                st.plotly_chart(fig_fi, width="stretch")
            else:
                st.info("Data feature importance XGBoost P90 belum tersedia pada evaluation report.")

        # Live Inference Sanity Check (Raw Model Predictions)
        st.divider()
        st.subheader("Sanity Check Inferensi Terbaru (Output Mentah Model P50 & P90)")
        sanity_df = latest_preds_df[
            [
                "date",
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
        non_neg_ok = bool((sanity_df["pred_next_1d_p50"] >= 0).all() and (sanity_df["pred_lead_time_p50"] >= 0).all())
        quantile_ok = bool(
            (sanity_df["pred_next_1d_p90"] >= sanity_df["pred_next_1d_p50"]).all()
            and (sanity_df["pred_lead_time_p90"] >= sanity_df["pred_lead_time_p50"]).all()
        )
        sc1, sc2, sc3 = st.columns(3)
        sc1.metric("Tanggal Referensi Inferensi", str(sanity_df["date"].max())[:10])
        sc2.metric("Check Non-Negatif", "PASS" if non_neg_ok else "FAIL")
        sc3.metric("Check Monotonik (P90 >= P50)", "PASS" if quantile_ok else "FAIL")

        st.dataframe(
            sanity_df.rename(
                columns={
                    "date": "Tanggal Ref",
                    "ingredient_id": "Kode",
                    "ingredient_name": "Bahan Baku",
                    "unit": "Satuan",
                    "supplier_lead_time_days": "Lead-Time (h)",
                    "pred_next_1d_p50": "H+1 P50",
                    "pred_next_1d_p90": "H+1 P90",
                    "pred_lead_time_p50": "LT P50",
                    "pred_lead_time_p90": "LT P90",
                    "lt_p90_to_p50_ratio": "Rasio P90/P50 (LT)",
                }
            ),
            width="stretch",
            hide_index=True,
        )

        with st.expander("Preview 10 Baris Terakhir 1 Tabel Terpadu (Feature Store)"):
            st.dataframe(unified_df.tail(10), width="stretch", hide_index=True)

    # ==================================================================
    # TAB 3: RETRAINING PIPELINE & MODEL REGISTRY
    # ==================================================================
    with tab3:
        st.subheader("Audit Quality Gate & Kesehatan Artefak Model")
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

        reg_l, reg_r = st.columns([3, 2])
        with reg_l:
            st.markdown("#### Aturan Quality Gate Aktif")
            st.dataframe(pd.DataFrame(gate_checks), width="stretch", hide_index=True)

        with reg_r:
            st.markdown("#### Status Artefak Produksi")
            artifact_rows = [
                {
                    "Artefak": label,
                    "Status": "Ready" if p.exists() else "Missing",
                    "Ukuran": _fmt_file_size(p),
                    "Terakhir Diperbarui": _fmt_file_mtime(p),
                }
                for label, p in [
                    ("Model Bundle (.joblib)", MODEL_BUNDLE_PATH),
                    ("Evaluation Report (.json)", EVAL_REPORT_PATH),
                    ("Latest Forecast Output (.json)", LATEST_OUTPUT_PATH),
                    ("Unified Training Table (.csv)", UNIFIED_TABLE_PATH),
                ]
            ]
            st.dataframe(pd.DataFrame(artifact_rows), width="stretch", hide_index=True)

        st.divider()
        st.subheader("Eksekusi Batch Retraining Berkala")
        retrain_feedback = st.session_state.pop("retrain_feedback", None)
        if retrain_feedback:
            if retrain_feedback["level"] == "success":
                st.success(retrain_feedback["message"])
            else:
                st.warning(retrain_feedback["message"])

        rt_col1, rt_col2 = st.columns([2, 3])
        force_promote = rt_col1.checkbox(
            "Force Promote jika Quality Gate WARN",
            value=False,
            help="Secara default model baru hanya menggantikan artefak produksi jika lulus seluruh syarat Quality Gate.",
        )
        if rt_col2.button("🔄 Jalankan Batch Retraining Sekarang (1 Tabel Terpadu)", type="primary"):
            with st.spinner("Membangun ulang 1 tabel terpadu & melatih ulang Parsimonious Residual Hybrid..."):
                res = run_batch_retraining(prefer_db=prefer_db, force_promote=force_promote)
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

        if RETRAINING_HISTORY_PATH.exists():
            hist_lines = [
                json.loads(line)
                for line in RETRAINING_HISTORY_PATH.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            if hist_lines:
                st.divider()
                st.subheader("Tren Performa Lintas Versi Model (Retraining History)")
                hist_df = pd.DataFrame(hist_lines)
                hist_df["run_idx"] = range(1, len(hist_df) + 1)

                fig_hist = go.Figure()
                fig_hist.add_trace(
                    go.Scatter(
                        x=hist_df["model_version"],
                        y=hist_df["hybrid_lead_time_wape_pct"],
                        mode="lines+markers",
                        name="Hybrid Lead-Time WAPE (%)",
                        line=dict(color=PALETTE["actual"], width=3.0),
                        marker=dict(size=9, color=PALETTE["actual"]),
                    )
                )
                fig_hist.add_trace(
                    go.Scatter(
                        x=hist_df["model_version"],
                        y=hist_df["hybrid_next_1d_wape_pct"],
                        mode="lines+markers",
                        name="Hybrid H+1 WAPE (%)",
                        line=dict(color=PALETTE["hybrid_p50"], width=2.6),
                        marker=dict(size=8, color=PALETTE["hybrid_p50"]),
                    )
                )
                if "naive_lead_time_wape_pct" in hist_df.columns:
                    fig_hist.add_trace(
                        go.Scatter(
                            x=hist_df["model_version"],
                            y=hist_df["naive_lead_time_wape_pct"],
                            mode="lines",
                            name="Baseline Lead-Time WAPE (%)",
                            line=dict(color=PALETTE["cal_lookup"], width=2.0, dash="dash"),
                        )
                    )
                fig_hist.update_layout(
                    height=320,
                    hovermode="x unified",
                    xaxis_title="Versi Model (Kronologis)",
                    yaxis_title="Test WAPE (%)",
                    legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0),
                    margin=dict(l=10, r=10, t=45, b=10),
                )
                _apply_chart_theme(fig_hist)
                st.plotly_chart(fig_hist, width="stretch")

                display_hist = hist_df.drop(columns=["run_idx"]).iloc[::-1]
                st.dataframe(display_hist, width="stretch", hide_index=True)
                st.download_button(
                    label="⬇️ Unduh Riwayat Retraining (CSV)",
                    data=display_hist.to_csv(index=False).encode("utf-8"),
                    file_name="beskabean_retraining_history.csv",
                    mime="text/csv",
                )


if __name__ == "__main__":
    main()
