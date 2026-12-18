import { NextRequest, NextResponse, connection } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { dashboardQuerySchema, parseQuery } from "@/lib/validation";
import {
  INDONESIAN_MONTHS_SHORT,
  type AnalyticsChannelBreakdown,
  type AnalyticsDayPatterns,
  type AnalyticsGranularity,
  type AnalyticsOrderChannel,
  type AnalyticsPeakHourPoint,
  type AnalyticsPeriod,
  type AnalyticsPeriodOption,
  type AnalyticsPreviousComparison,
  type AnalyticsShrinkageSummary,
  type AnalyticsSummary,
  type AnalyticsTimeSeriesPoint,
  type AnalyticsTopSellingMenus,
  type OwnerDashboardAnalytics,
  type ShrinkageAlertLevel,
} from "@/components/dashboard/dashboardMetrics";

interface DateWindow {
  startDate: string;
  endDate: string;
  endExclusiveDate: string;
}

interface PeriodConfig {
  period: AnalyticsPeriod;
  periodLabel: string;
  granularity: AnalyticsGranularity;
  bounds: DateWindow | null;
  previous: (DateWindow & { label: string }) | null;
}

const win = (startDate: string, endDate: string, endExclusiveDate: string): DateWindow => ({
  startDate,
  endDate,
  endExclusiveDate,
});

const getTodayWibDateStr = (): string =>
  new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

const addDaysToDateStr = (dateStr: string, deltaDays: number): string => {
  const [y, m, d] = dateStr.split("-").map((s) => Number.parseInt(s, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
};

const daysInMonth = (year: number, month1to12: number): number =>
  new Date(Date.UTC(year, month1to12, 0)).getUTCDate();

const pad4 = (year: number): string => String(year).padStart(4, "0");

const buildMonthWindow = (year: number, month1to12: number): DateWindow => {
  const yyyy = pad4(year);
  const mm = String(month1to12).padStart(2, "0");
  const lastDay = String(daysInMonth(year, month1to12)).padStart(2, "0");
  const nextYear = month1to12 === 12 ? year + 1 : year;
  const nextMonth = month1to12 === 12 ? 1 : month1to12 + 1;
  return win(
    `${yyyy}-${mm}-01`,
    `${yyyy}-${mm}-${lastDay}`,
    `${pad4(nextYear)}-${String(nextMonth).padStart(2, "0")}-01`
  );
};

const buildYearWindow = (year: number): DateWindow =>
  win(`${pad4(year)}-01-01`, `${pad4(year)}-12-31`, `${pad4(year + 1)}-01-01`);

const resolveCustomRangeConfig = (fromDate: string, toDate: string): PeriodConfig => {
  const startMs = Date.parse(`${fromDate}T00:00:00Z`);
  const endMs = Date.parse(`${toDate}T00:00:00Z`);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
  const granularity: AnalyticsGranularity = spanDays <= 90 ? "day" : "month";
  const prevEnd = addDaysToDateStr(fromDate, -1);
  const prevStart = addDaysToDateStr(fromDate, -spanDays);

  return {
    period: `custom-${fromDate}_${toDate}` as AnalyticsPeriod,
    periodLabel: `${fromDate} s/d ${toDate}`,
    granularity,
    bounds: win(fromDate, toDate, addDaysToDateStr(toDate, 1)),
    previous: {
      label: `${prevStart} s/d ${prevEnd}`,
      ...win(prevStart, prevEnd, fromDate),
    },
  };
};

const resolvePeriodConfig = (
  raw: string | null,
  todayWib: string,
  fromDate?: string,
  toDate?: string
): PeriodConfig => {
  if (fromDate && toDate) {
    return resolveCustomRangeConfig(fromDate, toDate);
  }
  const [currYear, currMonth] = todayWib.split("-").map((s) => Number.parseInt(s, 10));
  const key = (raw ?? "all").trim();

  if (key === "30d") {
    return {
      period: "30d",
      periodLabel: "30 Hari Terakhir",
      granularity: "day",
      bounds: win(addDaysToDateStr(todayWib, -29), todayWib, addDaysToDateStr(todayWib, 1)),
      previous: {
        label: "30 Hari Sebelumnya",
        ...win(addDaysToDateStr(todayWib, -59), addDaysToDateStr(todayWib, -30), addDaysToDateStr(todayWib, -29)),
      },
    };
  }

  if (key === "this_month") {
    const prevYear = currMonth === 1 ? currYear - 1 : currYear;
    const prevMonth = currMonth === 1 ? 12 : currMonth - 1;
    return {
      period: "this_month",
      periodLabel: `${INDONESIAN_MONTHS_SHORT[currMonth - 1]} ${currYear}`,
      granularity: "day",
      bounds: buildMonthWindow(currYear, currMonth),
      previous: {
        label: `${INDONESIAN_MONTHS_SHORT[prevMonth - 1]} ${prevYear}`,
        ...buildMonthWindow(prevYear, prevMonth),
      },
    };
  }

  if (key === "this_year") {
    return {
      period: "this_year",
      periodLabel: `Tahun ${currYear}`,
      granularity: "month",
      bounds: buildYearWindow(currYear),
      previous: {
        label: `Tahun ${currYear - 1}`,
        ...buildYearWindow(currYear - 1),
      },
    };
  }

  const yearMatch = /^year-(\d{4})$/.exec(key);
  if (yearMatch) {
    const year = Number.parseInt(yearMatch[1], 10);
    if (year < 2000 || year > 2100) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Rentang tahun periode harus antara 2000 dan 2100.",
        400
      );
    }
    return {
      period: key,
      periodLabel: `Tahun ${year}`,
      granularity: "month",
      bounds: buildYearWindow(year),
      previous: {
        label: `Tahun ${year - 1}`,
        ...buildYearWindow(year - 1),
      },
    };
  }

  const monthMatch = /^month-(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (monthMatch) {
    const year = Number.parseInt(monthMatch[1], 10);
    if (year < 2000 || year > 2100) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Rentang tahun periode harus antara 2000 dan 2100.",
        400
      );
    }
    const month = Number.parseInt(monthMatch[2], 10);
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    return {
      period: key,
      periodLabel: `${INDONESIAN_MONTHS_SHORT[month - 1]} ${year}`,
      granularity: "day",
      bounds: buildMonthWindow(year, month),
      previous: {
        label: `${INDONESIAN_MONTHS_SHORT[prevMonth - 1]} ${prevYear}`,
        ...buildMonthWindow(prevYear, prevMonth),
      },
    };
  }

  return { period: "all", periodLabel: "Semua Data", granularity: "month", bounds: null, previous: null };
};

