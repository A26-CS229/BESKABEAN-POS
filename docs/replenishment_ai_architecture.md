# Dokumentasi Arsitektur & Implementasi: Prediksi Kebutuhan Pasokan & Rekomendasi Restock AI

Dokumen ini merupakan dokumentasi teknis resmi untuk modul **Prediksi Kebutuhan Pasokan & Rekomendasi Restock AI (*Warehouse Replenishment Engine*)** pada proyek **BESKABEAN-POS** (Capstone Project Tim A26-CS229 — Outlet BeskaBean Coffee Roastery Cabang UPN Veteran Jakarta).

---

## 1. Pemetaan Ruang Lingkup & Batas Koordinasi Lintas Tim

Agar setiap anggota tim bekerja paralel tanpa *scope creep* maupun konflik merge, batas tanggung jawab dipetakan sebagai berikut:

| Role Tim | Ruang Lingkup Utama | Artefak / Kontrak Integrasi |
| :--- | :--- | :--- |
| **Data Scientist — Replenishment AI *(Scope Dokumen Ini)*** | 1 Tabel Terpadu untuk *Batch Retraining*, Hybrid Demand Forecasting (`H+1` & `Lead-Time L`), Replenishment Optimizer (Dynamic ROP, Safety Stock P90, Shelf-Life Cap, MOQ, Kategori & Supplier), Streamlit mandiri, FastAPI opsional, integrasi [ForecastView.tsx](../src/components/forecast/ForecastView.tsx), Notebook 04, & Dokumentasi. | `ai-service/`, `data/processed/ml_unified_training_table.csv`, `notebooks/04_hybrid_replenishment_modeling.ipynb`, `src/app/api/ai/forecast/route.ts`, `src/app/api/ai/suppliers/route.ts`, `src/components/forecast/ForecastView.tsx`. |
| **Data Scientist Lain** | Pemantauan penjualan (produk terlaris, penjualan harian/mingguan/bulanan/tahunan) & *forecast* volume/HPP level outlet. | Berbagi pakai **1 Tabel Terpadu** (`ml_unified_training_table.csv` / `v_ml_unified_training_features`) yang sudah memuat target & fitur kausal level outlet (`outlet_order_count`, `outlet_hpp_aktual`, `outlet_shrinkage_pct`). |
| **Tim Full-Stack (FS)** | Pemisahan UI Dashboard **POS (Kasir)** vs **Owner/Manager (Produksi & Analitik)** serta pemeliharaan transaksi POS & stok. | Mengonsumsi `GET /api/ai/forecast` dan `GET/POST/PATCH/DELETE /api/ai/suppliers` yang sudah terpasang di [ForecastView.tsx](../src/components/forecast/ForecastView.tsx). |
| **Tim AI Engineer** | Implementasi RAG semantik menggunakan **`pgvector` via Prisma** dengan **Read-Only Access to DB**. | Mengonsumsi [data/RAG.md](../data/RAG.md) yang telah diselaraskan + output prediksi *read-only* di `ai-service/artifacts/latest_replenishment_output.json` atau draft view SQL `v_latest_replenishment_recommendations`. |

---

## 2. Arsitektur End-to-End Sistem Replenishment AI

```mermaid
flowchart LR
    subgraph DATA["Layer 1: Sumber Data Operasional"]
        PG["Supabase PostgreSQL (OLTP + Read-Only Views)"]
        CSV["Fallback Lokal: data/processed/*_clean.csv"]
        POL["Config Kebijakan & 5 Supplier: ai-service/config/replenishment_policy.json"]
    end

    subgraph UNIFIED["Layer 2: 1 Tabel Terpadu (Zero Leakage <= t-1)"]
        UT["ml_unified_training_table.csv / v_ml_unified_training_features (3.650 x 67)"]
    end

    subgraph ENGINE["Layer 3: Hybrid ML & Batch Retraining (ai-service/)"]
        TRAIN["train_pipeline.py (Batch Retraining + Quality Gate)"]
        TS["Base 1: Per-SKU Holt-Winters + RidgeCV"]
        XGB["Base 2: Scale-Normalized Global XGBoost (P50 & P90)"]
        BLEND["Shrinkage-Regularized Per-SKU Blending"]
        OPT["Replenishment Optimizer (Dynamic ROP, Safety Stock, Shelf-Life Cap, MOQ)"]
        ART["Artifacts: joblib + evaluation_report.json + latest_replenishment_output.json"]
    end

    subgraph CONSUMERS["Layer 4: Konsumen & Integrasi"]
        ST["Streamlit App Mandiri (Langsung ke AI/DB tanpa Next.js)"]
        API["FastAPI Service (api.py)"]
        NEXT["Next.js ForecastView.tsx (/api/ai/forecast & /api/ai/suppliers)"]
        RAG["Tim AI Eng: RAG pgvector via Prisma (Read-Only SELECT)"]
    end

    PG --> UT
    CSV --> UT
    POL --> UT
    UT --> TRAIN
    TRAIN --> TS
    TRAIN --> XGB
    TS --> BLEND
    XGB --> BLEND
    BLEND --> OPT
    POL --> OPT
    OPT --> ART
    ART --> ST
    ART --> API
    ART --> NEXT
    ART -.-> RAG
    POL --> NEXT
```

