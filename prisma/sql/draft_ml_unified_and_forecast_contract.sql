-- ============================================================================
-- BeskaBean Coffee Roastery POS — Draft SQL Supplement (AI Replenishment &
-- 1-Table Unified Batch Retraining Contract)
-- File: prisma/sql/draft_ml_unified_and_forecast_contract.sql
--
-- CATATAN PENTING:
-- File ini adalah DRAFT siap-review untuk tim Database / Full-Stack / AI Eng
-- (belum dieksekusi ke database produksi bersama). Seluruh objek mematuhi
-- Supabase Postgres Best Practices:
--   - security_invoker = true pada seluruh SQL Views
--   - RLS aktif pada seluruh tabel publik
--   - Tipe data presisi (bigint identity, numeric, timestamptz, text)
--   - Principle of Least Privilege (role read-only untuk RAG & AI Service)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. READ-ONLY VIEW: 1 TABEL TERPADU UNTUK BATCH RETRAINING BERKALA
--    Granularitas: (feature_date, ingredient_id) — Full Cartesian Grid
--    Seluruh fitur lag, rolling, dan harga aktif dihitung kausal (<= t-1)
--    menggunakan SQL window function ROWS BETWEEN N PRECEDING AND 1 PRECEDING.
--    Dipakai bersama oleh DS Replenishment (Task B) & DS Outlet/HPP (Task A).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW "v_ml_unified_training_features"
WITH (security_invoker = true) AS
WITH date_bounds AS (
  SELECT
    MIN((o."created_at" AT TIME ZONE 'Asia/Jakarta')::DATE) AS min_dt,
    MAX((o."created_at" AT TIME ZONE 'Asia/Jakarta')::DATE) AS max_dt
  FROM "orders" o
),
calendar_days AS (
  SELECT gs::DATE AS feature_date
  FROM date_bounds b,
       LATERAL generate_series(b.min_dt, b.max_dt, INTERVAL '1 day') AS gs
),
outlet_orders_daily AS (
  SELECT
    (o."created_at" AT TIME ZONE 'Asia/Jakarta')::DATE AS feature_date,
    COUNT(*)::INT AS outlet_order_count,
    COALESCE(SUM(o."total_amount"), 0)::NUMERIC(14,2) AS outlet_net_revenue,
    COALESCE(SUM(o."total_hpp"), 0)::NUMERIC(14,2) AS outlet_hpp_teoritis
  FROM "orders" o
  WHERE o."status" = 'COMPLETED'
  GROUP BY 1
),
outlet_logs_daily AS (
  SELECT
    (il."timestamp" AT TIME ZONE 'Asia/Jakarta')::DATE AS feature_date,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'DEDUCT' THEN ABS(il."qty_change") * il."unit_cost_recorded" ELSE 0 END), 0)::NUMERIC(14,2) AS log_hpp_teoritis,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'WASTE' THEN ABS(il."qty_change") * il."unit_cost_recorded" ELSE 0 END), 0)::NUMERIC(14,2) AS outlet_waste_cost,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'OPNAME_DIFF' THEN (-il."qty_change") * il."unit_cost_recorded" ELSE 0 END), 0)::NUMERIC(14,2) AS outlet_opname_cost
  FROM "inventory_logs" il
  WHERE il."mutation_type" IN ('DEDUCT', 'WASTE', 'OPNAME_DIFF')
  GROUP BY 1
),
outlet_daily AS (
  SELECT
    c.feature_date,
    COALESCE(oo.outlet_order_count, 0) AS outlet_order_count,
    COALESCE(ol.log_hpp_teoritis, oo.outlet_hpp_teoritis, 0)::NUMERIC(14,2) AS outlet_hpp_teoritis,
    (COALESCE(ol.outlet_waste_cost, 0) + COALESCE(ol.outlet_opname_cost, 0))::NUMERIC(14,2) AS outlet_variance_cost,
    (COALESCE(ol.log_hpp_teoritis, oo.outlet_hpp_teoritis, 0) + COALESCE(ol.outlet_waste_cost, 0) + COALESCE(ol.outlet_opname_cost, 0))::NUMERIC(14,2) AS outlet_hpp_aktual,
    ROUND(
      (COALESCE(ol.outlet_waste_cost, 0) + COALESCE(ol.outlet_opname_cost, 0))
      / NULLIF(COALESCE(ol.log_hpp_teoritis, oo.outlet_hpp_teoritis, 0), 0) * 100.0,
      2
    ) AS outlet_shrinkage_pct
  FROM calendar_days c
  LEFT JOIN outlet_orders_daily oo ON oo.feature_date = c.feature_date
  LEFT JOIN outlet_logs_daily ol ON ol.feature_date = c.feature_date
),
outlet_causal AS (
  SELECT
    od.*,
    LAG(od.outlet_order_count, 1) OVER (ORDER BY od.feature_date) AS outlet_lag_1d_orders,
    LAG(od.outlet_order_count, 7) OVER (ORDER BY od.feature_date) AS outlet_lag_7d_orders,
    LAG(od.outlet_order_count, 14) OVER (ORDER BY od.feature_date) AS outlet_lag_14d_orders,
    AVG(od.outlet_order_count) OVER (ORDER BY od.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS outlet_rolling_7d_orders,
    STDDEV_SAMP(od.outlet_order_count) OVER (ORDER BY od.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS outlet_rolling_7d_std_orders,
    AVG(od.outlet_order_count) OVER (ORDER BY od.feature_date ROWS BETWEEN 14 PRECEDING AND 1 PRECEDING) AS outlet_rolling_14d_orders,
    LAG(od.outlet_hpp_aktual, 1) OVER (ORDER BY od.feature_date) AS outlet_lag_1d_hpp_aktual,
    LAG(od.outlet_hpp_aktual, 7) OVER (ORDER BY od.feature_date) AS outlet_lag_7d_hpp_aktual,
    AVG(od.outlet_hpp_aktual) OVER (ORDER BY od.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS outlet_rolling_7d_hpp_aktual,
    AVG(od.outlet_shrinkage_pct) OVER (ORDER BY od.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS outlet_rolling_7d_shrinkage_pct
  FROM outlet_daily od
),
sku_logs_daily AS (
  SELECT
    (il."timestamp" AT TIME ZONE 'Asia/Jakarta')::DATE AS feature_date,
    il."ingredient_id",
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'DEDUCT' THEN ABS(il."qty_change") ELSE 0 END), 0)::NUMERIC(14,3) AS usage_qty,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'WASTE' THEN ABS(il."qty_change") ELSE 0 END), 0)::NUMERIC(14,3) AS waste_qty,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'OPNAME_DIFF' THEN GREATEST(-il."qty_change", 0) ELSE 0 END), 0)::NUMERIC(14,3) AS opname_diff_qty,
    COALESCE(SUM(CASE WHEN il."mutation_type" = 'RESTOCK' THEN il."qty_change" ELSE 0 END), 0)::NUMERIC(14,3) AS restock_qty,
    (ARRAY_AGG(il."unit_cost_recorded" ORDER BY il."timestamp" DESC))[1] AS observed_unit_cost
  FROM "inventory_logs" il
  GROUP BY 1, 2
),
panel_base AS (
  SELECT
    c.feature_date,
    i."ingredient_id",
    i."ingredient_name",
    i."category"::TEXT AS category,
    i."unit"::TEXT AS unit,
    i."unit_cost" AS master_unit_cost,
    i."shelf_life_days",
    i."reorder_point",
    i."supplier_lead_time_days",
    COALESCE(sl.usage_qty, 0)::NUMERIC(14,3) AS usage_qty,
    COALESCE(sl.waste_qty, 0)::NUMERIC(14,3) AS waste_qty,
    COALESCE(sl.opname_diff_qty, 0)::NUMERIC(14,3) AS opname_diff_qty,
    COALESCE(sl.restock_qty, 0)::NUMERIC(14,3) AS restock_qty,
    sl.observed_unit_cost
  FROM calendar_days c
  CROSS JOIN "ingredients" i
  LEFT JOIN sku_logs_daily sl
    ON sl.feature_date = c.feature_date
   AND sl."ingredient_id" = i."ingredient_id"
),
panel_causal AS (
  SELECT
    pb.*,
    COALESCE(
      LAG(pb.observed_unit_cost, 1) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date),
      pb.master_unit_cost
    ) AS unit_cost_active,
    LAG(pb.usage_qty, 1) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date) AS lag_1d_usage_qty,
    LAG(pb.usage_qty, 7) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date) AS lag_7d_usage_qty,
    LAG(pb.usage_qty, 14) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date) AS lag_14d_usage_qty,
    AVG(pb.usage_qty) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS rolling_7d_usage_mean,
    STDDEV_SAMP(pb.usage_qty) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS rolling_7d_usage_std,
    AVG(pb.usage_qty) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date ROWS BETWEEN 14 PRECEDING AND 1 PRECEDING) AS rolling_14d_usage_mean,
    SUM(pb.waste_qty) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date ROWS BETWEEN 7 PRECEDING AND 1 PRECEDING) AS rolling_7d_waste_qty,
    LEAD(pb.usage_qty, 1) OVER (PARTITION BY pb."ingredient_id" ORDER BY pb.feature_date) AS target_next_1d_usage_qty
  FROM panel_base pb
)
SELECT
  pc.feature_date AS "date",
  pc."ingredient_id",
  pc."ingredient_name",
  pc.category,
  pc.unit,
  pc."shelf_life_days",
  pc."reorder_point",
  pc."supplier_lead_time_days",
  pc.usage_qty,
  pc.waste_qty,
  pc.opname_diff_qty,
  pc.restock_qty,
  (pc.usage_qty + pc.waste_qty + pc.opname_diff_qty) AS total_outflow_qty,
  pc.unit_cost_active,
  pc.lag_1d_usage_qty,
  pc.lag_7d_usage_qty,
  pc.lag_14d_usage_qty,
  ROUND(pc.rolling_7d_usage_mean::NUMERIC, 3) AS rolling_7d_usage_mean,
  ROUND(pc.rolling_7d_usage_std::NUMERIC, 3) AS rolling_7d_usage_std,
  ROUND(pc.rolling_14d_usage_mean::NUMERIC, 3) AS rolling_14d_usage_mean,
  ROUND(pc.rolling_7d_waste_qty::NUMERIC, 3) AS rolling_7d_waste_qty,
  pc.target_next_1d_usage_qty,
  -- Context Outlet (Berbagi Pakai dengan DS Task A)
  oc.outlet_order_count,
  oc.outlet_hpp_teoritis,
  oc.outlet_variance_cost,
  oc.outlet_hpp_aktual,
  oc.outlet_shrinkage_pct,
  oc.outlet_lag_1d_orders,
  oc.outlet_lag_7d_orders,
  oc.outlet_lag_14d_orders,
  ROUND(oc.outlet_rolling_7d_orders::NUMERIC, 3) AS outlet_rolling_7d_orders,
  ROUND(oc.outlet_rolling_7d_std_orders::NUMERIC, 3) AS outlet_rolling_7d_std_orders,
  ROUND(oc.outlet_rolling_14d_orders::NUMERIC, 3) AS outlet_rolling_14d_orders,
  oc.outlet_lag_1d_hpp_aktual,
  oc.outlet_lag_7d_hpp_aktual,
  ROUND(oc.outlet_rolling_7d_hpp_aktual::NUMERIC, 2) AS outlet_rolling_7d_hpp_aktual,
  ROUND(oc.outlet_rolling_7d_shrinkage_pct::NUMERIC, 2) AS outlet_rolling_7d_shrinkage_pct,
  -- Fitur Kalender (Pure Calendar, Zero Leakage)
  (EXTRACT(ISODOW FROM pc.feature_date)::INT - 1) AS day_of_week,
  EXTRACT(MONTH FROM pc.feature_date)::INT AS month,
  CASE WHEN EXTRACT(ISODOW FROM pc.feature_date) >= 5 THEN 1 ELSE 0 END AS is_weekend,
  CASE WHEN EXTRACT(DAY FROM pc.feature_date) >= 25 OR EXTRACT(DAY FROM pc.feature_date) <= 5 THEN 1 ELSE 0 END AS is_payday
