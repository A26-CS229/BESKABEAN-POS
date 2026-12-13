"""BeskaBean POS — Standalone Streamlit App for Hybrid Replenishment AI (Direct AI/DB Access)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import joblib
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
    RETRAINING_HISTORY_PATH,
    UNIFIED_TABLE_PATH,
)
from src.policy_store import (
    VALID_CATEGORIES,
    delete_supplier,
    load_policy,
    update_ingredient_procurement,
    upsert_supplier,
)
from src.replenishment_engine import generate_replenishment_plan, simulate_cost_valuation
from src.train_pipeline import run_batch_retraining
from src.unified_feature_store import build_unified_training_table

st.set_page_config(
    page_title="BeskaBean AI — Prediksi Pasokan & Rekomendasi Restock",
    page_icon="☕",
    layout="wide",
    initial_sidebar_state="expanded",
)

URGENCY_LABELS = {
    "emergency": "EMERGENCY (Kritis <=65% ROP)",
    "critical": "CRITICAL (Di bawah ROP)",
    "warning": "WARNING (Masuk PO Rutin)",
    "safe": "SAFE (Aman)",
}

URGENCY_COLORS = {
    "emergency": "#dc2626",
    "critical": "#ea580c",
    "warning": "#ca8a04",
    "safe": "#16a34a",
}


def _fmt_rp(val: float | int) -> str:
    return f"Rp {val:,.0f}".replace(",", ".")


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


def main() -> None:
    _ensure_artifacts()

    st.title("☕ BeskaBean AI — Prediksi Kebutuhan Pasokan & Rekomendasi Restock")
    st.caption(
        "Direct AI/ML Workbench (Streamlit → Hybrid Model + 1 Unified Training Table) • "
        "Outlet BeskaBean Coffee Roastery UPN Veteran Jakarta"
    )

    policy = load_policy()
    eval_report = (
        json.loads(EVAL_REPORT_PATH.read_text(encoding="utf-8"))
        if EVAL_REPORT_PATH.exists()
        else {}
    )

    # ------------------------------------------------------------------
    # Sidebar Controls
    # ------------------------------------------------------------------
    with st.sidebar:
        st.header("Pengaturan Replenishment")
        data_mode = st.radio(
            "Sumber Data Operasional",
            options=["Otomatis (PostgreSQL → Fallback CSV)", "CSV Lokal (data/processed)"],
            index=1,
            help="Jika Supabase PostgreSQL + driver psycopg aktif, mode Otomatis membaca langsung dari DB (Read-Only).",
        )
        prefer_db = data_mode.startswith("Otomatis")

        use_custom_review = st.checkbox("Override Siklus PO (hari)", value=False)
        review_override = (
            st.slider("Target Coverage Siklus PO (hari)", min_value=2, max_value=14, value=4)
            if use_custom_review
            else None
        )
        include_shrinkage = st.checkbox(
            "Sertakan Buffer Shrinkage Terkontrol (<=2,5%)",
            value=True,
            help="Menyesuaikan proyeksi kebutuhan bahan berdasarkan rasio waste/opname 7 hari terakhir (dibatasi toleransi RAG.md 2,5%).",
        )
        shelf_life_ratio = st.slider(
            "Batas Aman Umur Simpan (Anti-Spoilage)",
            min_value=0.40,
            max_value=0.85,
            value=float(policy.get("warehouse_rules", {}).get("max_shelf_life_coverage_ratio", 0.70)),
            step=0.05,
            help="Membatasi total stok pasca-restock untuk bahan perishable (seperti Susu UHT & Creamy 14 hari).",
        )

        st.divider()
        st.subheader("Info Model Aktif")
        qg = eval_report.get("quality_gate", {})
        st.write(f"**Versi:** `{eval_report.get('model_version', '-')}`")
        st.write(f"**Dilatih:** {eval_report.get('trained_at', '-')}")
        st.write(
            f"**Test WAPE (Lead-Time):** `{qg.get('hybrid_lead_time_wape_pct', '-')}%` "
            f"(Naive: `{qg.get('naive_lead_time_wape_pct', '-')}%`)"
        )
        st.write(
            f"**Test WAPE (H+1):** `{qg.get('hybrid_next_1d_wape_pct', '-')}%` "
            f"(Naive: `{qg.get('naive_next_1d_wape_pct', '-')}%`)"
        )

    dataset, unified_df = _load_cached_data(
        prefer_db=prefer_db,
        policy_mtime=Path(AI_SERVICE_ROOT / "config" / "replenishment_policy.json").stat().st_mtime,
    )
    bundle = _load_model_bundle(MODEL_BUNDLE_PATH.stat().st_mtime)
    predictions_df = bundle["forecaster"].predict_latest(unified_df)
    plan = generate_replenishment_plan(
        predictions_df=predictions_df,
        ingredients_df=dataset.ingredients,
        policy=policy,
        evaluation_report=bundle.get("evaluation_report"),
        data_source=dataset.source,
        review_period_override=review_override,
        include_shrinkage_buffer=include_shrinkage,
        max_shelf_life_ratio_override=shelf_life_ratio,
    )
    plan["model_version"] = bundle.get("model_version")

    st.info(
        f"**Sumber Data Aktif:** `{dataset.source_detail}` | "
        f"**Tanggal Referensi Prediksi:** `{plan['forecast_reference_date']}` | "
        f"**Arsitektur:** {plan['model_architecture']}"
    )

    tab1, tab2, tab3, tab4 = st.tabs(
        [
            "📦 Rekomendasi Restock AI",
            "🏭 Supplier & Kebijakan MOQ",
            "📈 Evaluasi Hybrid & Batch Retraining",
            "🔗 Kontrak Data (AI Eng / FS) & Simulator HPP",
        ]
    )

    # ==================================================================
    # TAB 1: REPLENISHMENT & REKOMENDASI RESTOCK AI
    # ==================================================================
    with tab1:
        summ = plan["summary"]
        k1, k2, k3, k4, k5 = st.columns(5)
        k1.metric("Emergency (<=65% ROP)", f"{summ['emergency_count']} bahan")
        k2.metric("Critical (< Dynamic ROP)", f"{summ['critical_count']} bahan")
        k3.metric("Warning (PO Rutin)", f"{summ['warning_count']} bahan")
        k4.metric("Total Estimasi PO", _fmt_rp(summ["total_estimated_po_cost_rp"]))
        k5.metric(
            "Potensi Hemat Overstock",
            _fmt_rp(summ["estimated_overstock_savings_rp"]),
            help="Estimasi penghematan dibanding metode tebakan manual (+35% buffer berlebih).",
        )

        items_df = pd.DataFrame(plan["items"])

        fcol1, fcol2, fcol3 = st.columns([2, 2, 2])
        with fcol1:
            selected_cats = st.multiselect(
                "Filter Kategori Stok",
                options=sorted(items_df["category"].unique()),
                default=sorted(items_df["category"].unique()),
            )
        with fcol2:
            selected_urg = st.multiselect(
                "Filter Urgensi",
                options=["emergency", "critical", "warning", "safe"],
                default=["emergency", "critical", "warning", "safe"],
            )
        with fcol3:
            view_mode = st.radio(
                "Kelompokkan Rekomendasi Berdasarkan",
                options=["Kategori Bahan", "Supplier / Toko (Draft PO)"],
                horizontal=True,
            )

        filtered = items_df[
            items_df["category"].isin(selected_cats) & items_df["urgency"].isin(selected_urg)
        ].copy()

        if view_mode == "Kategori Bahan":
            st.subheader("Daftar Rekomendasi Restock per Kategori Bahan")
            for cat in sorted(filtered["category"].unique()):
                sub = filtered[filtered["category"] == cat]
                cat_total = sub["estimated_po_cost_rp"].sum()
                urgent_n = sub["urgency"].isin(["emergency", "critical"]).sum()
                with st.expander(
                    f"Kategori: {cat.upper()} — {len(sub)} bahan ({urgent_n} perlu tindakan segera) | Est. PO: {_fmt_rp(cat_total)}",
                    expanded=True,
                ):
                    disp = sub[
                        [
                            "ingredient_id",
                            "ingredient_name",
                            "supplier_name",
                            "available_stock",
                            "unit",
                            "avg_daily_demand",
                            "dynamic_rop",
                            "days_until_depleted",
                            "recommended_order_qty",
                            "moq",
                            "estimated_po_cost_rp",
                            "urgency",
                            "po_schedule_action",
                        ]
                    ].rename(
                        columns={
                            "ingredient_id": "Kode",
                            "ingredient_name": "Bahan Baku",
                            "supplier_name": "Supplier",
                            "available_stock": "Stok Siap Pakai",
                            "unit": "Satuan",
                            "avg_daily_demand": "Prediksi/Hari",
                            "dynamic_rop": "Dynamic ROP",
                            "days_until_depleted": "Sisa Hari",
                            "recommended_order_qty": "Saran Order",
                            "moq": "MOQ",
                            "estimated_po_cost_rp": "Est. Biaya (Rp)",
                            "urgency": "Urgensi",
                            "po_schedule_action": "Tindakan PO",
                        }
                    )
                    st.dataframe(disp, width="stretch", hide_index=True)

                    notes_df = sub[sub["overstock_risk_note"].notna()]
                    for _, nr in notes_df.iterrows():
                        st.warning(f"**{nr['ingredient_name']}:** {nr['overstock_risk_note']}")
        else:
            st.subheader("Purchase Order (PO) Terstruktur per Supplier / Toko")
            for sup in plan["by_supplier"]:
                sup_items = [
                    it
                    for it in sup["items"]
                    if it["category"] in selected_cats and it["urgency"] in selected_urg
                ]
                if not sup_items:
                    continue
                with st.expander(
                    f"🏭 {sup['supplier_name']} ({sup['supplier_id']}) — "
                    f"{sup['order_item_count']} item order | Total PO: {_fmt_rp(sup['total_estimated_po_cost_rp'])}",
                    expanded=True,
                ):
                    st.caption(f"Jadwal Pengiriman: {sup['delivery_schedule']}")
                    st.dataframe(
                        pd.DataFrame(sup_items)[
                            [
                                "ingredient_id",
                                "ingredient_name",
                                "category",
                                "available_stock",
                                "dynamic_rop",
                                "days_until_depleted",
                                "recommended_order_qty",
                                "unit",
                                "moq",
                                "estimated_po_cost_rp",
                                "urgency",
                            ]
                        ],
                        width="stretch",
                        hide_index=True,
                    )
                    st.text_area(
                        f"Draft WhatsApp PO — {sup['supplier_name']}",
                        value=sup["whatsapp_draft"],
                        height=150,
                        key=f"wa_{sup['supplier_id']}",
                    )

        # Download CSV
        st.download_button(
            label="⬇️ Unduh Rekomendasi Restock (CSV)",
            data=filtered.to_csv(index=False).encode("utf-8"),
            file_name=f"beskabean_replenishment_{plan['forecast_reference_date']}.csv",
            mime="text/csv",
        )

        # Visualisasi Stok vs Dynamic ROP & Proyeksi 7 Hari
        st.divider()
        c_left, c_right = st.columns(2)
        with c_left:
            st.subheader("Rasio Stok Siap Pakai terhadap Dynamic ROP")
            ratio_df = items_df.sort_values("stock_to_dynamic_rop_ratio")
            fig_bar = px.bar(
                ratio_df,
                x="stock_to_dynamic_rop_ratio",
                y="ingredient_name",
                color="urgency",
                color_discrete_map=URGENCY_COLORS,
                orientation="h",
                hover_data=["category", "supplier_name", "available_stock", "dynamic_rop", "days_until_depleted"],
                labels={
                    "stock_to_dynamic_rop_ratio": "Rasio Available Stock / Dynamic ROP",
                    "ingredient_name": "Bahan Baku",
                },
            )
            fig_bar.add_vline(x=1.0, line_dash="dash", line_color="#0f172a", annotation_text="Dynamic ROP (1.0)")
            fig_bar.add_vline(x=0.65, line_dash="dot", line_color="#dc2626", annotation_text="Emergency (0.65)")
            fig_bar.update_layout(height=420, margin=dict(l=10, r=10, t=25, b=10))
            st.plotly_chart(fig_bar, width="stretch")

        with c_right:
            st.subheader("Simulasi Proyeksi Stok 7 Hari ke Depan")
            proj_df = pd.DataFrame(plan["projections_7d"])
            chosen_ing = st.selectbox(
                "Pilih Bahan Baku untuk Simulasi Kurva Stok",
                options=list(items_df["ingredient_name"]),
                index=0,
            )
            sub_proj = proj_df[proj_df["ingredient_name"] == chosen_ing]
            fig_line = go.Figure()
            fig_line.add_trace(
                go.Scatter(
                    x=sub_proj["day_offset"],
                    y=sub_proj["stock_without_restock"],
                    mode="lines+markers",
                    name="Tanpa Restock (Risiko Stockout)",
                    line=dict(color="#dc2626", dash="dash"),
                )
            )
            fig_line.add_trace(
                go.Scatter(
                    x=sub_proj["day_offset"],
                    y=sub_proj["stock_with_restock"],
                    mode="lines+markers",
                    name="Dengan Rekomendasi AI (Tiba di Hari Lead-Time)",
                    line=dict(color="#16a34a", width=3),
                )
            )
            fig_line.add_hline(
                y=float(sub_proj["dynamic_rop"].iloc[0]),
                line_dash="dot",
                line_color="#ea580c",
                annotation_text="Dynamic ROP",
            )
            fig_line.add_hline(
                y=float(sub_proj["shelf_life_cap_qty"].iloc[0]),
                line_dash="dashdot",
                line_color="#6366f1",
                annotation_text="Shelf-Life Cap",
            )
            fig_line.update_layout(
                xaxis_title="Hari ke- (dari hari ini)",
                yaxis_title="Estimasi Stok",
                height=370,
                margin=dict(l=10, r=10, t=25, b=10),
            )
            st.plotly_chart(fig_line, width="stretch")

    # ==================================================================
    # TAB 2: SUPPLIER & KEBIJAKAN MOQ (CRUD RINGAN, ALIGN DENGAN RAG.MD)
    # ==================================================================
    with tab2:
        st.subheader("Master Supplier & Kebijakan Pengadaan (Selaras data/RAG.md)")
        st.caption(
            "Perubahan disimpan ke `ai-service/config/replenishment_policy.json` dan langsung terbaca oleh "
            "Streamlit, FastAPI, dan Next.js ForecastView."
        )

        sup_df = pd.DataFrame(policy.get("suppliers", []))
        st.dataframe(sup_df, width="stretch", hide_index=True)

        col_s1, col_s2 = st.columns(2)
        with col_s1:
            with st.form("upsert_supplier_form"):
                st.markdown("#### Tambah / Perbarui Supplier")
                s_id = st.text_input("Kode Supplier (mis. SUP06)", placeholder="SUP06")
                s_name = st.text_input("Nama Toko / Supplier", placeholder="PT Contoh Pemasok Kopi")
                s_cats = st.multiselect("Fokus Kategori", options=list(VALID_CATEGORIES), default=["other"])
                s_lt = st.number_input("Lead Time Default (hari)", min_value=1, max_value=30, value=3)
                s_sched = st.text_input("Jadwal Pengiriman", value="Senin & Kamis 07:15 WIB")
                s_pic = st.text_input("PIC / Kontak", value="-")
                s_phone = st.text_input("Telepon / WA", value="+62-")
                s_notes = st.text_area("Catatan", height=70)
                if st.form_submit_button("Simpan Supplier", type="primary"):
                    try:
                        upsert_supplier(
                            {
                                "supplier_id": s_id,
                                "supplier_name": s_name,
                                "category_focus": s_cats,
                                "lead_time_days": int(s_lt),
                                "delivery_schedule": s_sched,
                                "contact_pic": s_pic,
                                "contact_phone": s_phone,
                                "notes": s_notes,
                            }
                        )
                        st.success(f"Supplier {s_id.upper()} tersimpan!")
                        st.cache_data.clear()
                        st.rerun()
                    except Exception as exc:
                        st.error(str(exc))

        with col_s2:
            with st.form("update_procurement_form"):
                st.markdown("#### Atur Pemetaan Bahan → Kategori, Supplier & MOQ")
                ing_options = sorted(policy.get("ingredient_procurement", {}).keys())
                chosen_ing_id = st.selectbox("Pilih Kode Bahan", options=ing_options)
                cur_cfg = policy["ingredient_procurement"][chosen_ing_id]
                sup_ids = [s["supplier_id"] for s in policy.get("suppliers", [])]
                p_cat = st.selectbox(
                    "Kategori",
                    options=list(VALID_CATEGORIES),
                    index=list(VALID_CATEGORIES).index(cur_cfg["category"]),
                )
                p_sup = st.selectbox(
                    "Supplier",
                    options=sup_ids,
                    index=sup_ids.index(cur_cfg["supplier_id"]) if cur_cfg["supplier_id"] in sup_ids else 0,
                )
                p_moq = st.number_input("MOQ", min_value=1.0, value=float(cur_cfg["moq"]))
                p_step = st.number_input("Kelipatan Order (Order Step)", min_value=1.0, value=float(cur_cfg["order_step"]))
                p_rev = st.number_input("Review Period (hari)", min_value=1, max_value=30, value=int(cur_cfg["review_period_days"]))
                p_maxcov = st.number_input("Maks Coverage (hari)", min_value=1, max_value=180, value=int(cur_cfg["max_coverage_days"]))
                if st.form_submit_button("Update Pemetaan Bahan"):
                    try:
                        update_ingredient_procurement(
                            chosen_ing_id,
                            {
                                "category": p_cat,
                                "supplier_id": p_sup,
                                "moq": p_moq,
                                "order_step": p_step,
                                "review_period_days": int(p_rev),
                                "max_coverage_days": int(p_maxcov),
                            },
                        )
                        st.success(f"Aturan pengadaan {chosen_ing_id} diperbarui!")
                        st.cache_data.clear()
                        st.rerun()
                    except Exception as exc:
                        st.error(str(exc))

            # Optional delete unused supplier
            del_sid = st.selectbox("Hapus Supplier (hanya jika tidak dipakai bahan)", options=[""] + sup_ids)
            if st.button("Hapus Supplier Terpilih") and del_sid:
                try:
                    delete_supplier(del_sid)
                    st.success(f"Supplier {del_sid} dihapus.")
                    st.cache_data.clear()
                    st.rerun()
                except Exception as exc:
                    st.error(str(exc))

    # ==================================================================
    # TAB 3: EVALUASI HYBRID MODEL & BATCH RETRAINING (1 TABEL TERPADU)
    # ==================================================================
    with tab3:
        st.subheader("Evaluasi Hybrid Model pada Holdout Test Set (Desember 2025)")

        horizon_choice = st.radio(
            "Pilih Horizon Evaluasi",
            options=["lead_time", "next_1d"],
            format_func=lambda x: "Horizon Lead-Time [t+1..t+L] (Utama ROP)" if x == "lead_time" else "Horizon H+1 (Harian)",
            horizontal=True,
        )
        h_eval = eval_report.get("horizons", {}).get(horizon_choice, {})
        test_splits = h_eval.get("splits", {}).get("test", {})

        if test_splits:
            comp_rows = []
            for mkey, label in [
                ("seasonal_naive", "Seasonal Naive Baseline"),
                ("statistical_ts", "Statistical Time-Series (Holt-Winters + Ridge)"),
                ("global_xgboost", "Global Panel XGBoost"),
                ("hybrid_ensemble", "Hybrid Ensemble (TS + XGBoost P50/P90)"),
            ]:
                m = test_splits.get(mkey, {})
                comp_rows.append(
                    {
                        "Model": label,
                        "WAPE (%)": m.get("wape_pct"),
                        "MAE": m.get("mae"),
                        "RMSE": m.get("rmse"),
                        "Pinball Loss P90": m.get("pinball_p90"),
                        "P90 Coverage (%)": m.get("p90_coverage_pct"),
                    }
                )
            st.dataframe(pd.DataFrame(comp_rows), width="stretch", hide_index=True)

            per_ing = h_eval.get("per_ingredient_test", [])
            if per_ing:
                st.markdown("#### Performa & Bobot Blending per Bahan Baku (Test Set)")
                sku_rows = [
                    {
                        "Kode": r["ingredient_id"],
                        "Bahan Baku": r["ingredient_name"],
                        "Kategori": r["category"],
                        "Bobot XGB": r["xgb_weight"],
                        "Bobot TS": r["ts_weight"],
                        "Naive WAPE (%)": r["seasonal_naive"]["wape_pct"],
                        "TS WAPE (%)": r["statistical_ts"]["wape_pct"],
                        "XGB WAPE (%)": r["global_xgboost"]["wape_pct"],
                        "Hybrid WAPE (%)": r["hybrid_ensemble"]["wape_pct"],
                        "P90 Coverage (%)": r["hybrid_ensemble"].get("p90_coverage_pct"),
                    }
                    for r in per_ing
                ]
                sku_df = pd.DataFrame(sku_rows)
                st.dataframe(sku_df, width="stretch", hide_index=True)

                fig_wape = px.bar(
                    sku_df.melt(
                        id_vars=["Bahan Baku"],
                        value_vars=["Naive WAPE (%)", "Hybrid WAPE (%)"],
                        var_name="Metode",
                        value_name="WAPE (%)",
                    ),
                    x="Bahan Baku",
                    y="WAPE (%)",
                    color="Metode",
                    barmode="group",
                    color_discrete_map={"Naive WAPE (%)": "#94a3b8", "Hybrid WAPE (%)": "#0f172a"},
                )
                fig_wape.update_layout(height=340, margin=dict(l=10, r=10, t=20, b=10))
                st.plotly_chart(fig_wape, width="stretch")

        st.divider()
        st.subheader("Batch Retraining Berkala (1 Tabel Terpadu: `ml_unified_training_table.csv`)")
        ut_info = eval_report.get("unified_table", {})
        st.write(
            f"**Status Anti-Leakage Gate:** `{ut_info.get('status', 'PASS')}` | "
            f"**Dimensi 1 Tabel Terpadu:** `{ut_info.get('rows', len(unified_df))}` baris × "
            f"`{ut_info.get('columns', len(unified_df.columns))}` kolom | "
            f"**Split:** `{ut_info.get('splits', {})}`"
        )
        with st.expander("Preview 10 Baris Terakhir 1 Tabel Terpadu (Unified Feature Store)"):
            st.dataframe(unified_df.tail(10), width="stretch", hide_index=True)

        if st.button("🔄 Jalankan Batch Retraining Sekarang (1 Tabel Terpadu)", type="primary"):
            with st.spinner("Membangun ulang 1 tabel terpadu & melatih ulang Hybrid Model..."):
                res = run_batch_retraining(prefer_db=prefer_db, force_promote=False)
                st.cache_resource.clear()
                st.cache_data.clear()
                st.success(
                    f"Retraining selesai! Versi baru: {res['report']['model_version']} | "
                    f"Lead-Time WAPE: {res['report']['quality_gate']['hybrid_lead_time_wape_pct']}%"
                )
                st.rerun()

        if RETRAINING_HISTORY_PATH.exists():
            hist_lines = [
                json.loads(line)
                for line in RETRAINING_HISTORY_PATH.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            if hist_lines:
                st.markdown("#### Riwayat Batch Retraining")
                st.dataframe(pd.DataFrame(hist_lines).iloc[::-1], width="stretch", hide_index=True)

    # ==================================================================
    # TAB 4: DATA CONTRACT (AI ENG / FS) & SIMULATOR HPP (MA vs FIFO)
    # ==================================================================
    with tab4:
        st.subheader("Simulator Valuasi HPP saat Harga Bahan Berubah (Moving Average vs FIFO)")
        st.caption(
            "Menunjukkan perbedaan HPP terealisasi dan nilai persediaan akhir antara Moving Average dan FIFO "
            "(contoh bawaan: inflasi Espresso Blend Beska 1 Juli 2025 dari Rp 220 → Rp 233,20/gram)."
        )

        sc1, sc2, sc3, sc4, sc5 = st.columns(5)
        init_stk = sc1.number_input("Stok Lama (gram/ml)", min_value=0.0, value=4000.0, step=500.0)
        init_cst = sc2.number_input("Harga Lama (Rp/unit)", min_value=0.0, value=220.0, step=1.0)
        add_stk = sc3.number_input("Qty Restock Baru", min_value=0.0, value=5000.0, step=500.0)
        add_cst = sc4.number_input("Harga Baru (Rp/unit)", min_value=0.0, value=233.2, step=1.0)
        use_qty = sc5.number_input("Pemakaian Transaksi", min_value=0.0, value=5500.0, step=500.0)

        sim = simulate_cost_valuation(init_stk, init_cst, add_stk, add_cst, use_qty)
        r1, r2, r3 = st.columns(3)
        r1.metric(
            "Moving Average — HPP Terealisasi",
            _fmt_rp(sim["moving_average"]["realized_hpp"]),
            delta=f"Biaya aktif: Rp {sim['moving_average']['new_active_unit_cost']}/unit",
        )
        r2.metric(
            "FIFO — HPP Terealisasi",
            _fmt_rp(sim["fifo"]["realized_hpp"]),
            delta=f"Lama: {sim['fifo']['used_from_old_batch']:.0f} | Baru: {sim['fifo']['used_from_new_batch']:.0f}",
        )
        r3.metric(
            "Selisih HPP (MA - FIFO)",
            _fmt_rp(sim["hpp_difference_ma_minus_fifo"]),
            help="Saat harga naik, Moving Average mengakui kenaikan biaya lebih cepat (HPP lebih tinggi), sedangkan FIFO menghabiskan stok murah lama terlebih dulu.",
        )

        st.divider()
        st.subheader("Kontrak Data Read-Only untuk Tim AI Engineer (RAG pgvector) & Tim Full-Stack")
        st.markdown(
            """
            - **File Output Terstruktur:** `ai-service/artifacts/latest_replenishment_output.json`
            - **Next.js API Bridge:** `GET /api/ai/forecast` (sudah terhubung ke `src/components/forecast/ForecastView.tsx`)
            - **FastAPI Endpoint:** `GET /api/v1/replenishment` & `GET /api/v1/suppliers`
            - **Draft SQL Read-Only (Supabase):** `prisma/sql/draft_ml_unified_and_forecast_contract.sql`
            """
        )
        with st.expander("Lihat Preview Payload JSON Output Replenishment AI"):
            preview_payload = {
                "schema_version": plan["schema_version"],
                "model_version": plan.get("model_version"),
                "generated_at": plan["generated_at"],
                "summary": plan["summary"],
                "sample_item": plan["items"][0] if plan["items"] else None,
                "by_category_keys": [c["category"] for c in plan["by_category"]],
                "by_supplier_keys": [
                    {"supplier_id": s["supplier_id"], "supplier_name": s["supplier_name"]}
                    for s in plan["by_supplier"]
                ],
            }
            st.json(preview_payload)


if __name__ == "__main__":
    main()