---

## 3. Desain 1 Tabel Terpadu untuk Batch Retraining Berkala

Sesuai kesepakatan rapat, proses *batch retraining* berkala tidak lagi menarik fitur dari dua file terpisah (`daily_hpp_features.csv` dan `daily_ingredient_demand_features.csv`), melainkan dari **1 Tabel Terpadu**:
- **File lokal:** `data/processed/ml_unified_training_table.csv` (dibangun otomatis oleh [`ai-service/src/unified_feature_store.py`](../ai-service/src/unified_feature_store.py))
- **Draft View PostgreSQL:** `v_ml_unified_training_features` pada [`prisma/sql/draft_ml_unified_and_forecast_contract.sql`](../prisma/sql/draft_ml_unified_and_forecast_contract.sql)
- **Dimensi Historis 2025:** `3.650 baris × 67 kolom` (*full Cartesian grid* `365 hari × 10 bahan baku`, menjamin hari nol pada `ING10` tidak bolong).

### Kelompok Kolom & Kontrak Anti-Leakage
1. **Kunci & Metadata Pengadaan (`X`):** `date`, `ingredient_id`, `ingredient_name`, `category`, `unit`, `supplier_id`, `supplier_name`, `moq`, `order_step`, `shelf_life_days`, `reorder_point`, `supplier_lead_time_days`.
2. **Fitur Kausal Bahan Baku (`X`, strictly `<= t-1`):** `unit_cost_active`, `lag_1d_usage_qty`, `lag_7d_usage_qty`, `lag_14d_usage_qty`, `rolling_7d_usage_mean`, `rolling_7d_usage_std`, `rolling_14d_usage_mean`, `rolling_7d_waste_qty`, `rolling_7d_shrinkage_rate`, `days_since_last_restock`.
3. **Fitur Konteks Outlet Terpadu (`X`, strictly `<= t-1`, berbagi pakai DS Task A):** `outlet_lag_1d_orders`, `outlet_lag_7d_orders`, `outlet_lag_14d_orders`, `outlet_rolling_7d_orders`, `outlet_rolling_7d_std_orders`, `outlet_rolling_14d_orders`, `outlet_lag_1d_hpp_aktual`, `outlet_lag_7d_hpp_aktual`, `outlet_rolling_7d_hpp_aktual`, `outlet_rolling_7d_shrinkage_pct`, `active_espresso_unit_cost`, `active_creamy_milk_unit_cost`.
4. **Fitur Kalender & Horizon Murni (`X`, 100% diketahui sebelum hari `t`):** `day_of_week`, `month`, `is_weekend`, `is_payday`, `dow_sin`, `dow_cos`, `month_sin`, `month_cos`, `next_1d_day_of_week`, `next_1d_is_weekend`, `next_1d_is_payday`, `future_lt_weekend_days`, `future_lt_payday_days`, `future_lt_weekend_share`, `future_lt_payday_share`.
5. **Kolom Target (`y`, dilarang masuk fitur `X`):**
   - Level Bahan (Replenishment): `usage_qty`, `target_next_1d_usage_qty` (`t+1`), `target_lead_time_usage_qty` ($\sum_{k=1}^{L} \text{usage\_qty}(t+k)$).
   - Level Outlet (DS Lain): `outlet_order_count`, `outlet_total_cups`, `outlet_gross_revenue`, `outlet_hpp_teoritis`, `outlet_hpp_aktual`, `outlet_shrinkage_pct`.