FROM panel_causal pc
INNER JOIN outlet_causal oc ON oc.feature_date = pc.feature_date;


-- ----------------------------------------------------------------------------
-- 2. TABEL OUTPUT PREDIKSI READ-FRIENDLY (Kontrak untuk Tim AI Eng RAG & FS)
--    Ditulis secara periodik oleh `ai-service` setelah Batch Retraining /
--    inferensi harian, sehingga Tim AI Eng (RAG pgvector via Prisma Read-Only)
--    dan Tim Full-Stack cukup melakukan SELECT cepat tanpa memanggil Python.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ml_replenishment_forecasts" (
  "id"                         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "forecast_date"              DATE NOT NULL,
  "model_version"              TEXT NOT NULL,
  "ingredient_id"              VARCHAR(10) NOT NULL REFERENCES "ingredients"("ingredient_id") ON DELETE RESTRICT,
  "category"                   TEXT NOT NULL,
  "supplier_id"                TEXT NOT NULL,
  "supplier_name"              TEXT NOT NULL,
  "available_stock"            NUMERIC(14,3) NOT NULL CHECK ("available_stock" >= 0),
  "pred_next_1d_p50"           NUMERIC(14,3) NOT NULL CHECK ("pred_next_1d_p50" >= 0),
  "pred_lead_time_p50"         NUMERIC(14,3) NOT NULL CHECK ("pred_lead_time_p50" >= 0),
  "pred_lead_time_p90"         NUMERIC(14,3) NOT NULL CHECK ("pred_lead_time_p90" >= "pred_lead_time_p50"),
  "dynamic_safety_stock"       NUMERIC(14,3) NOT NULL CHECK ("dynamic_safety_stock" >= 0),
  "dynamic_rop"                NUMERIC(14,3) NOT NULL CHECK ("dynamic_rop" >= 0),
  "days_until_depleted"        NUMERIC(8,2)  NOT NULL CHECK ("days_until_depleted" >= 0),
  "urgency"                    TEXT NOT NULL CHECK ("urgency" IN ('emergency', 'critical', 'warning', 'safe')),
  "moq"                        NUMERIC(14,3) NOT NULL CHECK ("moq" > 0),
  "recommended_order_qty"      NUMERIC(14,3) NOT NULL CHECK ("recommended_order_qty" >= 0),
  "estimated_po_cost_rp"       NUMERIC(14,2) NOT NULL CHECK ("estimated_po_cost_rp" >= 0),
  "shelf_life_capped"          BOOLEAN NOT NULL DEFAULT FALSE,
  "po_schedule_action"         TEXT NOT NULL,
  "overstock_risk_note"        TEXT,
  "confidence_score"           NUMERIC(4,2) NOT NULL CHECK ("confidence_score" >= 0 AND "confidence_score" <= 1),
  "generated_at"               TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "uq_ml_replenishment_date_ing_ver" UNIQUE ("forecast_date", "ingredient_id", "model_version")
);