const DOW_LABELS_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;
const CHANNELS_ORDER: readonly AnalyticsOrderChannel[] = ["Dine-in", "Takeaway", "Online Delivery"] as const;

const toWibStartDate = (dateStr: string): Date => new Date(`${dateStr}T00:00:00+07:00`);
const toNum = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (v: number): number => {
  if (!Number.isFinite(v)) return 0;
  const rounded = Math.round(v * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};
const rNum = (v: unknown): number => round2(toNum(v));
const pct = (num: number, den: number): number => (den > 0 ? round2((num / den) * 100) : 0);
const pad2 = (n: number): string => String(n).padStart(2, "0");

const computeDeltaPct = (curr: number, prev: number): number | null =>
  !Number.isFinite(prev) || prev === 0 ? null : round2(((curr - prev) / Math.abs(prev)) * 100);

const getShrinkageAlertLevel = (ratePct: number): ShrinkageAlertLevel =>
  ratePct > 3.5 ? "high" : ratePct > 2.5 ? "medium" : "normal";

function formatBucketLabel(
  key: string,
  granularity: AnalyticsGranularity,
  includeShortYear: boolean
): { label: string; fullLabel: string } {
  const [yearStr, monthStr, dayStr] = key.split("-");
  const monthIdx = Math.max(0, Math.min(11, Number.parseInt(monthStr ?? "1", 10) - 1));
  const shortMonth = INDONESIAN_MONTHS_SHORT[monthIdx] ?? monthStr ?? "";
  if (granularity === "day") {
    const dayPadded = (dayStr ?? "01").padStart(2, "0");
    return { label: `${dayPadded} ${shortMonth}`, fullLabel: `${dayPadded} ${shortMonth} ${yearStr}` };
  }
  return {
    label: includeShortYear ? `${shortMonth} ${(yearStr ?? "").slice(-2)}` : shortMonth,
    fullLabel: `${shortMonth} ${yearStr}`,
  };
}

function buildExpectedBucketKeys(config: PeriodConfig): string[] | null {
  if (!config.bounds) return null;
  const keys: string[] = [];
  if (config.granularity === "month") {
    const [sy, sm] = config.bounds.startDate.split("-").map((s) => Number.parseInt(s, 10));
    const [ey, em] = config.bounds.endDate.split("-").map((s) => Number.parseInt(s, 10));
    for (let y = sy, m = sm; y < ey || (y === ey && m <= em); m = m === 12 ? (y++, 1) : m + 1) {
      keys.push(`${y}-${pad2(m)}`);
    }
    return keys;
  }
  const cursor = new Date(`${config.bounds.startDate}T00:00:00Z`);
  const end = new Date(`${config.bounds.endDate}T00:00:00Z`);
  for (; cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    keys.push(cursor.toISOString().slice(0, 10));
  }
  return keys;
}

function computePeakHourRangeLabel(peakHours: AnalyticsPeakHourPoint[]): string {
  if (peakHours.every((p) => p.ordersCount === 0)) return "-";
  let topHourPoint = peakHours[0];
  let bestWindowStart = peakHours[0].hour;
  let bestWindowOrders = -1;

  for (let i = 0; i < peakHours.length; i++) {
    if (peakHours[i].ordersCount > topHourPoint.ordersCount) topHourPoint = peakHours[i];
    if (i < peakHours.length - 1) {
      const pairTotal = peakHours[i].ordersCount + peakHours[i + 1].ordersCount;
      if (pairTotal > bestWindowOrders) {
        bestWindowOrders = pairTotal;
        bestWindowStart = peakHours[i].hour;
      }
    }
  }

  const formatHour = (h: number) => `${pad2(h === 24 ? 24 : h % 24)}:00`;

  if (bestWindowOrders <= topHourPoint.ordersCount) {
    return `${formatHour(topHourPoint.hour)} - ${formatHour(topHourPoint.hour + 1)} WIB`;
  }
  if (topHourPoint.hour === bestWindowStart || topHourPoint.hour === bestWindowStart + 1) {
    return `${formatHour(bestWindowStart)} - ${formatHour(bestWindowStart + 2)} WIB`;
  }
  const windows = [
    { start: topHourPoint.hour, end: topHourPoint.hour + 1 },
    { start: bestWindowStart, end: bestWindowStart + 2 },
  ].sort((a, b) => a.start - b.start);
  if (windows[0].end >= windows[1].start) {
    return `${formatHour(windows[0].start)} - ${formatHour(Math.max(windows[0].end, windows[1].end))} WIB`;
  }
  return `${formatHour(windows[0].start)} - ${formatHour(windows[0].end)} & ${formatHour(windows[1].start)} - ${formatHour(windows[1].end)} WIB`;
}

interface OrderAnalyticsPayloadRow {
  status_counts: { total_orders: number; completed_orders: number; cancelled_orders: number } | null;
  summary: {
    gross_revenue: number; net_revenue: number; discount_total: number; hpp_teoritis: number;
    platform_commission: number; packaging_extra_cost: number;
    min_date: string | null; max_date: string | null; active_days: number;
  } | null;
  time_series: Array<{
    key: string; net_revenue: number; gross_profit: number;
    net_profit: number; hpp_teoritis: number; orders_count: number;
  }> | null;
  peak_hours: Array<{ hour: number; orders_count: number; net_revenue: number }> | null;
  by_dow: Array<{ dow: number; orders_count: number; avg_daily_orders: number; avg_daily_revenue: number }> | null;
  day_types: {
    weekday_avg_orders: number; weekend_avg_orders: number;
    normal_day_avg_orders: number; payday_avg_orders: number;
    weekday_days: number; weekend_days: number;
    normal_days: number; payday_days: number;
  } | null;
  channels: Array<{
    channel: string; orders_count: number; gross_revenue: number; discount_total: number;
    net_revenue: number; hpp_teoritis: number; platform_commission: number; packaging_extra_cost: number;
  }> | null;
}

interface TopMenuRawRow {
  menu_id: string; menu_name: string; category: string;
  qty_sold: number; gross_revenue: number; estimated_hpp: number;
}

interface ShrinkagePayloadRow {
  log_coverage_start: string | null;
  log_coverage_end: string | null;
  ingredients: Array<{
    ingredient_id: string; ingredient_name: string; deduct_cost: number;
    waste_cost: number; opname_deficit_cost: number; opname_surplus_value: number;
  }> | null;
}

interface PreviousPeriodRow {
  net_revenue: number; net_profit: number; completed_orders: number;
}

function queryOrderAnalytics(orderDateFilter: Prisma.Sql, bucketFormat: string) {
  return prisma.$queryRaw<OrderAnalyticsPayloadRow[]>`
    WITH scoped_orders AS (
      SELECT o.order_id, o.created_at, o.status, o.order_channel::TEXT AS order_channel,
             o.discount_amount, o.total_amount, o.total_hpp
      FROM orders o
      WHERE 1 = 1 ${orderDateFilter}
    ),
    status_counts AS (
      SELECT COUNT(*)::INT AS total_orders,
             COUNT(*) FILTER (WHERE status = 'COMPLETED')::INT AS completed_orders,
             COUNT(*) FILTER (WHERE status = 'CANCELLED')::INT AS cancelled_orders
      FROM scoped_orders
    ),
    completed_orders AS (SELECT * FROM scoped_orders WHERE status = 'COMPLETED'),
    item_agg AS (
      SELECT oi.order_id, SUM(oi.subtotal)::NUMERIC AS gross_revenue
      FROM order_items oi
      INNER JOIN completed_orders co ON co.order_id = oi.order_id
      GROUP BY oi.order_id
    ),
    enriched AS (
      SELECT co.order_id, co.order_channel,
             co.discount_amount::NUMERIC AS discount_amount,
             COALESCE(ia.gross_revenue, co.total_amount + co.discount_amount)::NUMERIC AS gross_revenue,
             co.total_amount::NUMERIC AS net_revenue,
             co.total_hpp::NUMERIC AS hpp_teoritis,
             CASE WHEN co.order_channel = 'Online Delivery'
                  THEN ROUND(COALESCE(ia.gross_revenue, co.total_amount + co.discount_amount) * 0.20, 2)
                  ELSE 0::NUMERIC END AS platform_commission,
             CASE co.order_channel
                  WHEN 'Takeaway' THEN 1000::NUMERIC
                  WHEN 'Online Delivery' THEN 1500::NUMERIC
                  ELSE 0::NUMERIC END AS packaging_extra_cost,
             (co.created_at AT TIME ZONE 'Asia/Jakarta') AS created_wib
      FROM completed_orders co
      LEFT JOIN item_agg ia ON ia.order_id = co.order_id
    ),
    daily_orders AS (
      SELECT created_wib::DATE AS order_date,
             (EXTRACT(ISODOW FROM created_wib)::INT - 1) AS dow,
             (EXTRACT(ISODOW FROM created_wib) >= 5) AS is_weekend,
             (EXTRACT(DAY FROM created_wib) >= 25 OR EXTRACT(DAY FROM created_wib) <= 5) AS is_payday,
             COUNT(*)::INT AS orders_count,
             SUM(net_revenue)::NUMERIC AS net_revenue
      FROM enriched
      GROUP BY 1, 2, 3, 4
    ),
    summary_agg AS (
      SELECT COALESCE(SUM(gross_revenue), 0)::FLOAT AS gross_revenue,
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
      SELECT TO_CHAR(created_wib, ${bucketFormat}) AS key,
             SUM(net_revenue)::FLOAT AS net_revenue,
             SUM(net_revenue - hpp_teoritis)::FLOAT AS gross_profit,
             SUM(net_revenue - hpp_teoritis - platform_commission - packaging_extra_cost)::FLOAT AS net_profit,
             SUM(hpp_teoritis)::FLOAT AS hpp_teoritis,
             COUNT(*)::INT AS orders_count
      FROM enriched
      GROUP BY 1 ORDER BY 1 ASC
    ),
    hour_agg AS (
      SELECT EXTRACT(HOUR FROM created_wib)::INT AS hour,
             COUNT(*)::INT AS orders_count,
             SUM(net_revenue)::FLOAT AS net_revenue
      FROM enriched
      GROUP BY 1 ORDER BY 1 ASC
    ),
    dow_agg AS (
      SELECT dow, SUM(orders_count)::INT AS orders_count,
             AVG(orders_count)::FLOAT AS avg_daily_orders,
             AVG(net_revenue)::FLOAT AS avg_daily_revenue
      FROM daily_orders
      GROUP BY dow ORDER BY dow ASC
    ),
    day_type_agg AS (
      SELECT COALESCE(AVG(orders_count) FILTER (WHERE NOT is_weekend), 0)::FLOAT AS weekday_avg_orders,
             COALESCE(AVG(orders_count) FILTER (WHERE is_weekend), 0)::FLOAT AS weekend_avg_orders,
             COALESCE(AVG(orders_count) FILTER (WHERE NOT is_payday), 0)::FLOAT AS normal_day_avg_orders,
             COALESCE(AVG(orders_count) FILTER (WHERE is_payday), 0)::FLOAT AS payday_avg_orders,
             COUNT(*) FILTER (WHERE NOT is_weekend)::INT AS weekday_days,
             COUNT(*) FILTER (WHERE is_weekend)::INT AS weekend_days,
             COUNT(*) FILTER (WHERE NOT is_payday)::INT AS normal_days,
             COUNT(*) FILTER (WHERE is_payday)::INT AS payday_days
      FROM daily_orders
    ),
    channel_agg AS (
      SELECT order_channel AS channel, COUNT(*)::INT AS orders_count,
             SUM(gross_revenue)::FLOAT AS gross_revenue, SUM(discount_amount)::FLOAT AS discount_total,
             SUM(net_revenue)::FLOAT AS net_revenue, SUM(hpp_teoritis)::FLOAT AS hpp_teoritis,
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
}

function queryTopMenus(orderDateFilter: Prisma.Sql) {
  return prisma.$queryRaw<TopMenuRawRow[]>`
    SELECT oi.menu_id,
           COALESCE(m.menu_name, MAX(oi.menu_name)) AS menu_name,
           COALESCE(m.category, 'Lainnya') AS category,
           SUM(oi.qty)::INT AS qty_sold,
           SUM(oi.subtotal)::FLOAT AS gross_revenue,
           SUM(oi.qty * oi.hpp_per_unit)::FLOAT AS estimated_hpp
    FROM order_items oi
    INNER JOIN orders o ON o.order_id = oi.order_id
    LEFT JOIN menus m ON m.menu_id = oi.menu_id
    WHERE o.status = 'COMPLETED' ${orderDateFilter}
    GROUP BY oi.menu_id, m.menu_name, m.category
    ORDER BY qty_sold DESC, gross_revenue DESC
  `;
}

function queryShrinkage(logDateFilter: Prisma.Sql) {
  return prisma.$queryRaw<ShrinkagePayloadRow[]>`
    WITH scoped_logs AS (
      SELECT il.ingredient_id, il.mutation_type, il.qty_change, il.unit_cost_recorded,
             (il.timestamp AT TIME ZONE 'Asia/Jakarta')::DATE AS log_date
      FROM inventory_logs il
      LEFT JOIN orders o ON o.order_id = il.reference_order_id
      WHERE il.mutation_type IN ('DEDUCT', 'WASTE', 'OPNAME_DIFF')
        AND (il.mutation_type <> 'DEDUCT' OR o.order_id IS NULL OR o.status <> 'CANCELLED')
        ${logDateFilter}
    ),
    coverage AS (
      SELECT MIN(log_date)::TEXT AS log_coverage_start, MAX(log_date)::TEXT AS log_coverage_end
      FROM scoped_logs
    ),
    by_ing AS (
      SELECT sl.ingredient_id, i.ingredient_name,
             SUM(CASE WHEN sl.mutation_type = 'DEDUCT' THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS deduct_cost,
             SUM(CASE WHEN sl.mutation_type = 'WASTE' THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS waste_cost,
             SUM(CASE WHEN sl.mutation_type = 'OPNAME_DIFF' AND sl.qty_change < 0 THEN ABS(sl.qty_change) * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS opname_deficit_cost,
             SUM(CASE WHEN sl.mutation_type = 'OPNAME_DIFF' AND sl.qty_change > 0 THEN sl.qty_change * sl.unit_cost_recorded ELSE 0 END)::FLOAT AS opname_surplus_value
      FROM scoped_logs sl
      INNER JOIN ingredients i ON i.ingredient_id = sl.ingredient_id
      GROUP BY sl.ingredient_id, i.ingredient_name
    )
    SELECT (SELECT log_coverage_start FROM coverage) AS log_coverage_start,
           (SELECT log_coverage_end FROM coverage) AS log_coverage_end,
           (SELECT COALESCE(json_agg(by_ing), '[]'::json) FROM by_ing) AS ingredients
  `;
}

function queryPreviousPeriod(previous: DateWindow | null): Promise<PreviousPeriodRow[]> {
  if (!previous) return Promise.resolve([]);
  const prevStartTs = toWibStartDate(previous.startDate);
  const prevEndExclusiveTs = toWibStartDate(previous.endExclusiveDate);
  return prisma.$queryRaw<PreviousPeriodRow[]>`
    WITH prev_orders AS (
      SELECT o.order_id, o.order_channel::TEXT AS order_channel, o.discount_amount, o.total_amount, o.total_hpp
      FROM orders o
      WHERE o.status = 'COMPLETED' AND o.created_at >= ${prevStartTs} AND o.created_at < ${prevEndExclusiveTs}
    ),
    prev_items AS (
      SELECT oi.order_id, SUM(oi.subtotal)::NUMERIC AS gross_revenue
      FROM order_items oi
      INNER JOIN prev_orders po ON po.order_id = oi.order_id
      GROUP BY oi.order_id
    )
    SELECT
      COALESCE(SUM(po.total_amount), 0)::FLOAT AS net_revenue,
      COALESCE(SUM(
        po.total_amount - po.total_hpp
        - CASE WHEN po.order_channel = 'Online Delivery'
               THEN ROUND(COALESCE(pi.gross_revenue, po.total_amount + po.discount_amount) * 0.20, 2)
               ELSE 0 END
        - CASE po.order_channel WHEN 'Takeaway' THEN 1000 WHEN 'Online Delivery' THEN 1500 ELSE 0 END
      ), 0)::FLOAT AS net_profit,
      COUNT(*)::INT AS completed_orders
    FROM prev_orders po
    LEFT JOIN prev_items pi ON pi.order_id = po.order_id
  `;
}

function buildSummary(
  statusCounts: OrderAnalyticsPayloadRow["status_counts"],
  raw: OrderAnalyticsPayloadRow["summary"]
): AnalyticsSummary {
  const netRevenue = rNum(raw?.net_revenue);
  const hppTeoritis = rNum(raw?.hpp_teoritis);
  const platformCommission = rNum(raw?.platform_commission);
  const packagingExtraCost = rNum(raw?.packaging_extra_cost);
  const grossProfit = round2(netRevenue - hppTeoritis);
  const netProfit = round2(netRevenue - hppTeoritis - platformCommission - packagingExtraCost);
  const completedOrders = toNum(statusCounts?.completed_orders);
  return {
    grossRevenue: rNum(raw?.gross_revenue),
    netRevenue,
    discountTotal: rNum(raw?.discount_total),
    hppTeoritis,
    grossProfit,
    grossMarginPct: pct(grossProfit, netRevenue),
    platformCommission,
    packagingExtraCost,
    netProfit,
    netMarginPct: pct(netProfit, netRevenue),
    completedOrders,
    totalOrders: toNum(statusCounts?.total_orders),
    cancelledOrders: toNum(statusCounts?.cancelled_orders),
    avgOrderValue: completedOrders > 0 ? round2(netRevenue / completedOrders) : 0,
  };
}

function buildTimeSeries(
  rawTsList: NonNullable<OrderAnalyticsPayloadRow["time_series"]>,
  config: PeriodConfig
): AnalyticsTimeSeriesPoint[] {
  const tsMap = new Map(rawTsList.map((row) => [row.key, row]));
  const orderedKeys = buildExpectedBucketKeys(config) ?? rawTsList.map((row) => row.key);
  const includeShortYear = config.granularity === "month" && new Set(orderedKeys.map((k) => k.slice(0, 4))).size > 1;
  return orderedKeys.map((key) => {
    const row = tsMap.get(key);
    return {
      key,
      ...formatBucketLabel(key, config.granularity, includeShortYear),
      netRevenue: rNum(row?.net_revenue),
      grossProfit: rNum(row?.gross_profit),
      netProfit: rNum(row?.net_profit),
      hppTeoritis: rNum(row?.hpp_teoritis),
      ordersCount: toNum(row?.orders_count),
    };
  });
}

function buildDayPatterns(
  rawDow: NonNullable<OrderAnalyticsPayloadRow["by_dow"]>,
  rawDayTypes: OrderAnalyticsPayloadRow["day_types"],
  peakHours: AnalyticsPeakHourPoint[]
): AnalyticsDayPatterns {
  const rawDowMap = new Map(rawDow.map((d) => [toNum(d.dow), d]));
  const weekdayAvgOrders = rNum(rawDayTypes?.weekday_avg_orders);
  const weekendAvgOrders = rNum(rawDayTypes?.weekend_avg_orders);
  const normalDayAvgOrders = rNum(rawDayTypes?.normal_day_avg_orders);
  const paydayAvgOrders = rNum(rawDayTypes?.payday_avg_orders);
  const weekdayDays = toNum(rawDayTypes?.weekday_days);
  const weekendDays = toNum(rawDayTypes?.weekend_days);
  const normalDays = toNum(rawDayTypes?.normal_days);
  const paydayDays = toNum(rawDayTypes?.payday_days);
  return {
    byDayOfWeek: DOW_LABELS_ID.map((label, dow) => {
      const row = rawDowMap.get(dow);
      return {
        dow, label, isWeekend: dow >= 4,
        ordersCount: toNum(row?.orders_count),
        avgDailyOrders: rNum(row?.avg_daily_orders),
        avgDailyRevenue: rNum(row?.avg_daily_revenue),
      };
    }),
    weekdayAvgOrders, weekendAvgOrders,
    weekendLiftPct:
      weekdayDays > 0 && weekendDays > 0
        ? pct(weekendAvgOrders - weekdayAvgOrders, weekdayAvgOrders)
        : 0,
    normalDayAvgOrders, paydayAvgOrders,
    paydayLiftPct:
      normalDays > 0 && paydayDays > 0
        ? pct(paydayAvgOrders - normalDayAvgOrders, normalDayAvgOrders)
        : 0,
    peakHourRangeLabel: computePeakHourRangeLabel(peakHours),
  };
}

function buildChannels(
  rawChannels: NonNullable<OrderAnalyticsPayloadRow["channels"]>,
  netRevenue: number
): AnalyticsChannelBreakdown[] {
  const rawChannelMap = new Map(rawChannels.map((c) => [c.channel, c]));
  return CHANNELS_ORDER.map((channel) => {
    const row = rawChannelMap.get(channel);
    const netRev = rNum(row?.net_revenue);
    const hppTeoritis = rNum(row?.hpp_teoritis);
    const platformCommission = rNum(row?.platform_commission);
    const packagingExtraCost = rNum(row?.packaging_extra_cost);
    const netProfit = round2(netRev - hppTeoritis - platformCommission - packagingExtraCost);
    return {
      channel, label: channel,
      ordersCount: toNum(row?.orders_count),
      grossRevenue: rNum(row?.gross_revenue),
      discountTotal: rNum(row?.discount_total),
      netRevenue: netRev, hppTeoritis, platformCommission, packagingExtraCost, netProfit,
      netMarginPct: pct(netProfit, netRev),
      revenueSharePct: pct(netRev, netRevenue),
    };
  });
}

function buildTopSellingMenus(rows: TopMenuRawRow[]): AnalyticsTopSellingMenus {
  const totalMenuGrossRevenue = rows.reduce((sum, r) => sum + toNum(r.gross_revenue), 0);
  return {
    totalMenusSold: rows.filter((r) => toNum(r.qty_sold) > 0).length,
    totalUnitsSold: rows.reduce((sum, r) => sum + toNum(r.qty_sold), 0),
    items: rows.slice(0, 5).map((row) => {
      const grossRevenue = rNum(row.gross_revenue);
      const estimatedHpp = rNum(row.estimated_hpp);
      return {
        menuId: row.menu_id, menuName: row.menu_name, category: row.category,
        qtySold: toNum(row.qty_sold), grossRevenue, estimatedHpp,
        grossMarginPct: pct(grossRevenue - estimatedHpp, grossRevenue),
        revenueSharePct: pct(grossRevenue, totalMenuGrossRevenue),
      };
    }),
  };
}

function buildShrinkage(payload: ShrinkagePayloadRow | undefined): AnalyticsShrinkageSummary {
  const totals = { deduct: 0, waste: 0, deficit: 0, surplus: 0 };
  const ingTotals = (payload?.ingredients ?? []).map((row) => {
    const deductCost = rNum(row.deduct_cost);
    const wasteCost = rNum(row.waste_cost);
    const opnameDeficitCost = rNum(row.opname_deficit_cost);
    totals.deduct += deductCost;
    totals.waste += wasteCost;
    totals.deficit += opnameDeficitCost;
    totals.surplus += rNum(row.opname_surplus_value);
    return {
      ingredientId: row.ingredient_id, ingredientName: row.ingredient_name,
      deductCost, wasteCost, opnameDeficitCost,
      totalShrinkageCost: round2(wasteCost + opnameDeficitCost),
    };
  });

  const totalDeductCost = round2(totals.deduct);
  const totalWasteCost = round2(totals.waste);
  const totalOpnameDeficitCost = round2(totals.deficit);
  const totalShrinkageCost = round2(totalWasteCost + totalOpnameDeficitCost);
  const shrinkageRatePct =
    totalDeductCost > 0
      ? pct(totalShrinkageCost, totalDeductCost)
      : totalShrinkageCost > 0
        ? 100
        : 0;

  return {
    totalDeductCost, totalWasteCost, totalOpnameDeficitCost,
    totalOpnameSurplusValue: round2(totals.surplus),
    totalShrinkageCost, shrinkageRatePct,
    alertLevel: getShrinkageAlertLevel(shrinkageRatePct),
    logCoverageStart: payload?.log_coverage_start ?? null,
    logCoverageEnd: payload?.log_coverage_end ?? null,
    topIngredients: ingTotals
      .filter((ing) => ing.totalShrinkageCost > 0)
      .sort((a, b) => b.totalShrinkageCost - a.totalShrinkageCost)
      .slice(0, 5)
      .map(({ deductCost, ...ing }) => ({
        ...ing,
        sharePct: pct(ing.totalShrinkageCost, totalShrinkageCost),
        shrinkageRatePct:
          deductCost > 0
            ? pct(ing.totalShrinkageCost, deductCost)
            : ing.totalShrinkageCost > 0
              ? 100
              : 0,
      })),
  };
}

function queryAvailableYears() {
  return prisma.$queryRaw<Array<{ year_str: string }>>`
    SELECT DISTINCT TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY') AS year_str
    FROM orders
    WHERE status = 'COMPLETED'
    ORDER BY year_str DESC
  `;
}

export const GET = withErrorHandler(
  "GET /api/analytics/dashboard",
  async (request: NextRequest) => {
    await connection();
    await requireRole(["owner", "developer"], "Analitik Keuangan & HPP");

    const query = parseQuery(dashboardQuerySchema, request.nextUrl.searchParams);
    const todayWib = getTodayWibDateStr();
    const currentYearStr = todayWib.slice(0, 4);
    const config = resolvePeriodConfig(
      query.period ?? null,
      todayWib,
      query.from,
      query.to
    );
    const startTs = config.bounds ? toWibStartDate(config.bounds.startDate) : null;
    const endExclusiveTs = config.bounds ? toWibStartDate(config.bounds.endExclusiveDate) : null;

    const orderDateFilter =
      startTs && endExclusiveTs
        ? Prisma.sql`AND o.created_at >= ${startTs} AND o.created_at < ${endExclusiveTs}`
        : Prisma.empty;
    const logDateFilter =
      startTs && endExclusiveTs
        ? Prisma.sql`AND il.timestamp >= ${startTs} AND il.timestamp < ${endExclusiveTs}`
        : Prisma.empty;

    const [orderRows, topMenuRows, shrinkageRows, prevRows, availableYearRows] = await Promise.all([
      queryOrderAnalytics(orderDateFilter, config.granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM"),
      queryTopMenus(orderDateFilter),
      queryShrinkage(logDateFilter),
      queryPreviousPeriod(config.previous),
      queryAvailableYears(),
    ]);

    const orderPayload = orderRows[0];
    const summary = buildSummary(orderPayload?.status_counts ?? null, orderPayload?.summary ?? null);
    const activeDays = Math.max(toNum(orderPayload?.summary?.active_days), 1);

    const rawPeakHours = orderPayload?.peak_hours ?? [];
    const rawHoursMap = new Map(rawPeakHours.map((h) => [toNum(h.hour), h]));
    const observedHours = rawPeakHours.map((h) => toNum(h.hour)).filter((h) => Number.isFinite(h));
    const minHour = observedHours.length > 0 ? Math.min(8, ...observedHours) : 8;
    const maxHour = observedHours.length > 0 ? Math.max(21, ...observedHours) : 21;

    const peakHours: AnalyticsPeakHourPoint[] = Array.from(
      { length: maxHour - minHour + 1 },
      (_, idx) => {
        const hour = minHour + idx;
        const row = rawHoursMap.get(hour);
        const ordersCount = toNum(row?.orders_count);
        return {
          hour,
          label: `${pad2(hour)}:00`,
          ordersCount,
          netRevenue: rNum(row?.net_revenue),
          avgOrdersPerActiveDay: summary.completedOrders > 0 ? round2(ordersCount / activeDays) : 0,
        };
      }
    );

    const availablePeriods: AnalyticsPeriodOption[] = [
      { value: "30d", label: "30 Hari" },
      { value: "this_month", label: "Bulan Ini" },
      { value: "this_year", label: `Tahun ${currentYearStr}` },
    ];
    for (const row of availableYearRows) {
      if (row.year_str && row.year_str !== currentYearStr && availablePeriods.length < 10) {
        availablePeriods.push({ value: `year-${row.year_str}`, label: `Tahun ${row.year_str}` });
      }
    }
    if (config.period === `year-${currentYearStr}`) {
      const thisYearIdx = availablePeriods.findIndex((p) => p.value === "this_year");
      if (thisYearIdx >= 0) {
        availablePeriods[thisYearIdx] = { value: config.period, label: config.periodLabel };
      }
    }
    if (!availablePeriods.some((p) => p.value === config.period)) {
      availablePeriods.push({ value: config.period, label: config.periodLabel });
    }

    const previousComparison: AnalyticsPreviousComparison | null = config.previous
      ? {
          label: config.previous.label,
          netRevenueDeltaPct: computeDeltaPct(summary.netRevenue, toNum(prevRows[0]?.net_revenue)),
          netProfitDeltaPct: computeDeltaPct(summary.netProfit, toNum(prevRows[0]?.net_profit)),
          ordersDeltaPct: computeDeltaPct(summary.completedOrders, toNum(prevRows[0]?.completed_orders)),
        }
      : null;

    const response: OwnerDashboardAnalytics = {
      period: config.period,
      periodLabel: config.periodLabel,
      availablePeriods,
      dateRange: config.bounds
        ? { start: config.bounds.startDate, end: config.bounds.endDate }
        : { start: orderPayload?.summary?.min_date ?? null, end: orderPayload?.summary?.max_date ?? null },
      granularity: config.granularity,
      summary,
      previousComparison,
      timeSeries: buildTimeSeries(orderPayload?.time_series ?? [], config),
      peakHours,
      dayPatterns: buildDayPatterns(orderPayload?.by_dow ?? [], orderPayload?.day_types ?? null, peakHours),
      channels: buildChannels(orderPayload?.channels ?? [], summary.netRevenue),
      topSellingMenus: buildTopSellingMenus(topMenuRows),
      shrinkage: buildShrinkage(shrinkageRows[0]),
    };

    return NextResponse.json(response);
  }
);
