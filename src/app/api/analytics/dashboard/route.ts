import { NextRequest, NextResponse, connection } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  AnalyticsChannelBreakdown,
  AnalyticsDayOfWeekPoint,
  AnalyticsGranularity,
  AnalyticsOrderChannel,
  AnalyticsPeakHourPoint,
  AnalyticsPeriod,
  AnalyticsPreviousComparison,
  AnalyticsShrinkageIngredient,
  AnalyticsTimeSeriesPoint,
  AnalyticsTopSellingMenuItem,
  OwnerDashboardAnalytics,
  ShrinkageAlertLevel,
} from "@/components/dashboard/ownerAnalyticsTypes";

interface PeriodBounds {
  label: string;
  startDate: string;
  endDate: string;
  endExclusiveDate: string;
}

interface PeriodConfig {
  period: AnalyticsPeriod;
  periodLabel: string;
  granularity: AnalyticsGranularity;
  bounds: Omit<PeriodBounds, "label"> | null;
  previous: PeriodBounds | null;
}

const PERIOD_CONFIGS: Record<AnalyticsPeriod, PeriodConfig> = {
  all: {
    period: "all",
    periodLabel: "Semua Data",
    granularity: "month",
    bounds: null,
    previous: null,
  },
  "2025": {
    period: "2025",
    periodLabel: "Tahun 2025",
    granularity: "month",
    bounds: {
      startDate: "2025-01-01",
      endDate: "2025-12-31",
      endExclusiveDate: "2026-01-01",
    },
    previous: null,
  },
  "2025-h2": {
    period: "2025-h2",
    periodLabel: "Jul - Des 2025",
    granularity: "month",
    bounds: {
      startDate: "2025-07-01",
      endDate: "2025-12-31",
      endExclusiveDate: "2026-01-01",
    },
    previous: {
      label: "Jan - Jun 2025",
      startDate: "2025-01-01",
      endDate: "2025-06-30",
      endExclusiveDate: "2025-07-01",
    },
  },
  "2025-h1": {
    period: "2025-h1",
    periodLabel: "Jan - Jun 2025",
    granularity: "month",
    bounds: {
      startDate: "2025-01-01",
      endDate: "2025-06-30",
      endExclusiveDate: "2025-07-01",
    },
    previous: null,
  },
  "2025-12": {
    period: "2025-12",
    periodLabel: "Des 2025",
    granularity: "day",
    bounds: {
      startDate: "2025-12-01",
      endDate: "2025-12-31",
      endExclusiveDate: "2026-01-01",
    },
    previous: {
      label: "Nov 2025",
      startDate: "2025-11-01",
      endDate: "2025-11-30",
      endExclusiveDate: "2025-12-01",
    },
  },
};

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

const DOW_LABELS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;

const CHANNELS_ORDER: readonly AnalyticsOrderChannel[] = [
  "Dine-in",
  "Takeaway",
  "Online Delivery",
] as const;

function parsePeriod(raw: string | null): AnalyticsPeriod {
  if (raw && raw in PERIOD_CONFIGS) {
    return raw as AnalyticsPeriod;
  }
  return "all";
}

function toWibStartDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00+07:00`);
}

function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || previous === 0) return null;
  return round2(((current - previous) / Math.abs(previous)) * 100);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatMonthBucketLabel(
  monthKey: string,
  includeShortYear: boolean
): { label: string; fullLabel: string } {
  const [yearStr, monthStr] = monthKey.split("-");
  const monthIdx = Math.max(0, Math.min(11, Number.parseInt(monthStr ?? "1", 10) - 1));
  const shortMonth = MONTH_SHORT_ID[monthIdx] ?? monthStr ?? "";
  const fullLabel = `${shortMonth} ${yearStr}`;
  const label = includeShortYear
    ? `${shortMonth} ${(yearStr ?? "").slice(-2)}`
    : shortMonth;
  return { label, fullLabel };
}

function formatDayBucketLabel(dayKey: string): { label: string; fullLabel: string } {
  const [yearStr, monthStr, dayStr] = dayKey.split("-");
  const monthIdx = Math.max(0, Math.min(11, Number.parseInt(monthStr ?? "1", 10) - 1));
  const shortMonth = MONTH_SHORT_ID[monthIdx] ?? monthStr ?? "";
  const dayPadded = (dayStr ?? "01").padStart(2, "0");
  return {
    label: `${dayPadded} ${shortMonth}`,
    fullLabel: `${dayPadded} ${shortMonth} ${yearStr}`,
  };
}

function buildExpectedBucketKeys(config: PeriodConfig): string[] | null {
  if (!config.bounds) return null;

  if (config.granularity === "month") {
    const [startYear, startMonth] = config.bounds.startDate
      .split("-")
      .map((s) => Number.parseInt(s, 10));
    const [endYear, endMonth] = config.bounds.endDate
      .split("-")
      .map((s) => Number.parseInt(s, 10));

    const keys: string[] = [];
    let y = startYear;
    let m = startMonth;
    while (y < endYear || (y === endYear && m <= endMonth)) {
      keys.push(`${y}-${pad2(m)}`);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return keys;
  }

  // Daily granularity (e.g. 2025-12-01..2025-12-31)
  const keys: string[] = [];
  const cursor = new Date(`${config.bounds.startDate}T00:00:00Z`);
  const end = new Date(`${config.bounds.endDate}T00:00:00Z`);
  while (cursor <= end) {
    keys.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
}

function computePeakHourRangeLabel(peakHours: AnalyticsPeakHourPoint[]): string {
  const totalOrders = peakHours.reduce((sum, p) => sum + p.ordersCount, 0);
  if (totalOrders === 0) return "-";

  let topHourPoint = peakHours[0];
  for (const pt of peakHours) {
    if (pt.ordersCount > topHourPoint.ordersCount) {
      topHourPoint = pt;
    }
  }

  let bestWindowStart = peakHours[0].hour;
  let bestWindowOrders = -1;
  for (let i = 0; i < peakHours.length - 1; i++) {
    const pairTotal = peakHours[i].ordersCount + peakHours[i + 1].ordersCount;
    if (pairTotal > bestWindowOrders) {
      bestWindowOrders = pairTotal;
      bestWindowStart = peakHours[i].hour;
    }
  }

  const topInBestWindow =
    topHourPoint.hour === bestWindowStart || topHourPoint.hour === bestWindowStart + 1;

  if (topInBestWindow) {
    return `${pad2(bestWindowStart)}:00 - ${pad2(bestWindowStart + 2)}:00 WIB`;
  }

  // Bimodal peak (e.g., morning coffee rush + lunch rush)
  const windows: Array<{ start: number; end: number }> = [
    { start: topHourPoint.hour, end: topHourPoint.hour + 1 },
    { start: bestWindowStart, end: bestWindowStart + 2 },
  ].sort((a, b) => a.start - b.start);

  return `${pad2(windows[0].start)}:00 - ${pad2(windows[0].end)}:00 & ${pad2(windows[1].start)}:00 - ${pad2(windows[1].end)}:00 WIB`;
}

function getShrinkageAlertLevel(ratePct: number): ShrinkageAlertLevel {
  if (ratePct > 3.5) return "high";
  if (ratePct > 2.5) return "medium";
  return "normal";
}

interface OrderAnalyticsPayloadRow {
  status_counts: {
    total_orders: number;
    completed_orders: number;
    cancelled_orders: number;
  } | null;
  summary: {
    gross_revenue: number;
    net_revenue: number;
    discount_total: number;
    hpp_teoritis: number;
    platform_commission: number;
    packaging_extra_cost: number;
    min_date: string | null;
    max_date: string | null;
    active_days: number;
  } | null;
  time_series: Array<{
    key: string;
    net_revenue: number;
    gross_profit: number;
    net_profit: number;
    hpp_teoritis: number;
    orders_count: number;
  }> | null;
  peak_hours: Array<{
    hour: number;
    orders_count: number;
    net_revenue: number;
  }> | null;
  by_dow: Array<{
    dow: number;
    orders_count: number;
    avg_daily_orders: number;
    avg_daily_revenue: number;
  }> | null;
  day_types: {
    weekday_avg_orders: number;
    weekend_avg_orders: number;
    normal_day_avg_orders: number;
    payday_avg_orders: number;
  } | null;
  channels: Array<{
    channel: string;
    orders_count: number;
    gross_revenue: number;
    discount_total: number;
    net_revenue: number;
    hpp_teoritis: number;
    platform_commission: number;
    packaging_extra_cost: number;
  }> | null;
}

interface TopMenuRawRow {
  menu_id: string;
  menu_name: string;
  category: string;
  qty_sold: number;
  gross_revenue: number;
  estimated_hpp: number;
}

interface ShrinkagePayloadRow {
  log_coverage_start: string | null;
  log_coverage_end: string | null;
  ingredients: Array<{
    ingredient_id: string;
    ingredient_name: string;
    deduct_cost: number;
    waste_cost: number;
    opname_deficit_cost: number;
    opname_surplus_value: number;
  }> | null;
}

interface PreviousPeriodRow {
  net_revenue: number;
  net_profit: number;
  completed_orders: number;
}

export async function GET(request: NextRequest) {
  await connection();

  try {
    const periodParam = request.nextUrl.searchParams.get("period");
    const period = parsePeriod(periodParam);
    const config = PERIOD_CONFIGS[period];

    const startTs = config.bounds ? toWibStartDate(config.bounds.startDate) : null;
    const endExclusiveTs = config.bounds
      ? toWibStartDate(config.bounds.endExclusiveDate)
      : null;

    const orderDateFilter =
      startTs && endExclusiveTs
        ? Prisma.sql`AND o.created_at >= ${startTs} AND o.created_at < ${endExclusiveTs}`
        : Prisma.empty;

    const logDateFilter =
      startTs && endExclusiveTs
        ? Prisma.sql`AND il.timestamp >= ${startTs} AND il.timestamp < ${endExclusiveTs}`
        : Prisma.empty;

    const bucketFormat = config.granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM";

    const orderAnalyticsQuery = prisma.$queryRaw<OrderAnalyticsPayloadRow[]>`
      WITH scoped_orders AS (
        SELECT
          o.order_id,
          o.created_at,
          o.status,
          o.order_channel::TEXT AS order_channel,
          o.discount_amount,
          o.total_amount,
          o.total_hpp
        FROM orders o
        WHERE 1 = 1
          ${orderDateFilter}
      ),
      status_counts AS (
        SELECT
          COUNT(*)::INT AS total_orders,
          COUNT(*) FILTER (WHERE status = 'COMPLETED')::INT AS completed_orders,
          COUNT(*) FILTER (WHERE status = 'CANCELLED')::INT AS cancelled_orders
        FROM scoped_orders
      ),
      completed_orders AS (
        SELECT * FROM scoped_orders WHERE status = 'COMPLETED'
      ),
      item_agg AS (
        SELECT
          oi.order_id,
          SUM(oi.subtotal)::NUMERIC AS gross_revenue
        FROM order_items oi
        INNER JOIN completed_orders co ON co.order_id = oi.order_id
        GROUP BY oi.order_id
      ),
      enriched AS (
        SELECT
          co.order_id,
          co.order_channel,
          co.discount_amount::NUMERIC AS discount_amount,
          COALESCE(ia.gross_revenue, co.total_amount + co.discount_amount)::NUMERIC AS gross_revenue,
          co.total_amount::NUMERIC AS net_revenue,
          co.total_hpp::NUMERIC AS hpp_teoritis,
          CASE
            WHEN co.order_channel = 'Online Delivery'
              THEN ROUND(COALESCE(ia.gross_revenue, co.total_amount + co.discount_amount) * 0.20, 2)
            ELSE 0::NUMERIC
          END AS platform_commission,
          CASE co.order_channel
            WHEN 'Takeaway' THEN 1000::NUMERIC
            WHEN 'Online Delivery' THEN 1500::NUMERIC
            ELSE 0::NUMERIC
          END AS packaging_extra_cost,
          (co.created_at AT TIME ZONE 'Asia/Jakarta') AS created_wib
        FROM completed_orders co
        LEFT JOIN item_agg ia ON ia.order_id = co.order_id
      ),
      daily_orders AS (
        SELECT
          created_wib::DATE AS order_date,
          (EXTRACT(ISODOW FROM created_wib)::INT - 1) AS dow,
          (EXTRACT(ISODOW FROM created_wib) >= 5) AS is_weekend,
          (EXTRACT(DAY FROM created_wib) >= 25 OR EXTRACT(DAY FROM created_wib) <= 5) AS is_payday,
          COUNT(*)::INT AS orders_count,
          SUM(net_revenue)::NUMERIC AS net_revenue
        FROM enriched
        GROUP BY 1, 2, 3, 4
      ),
      summary_agg AS (
        SELECT
          COALESCE(SUM(gross_revenue), 0)::FLOAT AS gross_revenue,
          COALESCE(SUM(net_revenue), 0)::FLOAT AS net_revenue,
          COALESCE(SUM(discount_amount), 0)::FLOAT AS discount_total,
          COALESCE(SUM(hpp_teoritis), 0)::FLOAT AS hpp_teoritis,
          COALESCE(SUM(platform_commission), 0)::FLOAT AS platform_commission,
          COALESCE(SUM(packaging_extra_cost), 0)::FLOAT AS packaging_extra_cost,
          MIN(created_wib::DATE)::TEXT AS min_date,
          MAX(created_wib::DATE)::TEXT AS max_date,
          COUNT(DISTINCT created_wib::DATE)::INT AS active_days
        FROM enriched
      ),
      ts_agg AS (
        SELECT
          TO_CHAR(created_wib, ${bucketFormat}) AS key,
          SUM(net_revenue)::FLOAT AS net_revenue,
          SUM(net_revenue - hpp_teoritis)::FLOAT AS gross_profit,
          SUM(net_revenue - hpp_teoritis - platform_commission - packaging_extra_cost)::FLOAT AS net_profit,
          SUM(hpp_teoritis)::FLOAT AS hpp_teoritis,
          COUNT(*)::INT AS orders_count
        FROM enriched
        GROUP BY 1
        ORDER BY 1 ASC
      ),
      hour_agg AS (
        SELECT
          EXTRACT(HOUR FROM created_wib)::INT AS hour,
          COUNT(*)::INT AS orders_count,
          SUM(net_revenue)::FLOAT AS net_revenue
        FROM enriched
        GROUP BY 1
        ORDER BY 1 ASC
      ),
      dow_agg AS (
        SELECT
          dow,
          SUM(orders_count)::INT AS orders_count,
          AVG(orders_count)::FLOAT AS avg_daily_orders,
          AVG(net_revenue)::FLOAT AS avg_daily_revenue
        FROM daily_orders
        GROUP BY dow
        ORDER BY dow ASC
      ),
      day_type_agg AS (
        SELECT
          COALESCE(AVG(orders_count) FILTER (WHERE NOT is_weekend), 0)::FLOAT AS weekday_avg_orders,
          COALESCE(AVG(orders_count) FILTER (WHERE is_weekend), 0)::FLOAT AS weekend_avg_orders,
          COALESCE(AVG(orders_count) FILTER (WHERE NOT is_payday), 0)::FLOAT AS normal_day_avg_orders,
          COALESCE(AVG(orders_count) FILTER (WHERE is_payday), 0)::FLOAT AS payday_avg_orders
        FROM daily_orders
      ),
      channel_agg AS (
        SELECT
          order_channel AS channel,
          COUNT(*)::INT AS orders_count,
          SUM(gross_revenue)::FLOAT AS gross_revenue,
          SUM(discount_amount)::FLOAT AS discount_total,
          SUM(net_revenue)::FLOAT AS net_revenue,
          SUM(hpp_teoritis)::FLOAT AS hpp_teoritis,
          SUM(platform_commission)::FLOAT AS platform_commission,
          SUM(packaging_extra_cost)::FLOAT AS packaging_extra_cost
        FROM enriched
        GROUP BY order_channel
      )
      SELECT
        (SELECT row_to_json(status_counts) FROM status_counts) AS status_counts,
        (SELECT row_to_json(summary_agg) FROM summary_agg) AS summary,
        (SELECT COALESCE(json_agg(ts_agg ORDER BY key ASC), '[]'::json) FROM ts_agg) AS time_series,
        (SELECT COALESCE(json_agg(hour_agg ORDER BY hour ASC), '[]'::json) FROM hour_agg) AS peak_hours,
        (SELECT COALESCE(json_agg(dow_agg ORDER BY dow ASC), '[]'::json) FROM dow_agg) AS by_dow,
        (SELECT row_to_json(day_type_agg) FROM day_type_agg) AS day_types,
        (SELECT COALESCE(json_agg(channel_agg), '[]'::json) FROM channel_agg) AS channels
    `;

    const topMenusQuery = prisma.$queryRaw<TopMenuRawRow[]>`
      SELECT
        oi.menu_id,
        COALESCE(m.menu_name, MAX(oi.menu_name)) AS menu_name,
        COALESCE(m.category, 'Lainnya') AS category,
        SUM(oi.qty)::INT AS qty_sold,
        SUM(oi.subtotal)::FLOAT AS gross_revenue,
        SUM(oi.qty * oi.hpp_per_unit)::FLOAT AS estimated_hpp
      FROM order_items oi
      INNER JOIN orders o ON o.order_id = oi.order_id
      LEFT JOIN menus m ON m.menu_id = oi.menu_id
      WHERE o.status = 'COMPLETED'
        ${orderDateFilter}
      GROUP BY oi.menu_id, m.menu_name, m.category
      ORDER BY qty_sold DESC, gross_revenue DESC
    `;

    const shrinkageQuery = prisma.$queryRaw<ShrinkagePayloadRow[]>`
      WITH scoped_logs AS (
        SELECT
          il.ingredient_id,
          il.mutation_type,
          il.qty_change,
          il.unit_cost_recorded,
          (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE AS log_date
        FROM inventory_logs il
        WHERE il.mutation_type IN ('DEDUCT', 'WASTE', 'OPNAME_DIFF')
          ${logDateFilter}
      ),
      coverage AS (
        SELECT
          MIN(log_date)::TEXT AS log_coverage_start,
          MAX(log_date)::TEXT AS log_coverage_end
        FROM scoped_logs
      ),
      by_ing AS (
        SELECT
          sl.ingredient_id,
          i.ingredient_name,
          SUM(CASE WHEN sl.mutation_type = 'DEDUCT' THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS deduct_cost,
          SUM(CASE WHEN sl.mutation_type = 'WASTE' THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS waste_cost,
          SUM(CASE WHEN sl.mutation_type = 'OPNAME_DIFF' AND sl.qty_change < 0 THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS opname_deficit_cost,
          SUM(CASE WHEN sl.mutation_type = 'OPNAME_DIFF' AND sl.qty_change > 0 THEN sl.qty_change * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS opname_surplus_value
        FROM scoped_logs sl
        INNER JOIN ingredients i ON i.ingredient_id = sl.ingredient_id
        GROUP BY sl.ingredient_id, i.ingredient_name
      )
      SELECT
        (SELECT log_coverage_start FROM coverage) AS log_coverage_start,
        (SELECT log_coverage_end FROM coverage) AS log_coverage_end,
        (SELECT COALESCE(json_agg(by_ing), '[]'::json) FROM by_ing) AS ingredients
    `;

    const previousPeriodQuery = config.previous
      ? (() => {
          const prevStartTs = toWibStartDate(config.previous.startDate);
          const prevEndExclusiveTs = toWibStartDate(config.previous.endExclusiveDate);
          return prisma.$queryRaw<PreviousPeriodRow[]>`
            WITH prev_orders AS (
              SELECT
                o.order_id,
                o.order_channel::TEXT AS order_channel,
                o.discount_amount,
                o.total_amount,
                o.total_hpp
              FROM orders o
              WHERE o.status = 'COMPLETED'
                AND o.created_at >= ${prevStartTs}
                AND o.created_at < ${prevEndExclusiveTs}
            ),
            prev_items AS (
              SELECT
                oi.order_id,
                SUM(oi.subtotal)::NUMERIC AS gross_revenue
              FROM order_items oi
              INNER JOIN prev_orders po ON po.order_id = oi.order_id
              GROUP BY oi.order_id
            )
            SELECT
              COALESCE(SUM(po.total_amount), 0)::FLOAT AS net_revenue,
              COALESCE(
                SUM(
                  po.total_amount
                  - po.total_hpp
                  - CASE
                      WHEN po.order_channel = 'Online Delivery'
                        THEN ROUND(COALESCE(pi.gross_revenue, po.total_amount + po.discount_amount) * 0.20, 2)
                      ELSE 0
                    END
                  - CASE po.order_channel
                      WHEN 'Takeaway' THEN 1000
                      WHEN 'Online Delivery' THEN 1500
                      ELSE 0
                    END
                ),
                0
              )::FLOAT AS net_profit,
              COUNT(*)::INT AS completed_orders
            FROM prev_orders po
            LEFT JOIN prev_items pi ON pi.order_id = po.order_id
          `;
        })()
      : Promise.resolve<PreviousPeriodRow[]>([]);

    const [orderRows, topMenuRows, shrinkageRows, prevRows] = await Promise.all([
      orderAnalyticsQuery,
      topMenusQuery,
      shrinkageQuery,
      previousPeriodQuery,
    ]);

    const orderPayload = orderRows[0];
    const statusCounts = orderPayload?.status_counts ?? {
      total_orders: 0,
      completed_orders: 0,
      cancelled_orders: 0,
    };
    const rawSummary = orderPayload?.summary ?? {
      gross_revenue: 0,
      net_revenue: 0,
      discount_total: 0,
      hpp_teoritis: 0,
      platform_commission: 0,
      packaging_extra_cost: 0,
      min_date: null,
      max_date: null,
      active_days: 0,
    };

    const grossRevenue = round2(toNum(rawSummary.gross_revenue));
    const netRevenue = round2(toNum(rawSummary.net_revenue));
    const discountTotal = round2(toNum(rawSummary.discount_total));
    const hppTeoritis = round2(toNum(rawSummary.hpp_teoritis));
    const platformCommission = round2(toNum(rawSummary.platform_commission));
    const packagingExtraCost = round2(toNum(rawSummary.packaging_extra_cost));
    const grossProfit = round2(netRevenue - hppTeoritis);
    const netProfit = round2(
      netRevenue - hppTeoritis - platformCommission - packagingExtraCost
    );
    const completedOrders = toNum(statusCounts.completed_orders);
    const totalOrders = toNum(statusCounts.total_orders);
    const cancelledOrders = toNum(statusCounts.cancelled_orders);
    const activeDays = Math.max(toNum(rawSummary.active_days), 1);

    const summary = {
      grossRevenue,
      netRevenue,
      discountTotal,
      hppTeoritis,
      grossProfit,
      grossMarginPct: netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0,
      platformCommission,
      packagingExtraCost,
      netProfit,
      netMarginPct: netRevenue > 0 ? round2((netProfit / netRevenue) * 100) : 0,
      completedOrders,
      totalOrders,
      cancelledOrders,
      avgOrderValue: completedOrders > 0 ? round2(netRevenue / completedOrders) : 0,
    };

    // Previous period comparison
    let previousComparison: AnalyticsPreviousComparison | null = null;
    if (config.previous) {
      const prev = prevRows[0];
      const prevNetRevenue = toNum(prev?.net_revenue);
      const prevNetProfit = toNum(prev?.net_profit);
      const prevOrders = toNum(prev?.completed_orders);
      previousComparison = {
        label: config.previous.label,
        netRevenueDeltaPct: computeDeltaPct(netRevenue, prevNetRevenue),
        netProfitDeltaPct: computeDeltaPct(netProfit, prevNetProfit),
        ordersDeltaPct: computeDeltaPct(completedOrders, prevOrders),
      };
    }

    // Time series with zero-filling for bounded ranges
    const rawTsList = orderPayload?.time_series ?? [];
    const tsMap = new Map(rawTsList.map((row) => [row.key, row]));
    const expectedKeys = buildExpectedBucketKeys(config);
    const orderedKeys = expectedKeys ?? rawTsList.map((row) => row.key);

    const distinctYears = new Set(orderedKeys.map((k) => k.slice(0, 4)));
    const includeShortYear =
      config.granularity === "month" && distinctYears.size > 1;

    const timeSeries: AnalyticsTimeSeriesPoint[] = orderedKeys.map((key) => {
      const row = tsMap.get(key);
      const labels =
        config.granularity === "day"
          ? formatDayBucketLabel(key)
          : formatMonthBucketLabel(key, includeShortYear);

      return {
        key,
        label: labels.label,
        fullLabel: labels.fullLabel,
        netRevenue: round2(toNum(row?.net_revenue)),
        grossProfit: round2(toNum(row?.gross_profit)),
        netProfit: round2(toNum(row?.net_profit)),
        hppTeoritis: round2(toNum(row?.hpp_teoritis)),
        ordersCount: toNum(row?.orders_count),
      };
    });

    // Peak hours 08..21 WIB (always present, 0-filled)
    const rawHoursMap = new Map(
      (orderPayload?.peak_hours ?? []).map((h) => [toNum(h.hour), h])
    );
    const peakHours: AnalyticsPeakHourPoint[] = [];
    for (let hour = 8; hour <= 21; hour++) {
      const row = rawHoursMap.get(hour);
      const ordersCount = toNum(row?.orders_count);
      peakHours.push({
        hour,
        label: `${pad2(hour)}:00`,
        ordersCount,
        netRevenue: round2(toNum(row?.net_revenue)),
        avgOrdersPerActiveDay:
          completedOrders > 0 ? round2(ordersCount / activeDays) : 0,
      });
    }

    // Day-of-week & weekday/weekend/payday patterns
    const rawDowMap = new Map(
      (orderPayload?.by_dow ?? []).map((d) => [toNum(d.dow), d])
    );
    const byDayOfWeek: AnalyticsDayOfWeekPoint[] = DOW_LABELS_ID.map(
      (label, dow) => {
        const row = rawDowMap.get(dow);
        return {
          dow,
          label,
          isWeekend: dow >= 4,
          ordersCount: toNum(row?.orders_count),
          avgDailyOrders: round2(toNum(row?.avg_daily_orders)),
          avgDailyRevenue: round2(toNum(row?.avg_daily_revenue)),
        };
      }
    );

    const rawDayTypes = orderPayload?.day_types;
    const weekdayAvgOrders = round2(toNum(rawDayTypes?.weekday_avg_orders));
    const weekendAvgOrders = round2(toNum(rawDayTypes?.weekend_avg_orders));
    const normalDayAvgOrders = round2(toNum(rawDayTypes?.normal_day_avg_orders));
    const paydayAvgOrders = round2(toNum(rawDayTypes?.payday_avg_orders));

    const weekendLiftPct =
      weekdayAvgOrders > 0
        ? round2(((weekendAvgOrders - weekdayAvgOrders) / weekdayAvgOrders) * 100)
        : 0;
    const paydayLiftPct =
      normalDayAvgOrders > 0
        ? round2(
            ((paydayAvgOrders - normalDayAvgOrders) / normalDayAvgOrders) * 100
          )
        : 0;

    const dayPatterns = {
      byDayOfWeek,
      weekdayAvgOrders,
      weekendAvgOrders,
      weekendLiftPct,
      normalDayAvgOrders,
      paydayAvgOrders,
      paydayLiftPct,
      peakHourRangeLabel: computePeakHourRangeLabel(peakHours),
    };

    // Channels breakdown (fixed 3-channel order, 0-filled)
    const rawChannelMap = new Map(
      (orderPayload?.channels ?? []).map((c) => [c.channel, c])
    );
    const channels: AnalyticsChannelBreakdown[] = CHANNELS_ORDER.map((ch) => {
      const row = rawChannelMap.get(ch);
      const chOrders = toNum(row?.orders_count);
      const chGross = round2(toNum(row?.gross_revenue));
      const chDiscount = round2(toNum(row?.discount_total));
      const chNetRev = round2(toNum(row?.net_revenue));
      const chHpp = round2(toNum(row?.hpp_teoritis));
      const chComm = round2(toNum(row?.platform_commission));
      const chPack = round2(toNum(row?.packaging_extra_cost));
      const chNetProfit = round2(chNetRev - chHpp - chComm - chPack);

      return {
        channel: ch,
        label: ch,
        ordersCount: chOrders,
        grossRevenue: chGross,
        discountTotal: chDiscount,
        netRevenue: chNetRev,
        hppTeoritis: chHpp,
        platformCommission: chComm,
        packagingExtraCost: chPack,
        netProfit: chNetProfit,
        netMarginPct: chNetRev > 0 ? round2((chNetProfit / chNetRev) * 100) : 0,
        revenueSharePct:
          netRevenue > 0 ? round2((chNetRev / netRevenue) * 100) : 0,
      };
    });

    // Top-selling menus (top 5 by qtySold desc)
    const totalMenusSold = topMenuRows.filter((r) => toNum(r.qty_sold) > 0).length;
    const totalUnitsSold = topMenuRows.reduce(
      (sum, r) => sum + toNum(r.qty_sold),
      0
    );
    const totalMenuGrossRevenue = topMenuRows.reduce(
      (sum, r) => sum + toNum(r.gross_revenue),
      0
    );

    const topMenuItems: AnalyticsTopSellingMenuItem[] = topMenuRows
      .slice(0, 5)
      .map((row) => {
        const qtySold = toNum(row.qty_sold);
        const itemGross = round2(toNum(row.gross_revenue));
        const estimatedHpp = round2(toNum(row.estimated_hpp));
        const grossMarginPct =
          itemGross > 0
            ? round2(((itemGross - estimatedHpp) / itemGross) * 100)
            : 0;
        const revenueSharePct =
          totalMenuGrossRevenue > 0
            ? round2((itemGross / totalMenuGrossRevenue) * 100)
            : 0;

        return {
          menuId: row.menu_id,
          menuName: row.menu_name,
          category: row.category,
          qtySold,
          grossRevenue: itemGross,
          estimatedHpp,
          grossMarginPct,
          revenueSharePct,
        };
      });

    const topSellingMenus = {
      totalMenusSold,
      totalUnitsSold,
      items: topMenuItems,
    };

    // Shrinkage summary
    const shrinkagePayload = shrinkageRows[0];
    const shrinkageIngList = shrinkagePayload?.ingredients ?? [];

    let totalDeductCost = 0;
    let totalWasteCost = 0;
    let totalOpnameDeficitCost = 0;
    let totalOpnameSurplusValue = 0;

    const ingTotals = shrinkageIngList.map((row) => {
      const deductCost = round2(toNum(row.deduct_cost));
      const wasteCost = round2(toNum(row.waste_cost));
      const opnameDeficitCost = round2(toNum(row.opname_deficit_cost));
      const opnameSurplusValue = round2(toNum(row.opname_surplus_value));
      const totalShrinkageCost = round2(wasteCost + opnameDeficitCost);

      totalDeductCost += deductCost;
      totalWasteCost += wasteCost;
      totalOpnameDeficitCost += opnameDeficitCost;
      totalOpnameSurplusValue += opnameSurplusValue;

      return {
        ingredientId: row.ingredient_id,
        ingredientName: row.ingredient_name,
        deductCost,
        wasteCost,
        opnameDeficitCost,
        totalShrinkageCost,
      };
    });

    totalDeductCost = round2(totalDeductCost);
    totalWasteCost = round2(totalWasteCost);
    totalOpnameDeficitCost = round2(totalOpnameDeficitCost);
    totalOpnameSurplusValue = round2(totalOpnameSurplusValue);
    const totalShrinkageCost = round2(totalWasteCost + totalOpnameDeficitCost);
    const shrinkageRatePct =
      totalDeductCost > 0
        ? round2((totalShrinkageCost / totalDeductCost) * 100)
        : 0;

    const topIngredients: AnalyticsShrinkageIngredient[] = ingTotals
      .filter((ing) => ing.totalShrinkageCost > 0)
      .sort((a, b) => b.totalShrinkageCost - a.totalShrinkageCost)
      .slice(0, 5)
      .map((ing) => ({
        ingredientId: ing.ingredientId,
        ingredientName: ing.ingredientName,
        wasteCost: ing.wasteCost,
        opnameDeficitCost: ing.opnameDeficitCost,
        totalShrinkageCost: ing.totalShrinkageCost,
        sharePct:
          totalShrinkageCost > 0
            ? round2((ing.totalShrinkageCost / totalShrinkageCost) * 100)
            : 0,
        shrinkageRatePct:
          ing.deductCost > 0
            ? round2((ing.totalShrinkageCost / ing.deductCost) * 100)
            : 0,
      }));

    const shrinkage = {
      totalDeductCost,
      totalWasteCost,
      totalOpnameDeficitCost,
      totalOpnameSurplusValue,
      totalShrinkageCost,
      shrinkageRatePct,
      alertLevel: getShrinkageAlertLevel(shrinkageRatePct),
      logCoverageStart: shrinkagePayload?.log_coverage_start ?? null,
      logCoverageEnd: shrinkagePayload?.log_coverage_end ?? null,
      topIngredients,
    };

    const dateRange = config.bounds
      ? { start: config.bounds.startDate, end: config.bounds.endDate }
      : {
          start: rawSummary.min_date ?? null,
          end: rawSummary.max_date ?? null,
        };

    const response: OwnerDashboardAnalytics = {
      period,
      periodLabel: config.periodLabel,
      dateRange,
      granularity: config.granularity,
      summary,
      previousComparison,
      timeSeries,
      peakHours,
      dayPatterns,
      channels,
      topSellingMenus,
      shrinkage,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error("GET /api/analytics/dashboard error:", error);
    return NextResponse.json(
      { error: "Gagal memuat analitik dashboard dari PostgreSQL." },
      { status: 500 }
    );
  }
}