CREATE INDEX IF NOT EXISTS "idx_ml_replenishment_date_urgency"
  ON "ml_replenishment_forecasts" ("forecast_date" DESC, "urgency");

CREATE INDEX IF NOT EXISTS "idx_ml_replenishment_category"
  ON "ml_replenishment_forecasts" ("category", "forecast_date" DESC);

CREATE INDEX IF NOT EXISTS "idx_ml_replenishment_supplier"
  ON "ml_replenishment_forecasts" ("supplier_id", "forecast_date" DESC);

ALTER TABLE "ml_replenishment_forecasts" ENABLE ROW LEVEL SECURITY;

-- View praktis: selalu kembalikan rekomendasi versi terbaru per bahan untuk RAG & UI
CREATE OR REPLACE VIEW "v_latest_replenishment_recommendations"
WITH (security_invoker = true) AS
SELECT DISTINCT ON (f."ingredient_id")
  f.*,
  i."ingredient_name",
  i."unit"::TEXT AS unit,
  i."shelf_life_days",
  i."supplier_lead_time_days"
FROM "ml_replenishment_forecasts" f
INNER JOIN "ingredients" i ON i."ingredient_id" = f."ingredient_id"
ORDER BY f."ingredient_id", f."forecast_date" DESC, f."generated_at" DESC;