6. **Temporal Split:** `train` (`2025-01-01..2025-09-30`, 2.730 baris), `val` (`2025-10-01..2025-11-30`, 610 baris), `test` (`2025-12-01..2025-12-31`, 310 baris). Untuk data produksi baru di masa depan, split otomatis beralih ke *expanding temporal window* (`75% / 15% / 10%`).

---

## 4. Arsitektur Hybrid Modelling & Hasil Evaluasi Aktual

Diimplementasikan pada [`ai-service/src/hybrid_forecaster.py`](../ai-service/src/hybrid_forecaster.py) dan dieksperimenkan secara reproduktif di [`notebooks/04_hybrid_replenishment_modeling.ipynb`](../notebooks/04_hybrid_replenishment_modeling.ipynb):

1. **Base Model 1 — Per-SKU Statistical Time-Series (`statsmodels` Holt-Winters + `RidgeCV`):**
   - Mengekstrak faktor musiman mingguan (`period=7`) per bahan secara murni dari set `train`, lalu mengombinasikannya dengan `RidgeCV` (`alphas = [5, 20, 60, 150, 400]`) atas fitur lag, rolling, dan indikator kalender horizon.
2. **Base Model 2 — Scale-Normalized Global Panel `XGBoost` (Point `P50` & Quantile `P90`):**
   - Karena skala volume 10 bahan berbeda hingga ~770× (`ING02` Susu UHT ~8.171 ml/hari vs `ING10` Botol 500ml ~10,6 pcs/hari), target dinormalisasi per skala rata-rata SKU sehingga seluruh 10 bahan berkontribusi seimbang pada pohon keputusan.
   - Melatih `XGBRegressor(objective="reg:absoluteerror")` untuk estimasi titik `P50` dan `XGBRegressor(objective="reg:quantileerror", quantile_alpha=0.90)` dengan kalibrasi *conformal* pada `val` untuk batas atas `P90` (*Dynamic Safety Stock*).
3. **Hybrid Blending Layer (Shrinkage-Regularized Per-SKU Weighting):**
   - Bobot blending $\alpha_i \in [0.15, 0.85]$ per bahan dioptimasi pada `val` dengan regularisasi $L_2$ menuju bobot optimal global:
     $$\hat{y}^{\text{hybrid}}_{i,t} = \alpha_i \cdot \hat{y}^{\text{xgb}}_{i,t} + (1 - \alpha_i) \cdot \hat{y}^{\text{ts}}_{i,t}$$

### Hasil Evaluasi Holdout Test Set (Desember 2025)

| Horizon | Model | WAPE (%) | MAE | RMSE | Pinball P90 | P90 Coverage (%) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Lead-Time `[t+1..t+L]` *(Utama ROP)*** | Seasonal Naive Baseline | 21,00% | 960,31 | 1.860,05 | — | — |
| | Statistical TS (HW + RidgeCV) | 12,16% | 555,96 | 1.163,64 | — | — |
| | Global Panel XGBoost | 12,10% | 553,28 | 1.146,39 | — | — |
| | **Hybrid Ensemble (TS + XGBoost)** | **12,02%** | **549,62** | **1.143,47** | **124,89** | **90,32%** |
| **H+1 *(Pemakaian Besok)*** | Seasonal Naive Baseline | 37,51% | 749,51 | 1.610,11 | — | — |
| | Statistical TS (HW + RidgeCV) | 17,58% | 351,22 | 788,29 | — | — |
| | Global Panel XGBoost | 18,19% | 363,52 | 789,12 | — | — |
| | **Hybrid Ensemble (TS + XGBoost)** | **17,74%** | **354,39** | **785,92** | **94,27** | **88,33%** |

> **Ringkasan Kualitas:** Pada horizon utama *Lead-Time*, **Hybrid Ensemble (12,02% WAPE)** mengungguli *Seasonal Naive* (-42,8% reduksi error) sekaligus mengungguli kedua model tunggalnya (*Statistical TS* 12,16% dan *Global XGBoost* 12,10%), dengan *empirical coverage* kuantil atas **90,32%** (sangat presisi terhadap target 90%).

