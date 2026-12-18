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
const MIN_DENSE_ACTIVE_DAYS = 7;

/**
 * Computes daily usage mean and population standard deviation over a
 * 28-calendar-day window using ONLY `DEDUCT` and `WASTE` mutations (negative qty_change),
 * excluding `OPNAME_DIFF` so opname surplus never biases usage downward.
 *
 * Anchored to the latest DEDUCT/WASTE log date in PostgreSQL. If the latest calendar window
 * has sparse activity (< 7 active days, e.g. a few live test orders after a >28-day gap from
 * seeded historical data), falls back to the latest `windowDays` distinct active operational
 * dates so daily demand does not collapse toward zero.
 */
export async function getIngredientDailyUsageStats(
  windowDays = DEFAULT_WINDOW_DAYS
): Promise<Map<string, DailyUsageStats>> {
  const safeWindowDays = Math.max(1, Math.floor(windowDays));
  const minDenseDays = Math.min(MIN_DENSE_ACTIVE_DAYS, safeWindowDays);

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
    WITH valid_logs AS (
      SELECT
        il.ingredient_id,
        (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE AS log_date,
        GREATEST(-il.qty_change, 0)::NUMERIC AS used_qty
      FROM inventory_logs il
      LEFT JOIN orders o ON o.order_id = il.reference_order_id
      WHERE il.mutation_type IN ('DEDUCT', 'WASTE')
        AND il.qty_change < 0
        AND (il.mutation_type <> 'DEDUCT' OR o.order_id IS NULL OR o.status <> 'CANCELLED')
    ),
    daily_all AS (
      SELECT
        ingredient_id,
        log_date,
        SUM(used_qty)::NUMERIC AS daily_qty
      FROM valid_logs
      GROUP BY ingredient_id, log_date
    ),
    anchor AS (
      SELECT MAX(log_date) AS max_date
      FROM daily_all
    ),
    recent_bounds AS (
      SELECT
        (max_date - (${safeWindowDays - 1}::INT))::DATE AS start_date,
        max_date AS end_date
      FROM anchor
      WHERE max_date IS NOT NULL
    ),
    recent_activity AS (
      SELECT COUNT(DISTINCT da.log_date)::INT AS recent_active_days
      FROM daily_all da
      CROSS JOIN recent_bounds rb
      WHERE da.log_date >= rb.start_date
        AND da.log_date <= rb.end_date
    ),
    calendar_days AS (
      SELECT generate_series(rb.start_date, rb.end_date, INTERVAL '1 day')::DATE AS log_date
      FROM recent_bounds rb
    ),
    recent_active_dates AS (
      SELECT DISTINCT log_date
      FROM daily_all
      ORDER BY log_date DESC
      LIMIT ${safeWindowDays}
    ),
    selected_days AS (
      SELECT c.log_date
      FROM calendar_days c
      CROSS JOIN recent_activity ra
      WHERE ra.recent_active_days >= ${minDenseDays}
      UNION ALL
      SELECT rad.log_date
      FROM recent_active_dates rad
      CROSS JOIN recent_activity ra
      WHERE ra.recent_active_days < ${minDenseDays}
    ),
    outlet_activity AS (
      SELECT COUNT(*)::INT AS selected_day_count
      FROM selected_days
    ),
    grid AS (
      SELECT
        i.ingredient_id,
        sd.log_date,
        COALESCE(da.daily_qty, 0)::FLOAT AS daily_qty
      FROM ingredients i
      CROSS JOIN selected_days sd
      LEFT JOIN daily_all da
        ON da.ingredient_id = i.ingredient_id
       AND da.log_date = sd.log_date
    )
    SELECT
      g.ingredient_id,
      COALESCE(AVG(g.daily_qty), 0)::FLOAT AS avg_daily,
      COALESCE(STDDEV_POP(g.daily_qty), 0)::FLOAT AS stddev_daily,
      COALESCE(SUM(g.daily_qty), 0)::FLOAT AS total_usage,
      COUNT(*)::INT AS window_days,
      COALESCE(MAX(oa.selected_day_count), 0)::INT AS active_days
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
    // For brand-new databases with fewer than 3 total operational days, blend with baseline
    // so untouched baseline ingredients do not show zero demand.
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
    if (stat.avgDailyUsage > 0) {
      map[ingredientId] =
        stat.avgDailyUsage >= 1
          ? Number(stat.avgDailyUsage.toFixed(1))
          : Number(stat.avgDailyUsage.toFixed(3));
    }
  }
  return map;
}
