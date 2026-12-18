-- Align v_ingredient_shrinkage_summary with live analytics: exclude DEDUCT logs linked to CANCELLED orders.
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