### Hasil Backtest Simulasi Operasional (Desember 2025 — 10 Bahan × 31 Hari)

| Kebijakan Persediaan | Total Stockout Days | Total Spoilage Risk Days (Dairy 14h) | Rata-rata Coverage (Hari) | Total Frekuensi PO |
| :--- | :---: | :---: | :---: | :---: |
| Static ROP (Baseline + Manual Buffer 35%) | 2 hari | 1 hari | 5,95 hari | 43 PO |
| **Dynamic Hybrid AI (P50/P90 + Shelf-Life Cap)** | **1 hari (-50%)** | **0 hari (-100%)** | **5,44 hari (-8,6%)** | **42 PO** |

---

## 5. Formulasi Warehouse Replenishment Optimizer

Diimplementasikan pada [`ai-service/src/replenishment_engine.py`](../ai-service/src/replenishment_engine.py) dan disinkronkan di [`src/lib/replenishment-bridge.ts`](../src/lib/replenishment-bridge.ts):

1. **Stok Siap Pakai:**
   $$\text{available\_stock} = \max(0, \text{physical\_stock} - \text{reserved\_stock})$$
2. **Dynamic Safety Stock & Dynamic ROP:**
   $$\text{Dynamic Safety Stock} = \max\!\left(\hat{D}_{L, P90} - \hat{D}_{L, P50},\; 1.28 \cdot \sigma_{7d} \cdot \sqrt{L}\right)$$
   $$\text{Dynamic ROP} = \hat{D}_{L, P50} + \text{Dynamic Safety Stock}$$
3. **Klasifikasi Urgensi:**
   - **`EMERGENCY`:** $\text{available\_stock} \le 0.65 \times \text{Dynamic ROP}$ atau sisa hari $\le L$ → *Emergency Restock* segera.
   - **`CRITICAL`:** $\text{available\_stock} \le \text{Dynamic ROP}$ (atau $\le$ ROP statis) → Wajib masuk PO rutin terdekat (Senin/Kamis 07:15 WIB).
   - **`WARNING`:** Sisa hari $\le L + \text{review\_period}$ → Jadwalkan pada PO rutin berikutnya.
   - **`SAFE`:** Stok aman, rekomendasi order = `0`.
4. **Anti-Overstock (*Shelf-Life Cap*) & Pembulatan MOQ:**
   - Untuk bahan *perishable* (`shelf_life_days <= 30`, khususnya `Susu UHT` dan `Susu Creamy` 14 hari), stok pasca-kedatangan dibatasi maksimal `min(0.70 × shelf_life_days, max_coverage_days)` hari konsumsi agar tidak kedaluwarsa.
   - Pembulatan mengikuti `moq` dan `order_step` per bahan dari `ai-service/config/replenishment_policy.json` (selaras 1:1 dengan [data/RAG.md](../data/RAG.md)), dikelompokkan rapi **per Kategori Bahan** dan **per 5 Pemasok Resmi** lengkap dengan generator draft Purchase Order WhatsApp.

---

## 6. Siklus HPP 3 Fase & Valuasi Perubahan Harga Bahan (Moving Average vs FIFO)

Menjawab kesepakatan rapat poin 1 terkait kapan HPP dihitung dan penanganan fluktuasi harga pasar:

1. **Sebelum Menjual (*Estimasi Modal / Pricing & Produksi*):** Dihitung dari BOM (`SUM(qty_required × unit_cost_aktif)`) untuk penentuan harga jual, analisis margin kotor, dan estimasi modal produksi sebelum buka kasir.
2. **Saat Membeli / Restock (*Update Biaya Persediaan*):** Memperbarui biaya persediaan ketika harga supplier berubah:
   - **Moving Average (*Default Operasional*):**
     $$C_{\text{baru\_avg}} = \frac{Q_{\text{lama}} \cdot C_{\text{lama}} + Q_{\text{restock}} \cdot C_{\text{baru}}}{Q_{\text{lama}} + Q_{\text{restock}}}$$
   - **FIFO (*First-In First-Out* / Selaras FEFO):** Menghabiskan kuantitas pada batch harga lama terlebih dulu, lalu beralih ke harga batch baru saat batch lama habis.
