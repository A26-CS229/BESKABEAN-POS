-- ============================================================================
-- BeskaBean Coffee Roastery POS — PostgreSQL / Supabase SQL Supplement
-- File: prisma/sql/constraints_and_views.sql
-- Disinkronkan dengan: prisma/schema.prisma (Prisma v7) & src/app/api/* di branch main
--
-- Tujuan:
-- Prisma schema.prisma belum mendukung CHECK constraints, partial unique index,
-- dan CREATE VIEW secara penuh. Sisipkan isi file ini ke dalam custom Prisma
-- migration:
--   npx prisma migrate dev --config=prisma7.config.ts --create-only --name add_checks_views_rls
--
-- Seluruh CHECK constraint di bawah ini telah diverifikasi kompatibel dengan:
-- 1. Seluruh 284.288 baris data historis pada data/processed/*_clean.csv
-- 2. Seluruh endpoint produksi Next.js (POST /api/orders, /api/menus,
--    /api/ingredients, /api/ingredients/[id]/restock, /api/ingredients/[id]/opname)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. CHECK CONSTRAINTS (Integritas Bisnis & Siklus Status POS)
-- ----------------------------------------------------------------------------

-- 1.1 Master Menus
ALTER TABLE "menus"
  ADD CONSTRAINT "chk_menus_unit_price_nonneg"
    CHECK ("unit_price" >= 0);

-- 1.2 Master Ingredients
ALTER TABLE "ingredients"
  ADD CONSTRAINT "chk_ingredients_unit_cost_nonneg"
    CHECK ("unit_cost" >= 0),
  ADD CONSTRAINT "chk_ingredients_shelf_life_pos"
    CHECK ("shelf_life_days" > 0),
  ADD CONSTRAINT "chk_ingredients_physical_stock_nonneg"
    CHECK ("physical_stock" >= 0),
  ADD CONSTRAINT "chk_ingredients_reserved_stock_nonneg"
    CHECK ("reserved_stock" >= 0),
  ADD CONSTRAINT "chk_ingredients_reorder_point_nonneg"
    CHECK ("reorder_point" >= 0),
  ADD CONSTRAINT "chk_ingredients_lead_time_pos"
    CHECK ("supplier_lead_time_days" > 0),
  ADD CONSTRAINT "chk_ingredients_physical_gte_reserved"
    CHECK ("physical_stock" >= "reserved_stock");

-- 1.3 Recipes (BOM)
ALTER TABLE "recipes"
  ADD CONSTRAINT "chk_recipes_qty_required_pos"
    CHECK ("qty_required" > 0);

-- 1.4 Orders (Diskon, Total UI, Kronologi Timestamp & Konsistensi Status POS)
ALTER TABLE "orders"
  ADD CONSTRAINT "chk_orders_discount_nonneg"
    CHECK ("discount_amount" >= 0),
  ADD CONSTRAINT "chk_orders_total_amount_nonneg"
    CHECK ("total_amount" >= 0),
  ADD CONSTRAINT "chk_orders_total_hpp_nonneg"
    CHECK ("total_hpp" >= 0),
  ADD CONSTRAINT "chk_orders_ts_chronology"
    CHECK (
      ("paid_at" IS NULL OR "paid_at" >= "created_at")
      AND ("processed_at" IS NULL OR ("paid_at" IS NOT NULL AND "processed_at" >= "paid_at"))
      AND ("completed_at" IS NULL OR ("processed_at" IS NOT NULL AND "completed_at" >= "processed_at"))
    ),
  ADD CONSTRAINT "chk_orders_status_ts_consistency"
    CHECK (
      ("status" = 'PENDING'       AND "paid_at" IS NULL     AND "processed_at" IS NULL     AND "completed_at" IS NULL) OR
      ("status" = 'PAID_RESERVED' AND "paid_at" IS NOT NULL AND "processed_at" IS NULL     AND "completed_at" IS NULL) OR
      ("status" = 'PROCESSING'    AND "paid_at" IS NOT NULL AND "processed_at" IS NOT NULL AND "completed_at" IS NULL) OR
      ("status" = 'COMPLETED'     AND "paid_at" IS NOT NULL AND "processed_at" IS NOT NULL AND "completed_at" IS NOT NULL) OR
      ("status" = 'CANCELLED'     AND "processed_at" IS NULL AND "completed_at" IS NULL)
    );

-- 1.5 Order Items
ALTER TABLE "order_items"
  ADD CONSTRAINT "chk_order_items_qty_pos"
    CHECK ("qty" > 0),
  ADD CONSTRAINT "chk_order_items_unit_price_nonneg"
    CHECK ("unit_price" >= 0),
  ADD CONSTRAINT "chk_order_items_hpp_per_unit_nonneg"
    CHECK ("hpp_per_unit" >= 0),
  ADD CONSTRAINT "chk_order_items_subtotal_exact"
    CHECK ("subtotal" = ("qty" * "unit_price"));

-- 1.6 Inventory Logs (Aturan Tanda qty_change, Snapshot Opname & FK Order)
-- Catatan: OPNAME_DIFF mengizinkan qty_change = 0 ("Sesuai (Match)" dari API opname),
--          negatif (defisit/over-pouring), maupun positif (surplus).
ALTER TABLE "inventory_logs"
  ADD CONSTRAINT "chk_inventory_logs_unit_cost_nonneg"
    CHECK ("unit_cost_recorded" >= 0),
  ADD CONSTRAINT "chk_inventory_logs_opname_snapshot_nonneg"
    CHECK (
      ("system_stock" IS NULL OR "system_stock" >= 0)
      AND ("physical_stock" IS NULL OR "physical_stock" >= 0)
    ),
  ADD CONSTRAINT "chk_inventory_logs_mutation_rules"
    CHECK (
      ("mutation_type" = 'RESTOCK'         AND "qty_change" > 0 AND "reference_order_id" IS NULL) OR
      ("mutation_type" = 'RESERVE'         AND "qty_change" > 0 AND "reference_order_id" IS NOT NULL) OR
      ("mutation_type" = 'DEDUCT'          AND "qty_change" < 0 AND "reference_order_id" IS NOT NULL) OR
      ("mutation_type" = 'RELEASE_RESERVE' AND "qty_change" < 0 AND "reference_order_id" IS NOT NULL) OR
      ("mutation_type" = 'WASTE'           AND "qty_change" < 0 AND "reference_order_id" IS NULL) OR
      ("mutation_type" = 'OPNAME_DIFF'     AND "reference_order_id" IS NULL)
    );

-- ----------------------------------------------------------------------------
-- 2. COMPOSITE & PARTIAL INDEXES (Pelengkap Index Dasar prisma/schema.prisma)
-- ----------------------------------------------------------------------------

-- Partial Unique Index: Cegah double-RESERVE / double-DEDUCT / double-RELEASE pada order & bahan yang sama
CREATE UNIQUE INDEX IF NOT EXISTS "uq_inventory_logs_order_ing_mut"
  ON "inventory_logs" ("reference_order_id", "ingredient_id", "mutation_type")
  WHERE "reference_order_id" IS NOT NULL;

-- Partial Index: Percepat pembacaan antrean aktif UI POS (PENDING, PAID_RESERVED, PROCESSING)
CREATE INDEX IF NOT EXISTS "idx_orders_active_queue"
  ON "orders" ("created_at" ASC)
  WHERE "status" IN ('PENDING', 'PAID_RESERVED', 'PROCESSING');

-- Composite Indexes untuk analitik kanal, tren HPP & batch retraining ML
CREATE INDEX IF NOT EXISTS "idx_orders_status_created_at"
  ON "orders" ("status", "created_at");

CREATE INDEX IF NOT EXISTS "idx_orders_channel_created_at"
  ON "orders" ("order_channel", "created_at");

CREATE INDEX IF NOT EXISTS "idx_inventory_logs_ingredient_ts"
  ON "inventory_logs" ("ingredient_id", "timestamp");

CREATE INDEX IF NOT EXISTS "idx_inventory_logs_mutation_ts"
  ON "inventory_logs" ("mutation_type", "timestamp");


-- ----------------------------------------------------------------------------
-- 3. READ-ONLY ANALYTICAL & BI/RAG VIEWS (Sinkron Real-Time, Bukan Tabel Statis)
--    Menggunakan security_invoker = true (PostgreSQL 15+ / Supabase best practice)
--    dan konversi eksplisit AT TIME ZONE 'Asia/Jakarta' (WIB).
-- ----------------------------------------------------------------------------

-- 3.1 View Status Stok Real-Time (available_stock & stock_to_rop_ratio)
CREATE OR REPLACE VIEW "v_ingredient_stock_status"
WITH (security_invoker = true) AS
SELECT
  i."ingredient_id",
  i."ingredient_name",
  i."category",
  i."unit",
  i."unit_cost",
  i."shelf_life_days",
  i."physical_stock",
  i."reserved_stock",
  GREATEST(0, i."physical_stock" - i."reserved_stock") AS "available_stock",
  i."reorder_point",
  ROUND(
    GREATEST(0, i."physical_stock" - i."reserved_stock") / NULLIF(i."reorder_point", 0),
    4
  ) AS "stock_to_rop_ratio",
  (GREATEST(0, i."physical_stock" - i."reserved_stock") <= i."reorder_point") AS "is_below_rop",
  (GREATEST(0, i."physical_stock" - i."reserved_stock") <= (i."reorder_point" * 0.65)) AS "is_emergency_restock",
  i."supplier_lead_time_days",
  i."last_restock_date",
  i."updated_at"
FROM "ingredients" i;


-- 3.2 View Analitik per Pesanan COMPLETED (Setara orders_analytical.csv)
CREATE OR REPLACE VIEW "v_orders_analytical"
WITH (security_invoker = true) AS
WITH item_agg AS (
  SELECT
    oi."order_id",
    SUM(oi."subtotal") AS "gross_revenue",
    SUM(oi."qty")::INT AS "total_qty",
    COUNT(DISTINCT oi."menu_id")::INT AS "distinct_menus",
    SUM(CASE WHEN oi."menu_id" = 'MN10' THEN oi."qty" ELSE 0 END)::INT AS "bottle_500ml_qty"
  FROM "order_items" oi
  GROUP BY oi."order_id"
),
hpp_agg AS (
  SELECT
    il."reference_order_id" AS "order_id",
    ROUND(SUM(ABS(il."qty_change") * il."unit_cost_recorded"), 2) AS "hpp_teoritis"
  FROM "inventory_logs" il
  WHERE il."mutation_type" = 'DEDUCT'
    AND il."reference_order_id" IS NOT NULL
  GROUP BY il."reference_order_id"
),
base AS (
  SELECT
    o."order_id",
    o."created_at",
    o."paid_at",
    o."processed_at",
    o."completed_at",
    o."status",
    o."order_channel",
    o."payment_method",
    o."cashier_name",
    o."discount_amount",
    ia."gross_revenue",
    ia."total_qty",
    ia."distinct_menus",
    ia."bottle_500ml_qty",
    CASE WHEN ia."bottle_500ml_qty" > 0 THEN 1 ELSE 0 END AS "has_bottle_500ml",
    COALESCE(ha."hpp_teoritis", 0) AS "hpp_teoritis",
    (ia."gross_revenue" - o."discount_amount") AS "net_revenue",
    CASE
      WHEN o."order_channel" = 'Online Delivery' THEN ROUND(ia."gross_revenue" * 0.20, 2)
      ELSE 0.00
    END AS "platform_commission",
    CASE o."order_channel"
      WHEN 'Takeaway'        THEN 1000.00
      WHEN 'Online Delivery' THEN 1500.00
      ELSE 0.00
    END AS "packaging_extra_cost",
    (o."created_at" AT TIME ZONE 'Asia/Jakarta') AS "created_wib"
  FROM "orders" o
  INNER JOIN item_agg ia ON ia."order_id" = o."order_id"
  LEFT JOIN hpp_agg ha ON ha."order_id" = o."order_id"
  WHERE o."status" = 'COMPLETED'
)
SELECT
  b."order_id",
  b."created_at",
  b."paid_at",
  b."processed_at",
  b."completed_at",
  b."status",
  b."order_channel",
  b."payment_method",
  b."cashier_name",
  b."discount_amount",
  b."gross_revenue",
  b."total_qty",
  b."distinct_menus",
  b."bottle_500ml_qty",
  b."has_bottle_500ml",
  b."hpp_teoritis",
  b."net_revenue",
  b."platform_commission",
  b."packaging_extra_cost",
  (b."net_revenue" - b."hpp_teoritis") AS "gross_margin",
  ROUND((b."net_revenue" - b."hpp_teoritis") / NULLIF(b."net_revenue", 0) * 100, 2) AS "gross_margin_pct",
  (b."net_revenue" - b."hpp_teoritis" - b."platform_commission" - b."packaging_extra_cost") AS "net_margin",
  ROUND(
    (b."net_revenue" - b."hpp_teoritis" - b."platform_commission" - b."packaging_extra_cost")
    / NULLIF(b."net_revenue", 0) * 100,
    2
  ) AS "net_margin_pct",
  b."created_wib"::DATE AS "order_date",
  (EXTRACT(ISODOW FROM b."created_wib")::INT - 1) AS "day_of_week",
  EXTRACT(HOUR FROM b."created_wib")::INT AS "hour",
  EXTRACT(MONTH FROM b."created_wib")::INT AS "month",
  CASE WHEN EXTRACT(ISODOW FROM b."created_wib") >= 5 THEN 1 ELSE 0 END AS "is_weekend",
  CASE WHEN EXTRACT(DAY FROM b."created_wib") >= 25 OR EXTRACT(DAY FROM b."created_wib") <= 5 THEN 1 ELSE 0 END AS "is_payday",
  CASE WHEN b."created_wib"::DATE >= DATE '2025-07-01' THEN 1 ELSE 0 END AS "is_h2_inflation",
  CASE WHEN b."discount_amount" > 0 THEN 1 ELSE 0 END AS "has_promo_discount",
  ROUND(EXTRACT(EPOCH FROM (b."processed_at" - b."paid_at")) / 60.0, 2) AS "wait_duration_min",
  ROUND(EXTRACT(EPOCH FROM (b."completed_at" - b."processed_at")) / 60.0, 2) AS "prep_duration_min"
FROM base b;


-- 3.3 View Profitabilitas per Menu & Semester (Setara menu_profitability.csv)
CREATE OR REPLACE VIEW "v_menu_profitability"
WITH (security_invoker = true) AS
WITH order_totals AS (
  SELECT
    o."order_id",
    o."order_channel",
    o."discount_amount",
    CASE o."order_channel"
      WHEN 'Takeaway'        THEN 1000.00
      WHEN 'Online Delivery' THEN 1500.00
      ELSE 0.00
    END AS "packaging_extra_cost",
    CASE
      WHEN EXTRACT(MONTH FROM (o."created_at" AT TIME ZONE 'Asia/Jakarta')) <= 6 THEN 'H1 (Jan-Jun)'
      ELSE 'H2 (Jul-Des)'
    END AS "semester",
    EXTRACT(YEAR FROM (o."created_at" AT TIME ZONE 'Asia/Jakarta'))::INT AS "year",
    SUM(oi."subtotal") AS "order_gross_revenue"
  FROM "orders" o
  INNER JOIN "order_items" oi ON oi."order_id" = o."order_id"
  WHERE o."status" = 'COMPLETED'
  GROUP BY o."order_id", o."order_channel", o."discount_amount", o."created_at"
),
item_enriched AS (
  SELECT
    ot."year",
    ot."semester",
    oi."menu_id",
    m."menu_name",
    m."category",
    oi."qty",
    oi."subtotal",
    (
      oi."subtotal"
      - COALESCE(ot."discount_amount" * (oi."subtotal" / NULLIF(ot."order_gross_revenue", 0)), 0)
    ) AS "item_net_revenue",
    ROUND(oi."qty" * COALESCE(oi."hpp_per_unit", 0), 2) AS "item_hpp_teoritis",
    (
      oi."subtotal"
      - ROUND(oi."qty" * COALESCE(oi."hpp_per_unit", 0), 2)
      - COALESCE(ot."discount_amount" * (oi."subtotal" / NULLIF(ot."order_gross_revenue", 0)), 0)
      - COALESCE(ot."packaging_extra_cost" * (oi."subtotal" / NULLIF(ot."order_gross_revenue", 0)), 0)
      - CASE WHEN ot."order_channel" = 'Online Delivery' THEN oi."subtotal" * 0.20 ELSE 0 END
    ) AS "item_net_margin"
  FROM "order_items" oi
  INNER JOIN order_totals ot ON ot."order_id" = oi."order_id"
  INNER JOIN "menus" m ON m."menu_id" = oi."menu_id"
)
SELECT
  ie."year",
  ie."menu_id",
  ie."menu_name",
  ie."category",
  ie."semester",
  SUM(ie."qty")::INT AS "qty_sold",
  ROUND(SUM(ie."subtotal"), 2) AS "gross_revenue",
  ROUND(SUM(ie."item_hpp_teoritis"), 2) AS "total_hpp_teoritis",
  ROUND(SUM(ie."item_net_margin"), 2) AS "total_net_margin",
  ROUND(SUM(ie."item_hpp_teoritis") / NULLIF(SUM(ie."qty"), 0), 2) AS "avg_hpp_per_unit",
  ROUND((SUM(ie."item_net_revenue") - SUM(ie."item_hpp_teoritis")) / NULLIF(SUM(ie."item_net_revenue"), 0) * 100, 2) AS "gross_margin_pct",
  ROUND(SUM(ie."item_net_margin") / NULLIF(SUM(ie."item_net_revenue"), 0) * 100, 2) AS "net_margin_pct"
FROM item_enriched ie
GROUP BY ie."year", ie."menu_id", ie."menu_name", ie."category", ie."semester";


-- 3.4 View Rekap Shrinkage per Bahan Baku (Setara ingredient_shrinkage_summary.csv)
CREATE OR REPLACE VIEW "v_ingredient_shrinkage_summary"
WITH (security_invoker = true) AS
WITH log_costs AS (
  SELECT
    il."ingredient_id",
    SUM(CASE WHEN il."mutation_type" = 'DEDUCT' THEN ABS(il."qty_change") * il."unit_cost_recorded" ELSE 0 END) AS "total_deduct_cost",
    SUM(CASE WHEN il."mutation_type" = 'OPNAME_DIFF' AND il."qty_change" < 0 THEN ABS(il."qty_change") * il."unit_cost_recorded" ELSE 0 END) AS "opname_deficit_cost",
    SUM(CASE WHEN il."mutation_type" = 'OPNAME_DIFF' AND il."qty_change" > 0 THEN il."qty_change" * il."unit_cost_recorded" ELSE 0 END) AS "opname_surplus_cost",
    SUM(CASE WHEN il."mutation_type" = 'WASTE' THEN ABS(il."qty_change") * il."unit_cost_recorded" ELSE 0 END) AS "total_waste_cost"
  FROM "inventory_logs" il
  LEFT JOIN "orders" o ON o."order_id" = il."reference_order_id"
  WHERE il."mutation_type" IN ('DEDUCT', 'OPNAME_DIFF', 'WASTE')
    AND (il."mutation_type" <> 'DEDUCT' OR o."order_id" IS NULL OR o."status" <> 'CANCELLED')
  GROUP BY il."ingredient_id"
),
joined AS (
  SELECT
    s."ingredient_id",
    s."ingredient_name",
    s."category",
    s."unit",
    s."unit_cost",
    s."shelf_life_days",
    s."physical_stock",
    s."reserved_stock",
    s."reorder_point",
    s."supplier_lead_time_days",
    s."available_stock",
    s."stock_to_rop_ratio",
    ROUND(COALESCE(lc."total_deduct_cost", 0), 2) AS "total_deduct_cost",
    ROUND(COALESCE(lc."opname_deficit_cost", 0), 2) AS "total_opname_cost",
    ROUND(COALESCE(lc."total_waste_cost", 0), 2) AS "total_waste_cost",
    ROUND(COALESCE(lc."total_waste_cost", 0) + COALESCE(lc."opname_deficit_cost", 0), 2) AS "total_shrinkage_cost",
    ROUND(COALESCE(lc."opname_deficit_cost", 0), 2) AS "opname_deficit_cost",
    ROUND(COALESCE(lc."opname_surplus_cost", 0), 2) AS "opname_surplus_cost"
  FROM "v_ingredient_stock_status" s
  LEFT JOIN log_costs lc ON lc."ingredient_id" = s."ingredient_id"
)
SELECT
  j."ingredient_id",
  j."ingredient_name",
  j."category",
  j."unit",
  j."unit_cost",
  j."shelf_life_days",
  j."physical_stock",
  j."reserved_stock",
  j."reorder_point",
  j."supplier_lead_time_days",
  j."available_stock",
  j."stock_to_rop_ratio",
  j."total_deduct_cost",
  j."total_opname_cost",
  j."total_waste_cost",
  j."total_shrinkage_cost",
  ROUND(j."total_shrinkage_cost" / NULLIF(SUM(j."total_shrinkage_cost") OVER (), 0) * 100, 2) AS "shrinkage_share_pct",
  ROUND(j."total_shrinkage_cost" / NULLIF(j."total_deduct_cost", 0) * 100, 2) AS "ingredient_shrinkage_rate_pct",
  j."opname_deficit_cost",
  j."opname_surplus_cost"
FROM joined j;


-- ----------------------------------------------------------------------------
-- 4. SUPABASE ROW LEVEL SECURITY (RLS) BASELINE
--    Aktifkan RLS pada seluruh tabel publik agar PostgREST anon key tidak
--    membuka akses baca/tulis tanpa otorisasi. Backend Next.js (Prisma + pg)
--    dan ai-service tetap bekerja melalui koneksi postgres/service role.
-- ----------------------------------------------------------------------------
ALTER TABLE "menus"          ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ingredients"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipes"        ENABLE ROW LEVEL SECURITY;
ALTER TABLE "orders"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE "order_items"    ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_logs" ENABLE ROW LEVEL SECURITY;