-- ----------------------------------------------------------------------------
-- 3. OPSIONAL: MASTER SUPPLIER (Jika Tim DB Memilih Persist ke PostgreSQL)
--    Selaras 1:1 dengan data/RAG.md & ai-service/config/replenishment_policy.json
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "suppliers" (
  "supplier_id"        VARCHAR(10) PRIMARY KEY,
  "supplier_name"      TEXT NOT NULL UNIQUE,
  "lead_time_days"     SMALLINT NOT NULL CHECK ("lead_time_days" > 0),
  "delivery_schedule"  TEXT NOT NULL,
  "contact_pic"        TEXT,
  "contact_phone"      TEXT,
  "notes"              TEXT,
  "created_at"         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE "suppliers" ENABLE ROW LEVEL SECURITY;


-- ----------------------------------------------------------------------------
-- 4. LEAST-PRIVILEGE READ-ONLY ROLE UNTUK TIM AI ENG (RAG pgvector / Prisma)
--    Menjamin koneksi RAG/Agent hanya dapat melakukan SELECT (Read-Only).
-- ----------------------------------------------------------------------------
-- DO $$
-- BEGIN
--   IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'beskabean_ai_readonly') THEN
--     CREATE ROLE beskabean_ai_readonly NOLOGIN;
--   END IF;
-- END $$;
--
-- GRANT USAGE ON SCHEMA public TO beskabean_ai_readonly;
-- GRANT SELECT ON
--   "v_ingredient_stock_status",
--   "v_orders_analytical",
--   "v_menu_profitability",
--   "v_ingredient_shrinkage_summary",
--   "v_ml_unified_training_features",
--   "v_latest_replenishment_recommendations",
--   "ml_replenishment_forecasts"
-- TO beskabean_ai_readonly;
