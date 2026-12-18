import { prisma } from "@/lib/prisma";
import { BASELINE_DAILY_USAGE_BY_INGREDIENT } from "@/lib/pos-baseline";

export interface DailyUsageStats {
  ingredientId: string;
  avgDailyUsage: number;
  stdDevDailyUsage: number;
  windowDays: number;
  totalUsageInWindow: number;
}

const DEFAULT_WINDOW_DAYS = 28;

/**
 * Computes daily usage mean and sample/population standard deviation over a
 * 28-calendar-day window using ONLY `DEDUCT` and `WASTE` mutations (negative qty_change),
 * excluding `OPNAME_DIFF` so opname surplus never biases usage downward.
 *
 * The 28-day window is anchored to the latest DEDUCT/WASTE log date in PostgreSQL
 * so it remains accurate both for seeded historical data (2025) and live orders.
 */
export async function getIngredientDailyUsageStats(
  windowDays = DEFAULT_WINDOW_DAYS
): Promise<Map<string, DailyUsageStats>> {
  const safeWindowDays = Math.max(1, Math.floor(windowDays));

  const rows = await prisma.$queryRaw<
    Array<{
      ingredient_id: string;
      avg_daily: unknown;
      stddev_daily: unknown;
      total_usage: unknown;
      window_days: number;
      active_days: number;
    }>
  >`
    WITH anchor AS (
      SELECT MAX((il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE) AS max_date
      FROM inventory_logs il
      LEFT JOIN orders o ON o.order_id = il.reference_order_id
      WHERE il.mutation_type IN ('DEDUCT', 'WASTE')
        AND (il.mutation_type <> 'DEDUCT' OR o.order_id IS NULL OR o.status <> 'CANCELLED')
    ),
    bounds AS (
      SELECT
        (max_date - (${safeWindowDays - 1}::INT))::DATE AS start_date,
        max_date AS end_date
      FROM anchor
      WHERE max_date IS NOT NULL
    ),
    calendar_days AS (
      SELECT generate_series(b.start_date, b.end_date, INTERVAL '1 day')::DATE AS log_date
      FROM bounds b
    ),
    daily_raw AS (
      SELECT
        il.ingredient_id,
        (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE AS log_date,
        SUM(GREATEST(-il.qty_change, 0))::NUMERIC AS daily_qty
      FROM inventory_logs il
      LEFT JOIN orders o ON o.order_id = il.reference_order_id
      CROSS JOIN bounds b
      WHERE il.mutation_type IN ('DEDUCT', 'WASTE')
        AND (il.mutation_type <> 'DEDUCT' OR o.order_id IS NULL OR o.status <> 'CANCELLED')
        AND (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE >= b.start_date
        AND (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE <= b.end_date
      GROUP BY il.ingredient_id, (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE
    ),
    outlet_activity AS (
      SELECT COUNT(DISTINCT log_date)::INT AS active_days
      FROM daily_raw
    ),
    grid AS (
      SELECT
        i.ingredient_id,
        c.log_date,
        COALESCE(dr.daily_qty, 0)::FLOAT AS daily_qty
      FROM ingredients i
      CROSS JOIN calendar_days c
      LEFT JOIN daily_raw dr
        ON dr.ingredient_id = i.ingredient_id
       AND dr.log_date = c.log_date
    )
    SELECT
      g.ingredient_id,
      COALESCE(AVG(g.daily_qty), 0)::FLOAT AS avg_daily,
      COALESCE(STDDEV_POP(g.daily_qty), 0)::FLOAT AS stddev_daily,
      COALESCE(SUM(g.daily_qty), 0)::FLOAT AS total_usage,
      COUNT(*)::INT AS window_days,
      COALESCE(MAX(oa.active_days), 0)::INT AS active_days
    FROM grid g
    CROSS JOIN outlet_activity oa
    GROUP BY g.ingredient_id
  `;

  const result = new Map<string, DailyUsageStats>();
  for (const row of rows) {
    const rawAvg = Number(row.avg_daily);
    const std = Number(row.stddev_daily);
    const total = Number(row.total_usage);
    const activeDays = Number(row.active_days ?? 0);
    // Avoid ~96% collapse when a single live order follows a >28-day gap after seeded data:
    // if fewer than 3 distinct active days exist in the 28-day window, blend/fallback to baseline.
    let avg = Number.isFinite(rawAvg) && rawAvg >= 0 ? rawAvg : 0;
    if (activeDays > 0 && activeDays < 3) {
      const baseline = BASELINE_DAILY_USAGE_BY_INGREDIENT[row.ingredient_id];
      if (baseline !== undefined && baseline > 0) {
        avg = total > 0 ? Math.max(total / activeDays, baseline) : baseline;
      } else if (total > 0) {
        avg = total / activeDays;
      }
    }
    result.set(row.ingredient_id, {
      ingredientId: row.ingredient_id,
      avgDailyUsage: Number(avg.toFixed(3)),
      stdDevDailyUsage: Number.isFinite(std) && std >= 0 ? Number(std.toFixed(3)) : 0,
      windowDays: row.window_days || safeWindowDays,
      totalUsageInWindow: Number.isFinite(total) ? Number(total.toFixed(3)) : 0,
    });
  }

  return result;
}

export async function getDailyUsageMap(): Promise<Record<string, number>> {
  const stats = await getIngredientDailyUsageStats();
  const map: Record<string, number> = { ...BASELINE_DAILY_USAGE_BY_INGREDIENT };
  for (const [ingredientId, stat] of stats.entries()) {
    if (stat.totalUsageInWindow > 0) {
      map[ingredientId] = Number(stat.avgDailyUsage.toFixed(1));
    }
  }
  return map;
}