3. **Saat Transaksi (*HPP Terealisasi & Aktual*):** Mengunci `unit_cost_recorded` pada mutasi `DEDUCT` (`order_items.hpp_per_unit`), lalu menambahkan biaya `WASTE` dan `OPNAME_DIFF` untuk memperoleh **HPP Aktual**.

### Studi Kasus Nyata: Inflasi Espresso Blend Beska 1 Juli 2025 (`Rp 220 → Rp 233,20/g`)
Skenario: Stok lama `4.000 g @ Rp 220`, masuk restock baru `5.000 g @ Rp 233,20`, lalu terpakai transaksi `5.500 g` (simulasi tersedia interaktif di Tab 4 Streamlit & fungsi `simulate_cost_valuation`):

| Metode Valuasi | Biaya Satuan Aktif | HPP Terealisasi (5.500 g) | Nilai Stok Akhir (3.500 g) | Karakteristik Operasional |
| :--- | :---: | :---: | :---: | :--- |
| **Moving Average** | Rp 227,33 / g | Rp 1.250.333 | Rp 795.667 | Lebih cepat mencerminkan kenaikan harga di HPP; skema DB ringan (1 kolom `unit_cost`). |
| **FIFO** | Rp 223,60 / g *(4.000g lama + 1.500g baru)* | Rp 1.229.800 | Rp 816.200 | Margin awal terlihat lebih tinggi sampai stok lama habis; butuh tabel `stock_batches` namun selaras FEFO. |
| **Selisih (MA − FIFO)** | +Rp 3,73 / g | **+Rp 20.533** | -Rp 20.533 | Total beban biaya jangka panjang identik; hanya berbeda pada *timing* pengakuan inflasi. |

---

## 7. Kontrak Akses Data (*Data Contract*) untuk Tim AI Engineer & Full-Stack

1. **Untuk Tim AI Engineer (RAG `pgvector` via Prisma — Read-Only Access):**
   - **Basis Pengetahuan:** [data/RAG.md](../data/RAG.md) sudah memuat 5 pemasok (`SUP01`–`SUP05`), kategori, MOQ, kebijakan HPP 3 fase, dan aturan *Shelf-Life Cap*.
   - **Data Rekomendasi Real-Time (Read-Only):**
     - File JSON siap baca: `ai-service/artifacts/latest_replenishment_output.json`
     - Draft SQL PostgreSQL: [`prisma/sql/draft_ml_unified_and_forecast_contract.sql`](../prisma/sql/draft_ml_unified_and_forecast_contract.sql) menyediakan tabel `ml_replenishment_forecasts`, view `v_latest_replenishment_recommendations`, view `v_ml_unified_training_features`, serta blueprint *least-privilege role* `beskabean_ai_readonly` (`GRANT SELECT` saja).
2. **Untuk Tim Full-Stack (Next.js):**
   - Endpoint `GET /api/ai/forecast` otomatis membaca hasil Hybrid Model (`AI_SERVICE_URL` jika aktif → fallback artefak JSON + sinkronisasi stok PostgreSQL langsung via Prisma → fallback baseline).
   - Endpoint `GET/POST/PATCH/DELETE /api/ai/suppliers` mengelola master supplier & MOQ secara ringan pada `ai-service/config/replenishment_policy.json` tanpa mengganggu skema migrasi Prisma tim.
   - Komponen [ForecastView.tsx](../src/components/forecast/ForecastView.tsx) sudah terhubung langsung ke kedua endpoint tersebut.

---

## 8. Panduan Eksekusi & Pengujian

```powershell
# 1. Jalankan Batch Retraining berkala dari 1 tabel terpadu
python ai-service/src/train_pipeline.py --csv-only
# (Hilangkan --csv-only jika DATABASE_URL + psycopg sudah aktif untuk membaca langsung dari Supabase)

# 2. Jalankan Streamlit Mandiri (langsung terhubung ke AI Engine & DB/CSV)
streamlit run ai-service/streamlit_app.py

# 3. (Opsional) Jalankan FastAPI Service untuk integrasi HTTP
uvicorn api:app --app-dir ai-service --host 0.0.0.0 --port 8000 --reload

# 4. Jalankan seluruh automated test suite (Python)
pytest ai-service/tests -v

# 5. Jalankan aplikasi Next.js POS (dengan ForecastView sudah terhubung ke Hybrid AI)
npm run dev
```
