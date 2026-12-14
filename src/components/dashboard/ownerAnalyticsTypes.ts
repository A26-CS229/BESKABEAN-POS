export type AnalyticsPeriod = "all" | "2025" | "2025-h2" | "2025-h1" | "2025-12";

export type AnalyticsGranularity = "month" | "day";

export type AnalyticsOrderChannel = "Dine-in" | "Takeaway" | "Online Delivery";

export type ShrinkageAlertLevel = "normal" | "medium" | "high";

export interface AnalyticsPeriodOption {
  value: AnalyticsPeriod;
  label: string;
}

export const ANALYTICS_PERIOD_OPTIONS: readonly AnalyticsPeriodOption[] = [
  { value: "all", label: "Semua Data" },
  { value: "2025", label: "Tahun 2025" },
  { value: "2025-h2", label: "Jul - Des 2025" },
  { value: "2025-h1", label: "Jan - Jun 2025" },
  { value: "2025-12", label: "Des 2025" },
] as const;

export interface AnalyticsDateRange {
  start: string | null;
  end: string | null;
}

export interface AnalyticsSummary {
  grossRevenue: number;
  netRevenue: number;
  discountTotal: number;
  hppTeoritis: number;
  grossProfit: number;
  grossMarginPct: number;
  platformCommission: number;
  packagingExtraCost: number;
  netProfit: number;
  netMarginPct: number;
  completedOrders: number;
  totalOrders: number;
  cancelledOrders: number;
  avgOrderValue: number;
}

export interface AnalyticsPreviousComparison {
  label: string;
  netRevenueDeltaPct: number | null;
  netProfitDeltaPct: number | null;
  ordersDeltaPct: number | null;
}

export interface AnalyticsTimeSeriesPoint {
  key: string;
  label: string;
  fullLabel: string;
  netRevenue: number;
  grossProfit: number;
  netProfit: number;
  hppTeoritis: number;
  ordersCount: number;
}

export interface AnalyticsPeakHourPoint {
  hour: number;
  label: string;
  ordersCount: number;
  netRevenue: number;
  avgOrdersPerActiveDay: number;
}

export interface AnalyticsDayOfWeekPoint {
  dow: number;
  label: string;
  isWeekend: boolean;
  ordersCount: number;
  avgDailyOrders: number;
  avgDailyRevenue: number;
}

export interface AnalyticsDayPatterns {
  byDayOfWeek: AnalyticsDayOfWeekPoint[];
  weekdayAvgOrders: number;
  weekendAvgOrders: number;
  weekendLiftPct: number;
  normalDayAvgOrders: number;
  paydayAvgOrders: number;
  paydayLiftPct: number;
  peakHourRangeLabel: string;
}

export interface AnalyticsChannelBreakdown {
  channel: AnalyticsOrderChannel;
  label: string;
  ordersCount: number;
  grossRevenue: number;
  discountTotal: number;
  netRevenue: number;
  hppTeoritis: number;
  platformCommission: number;
  packagingExtraCost: number;
  netProfit: number;
  netMarginPct: number;
  revenueSharePct: number;
}

export interface AnalyticsTopSellingMenuItem {
  menuId: string;
  menuName: string;
  category: string;
  qtySold: number;
  grossRevenue: number;
  estimatedHpp: number;
  grossMarginPct: number;
  revenueSharePct: number;
}

export interface AnalyticsTopSellingMenus {
  totalMenusSold: number;
  totalUnitsSold: number;
  items: AnalyticsTopSellingMenuItem[];
}

export interface AnalyticsShrinkageIngredient {
  ingredientId: string;
  ingredientName: string;
  wasteCost: number;
  opnameDeficitCost: number;
  totalShrinkageCost: number;
  sharePct: number;
  shrinkageRatePct: number;
}

export interface AnalyticsShrinkageSummary {
  totalDeductCost: number;
  totalWasteCost: number;
  totalOpnameDeficitCost: number;
  totalOpnameSurplusValue: number;
  totalShrinkageCost: number;
  shrinkageRatePct: number;
  alertLevel: ShrinkageAlertLevel;
  logCoverageStart: string | null;
  logCoverageEnd: string | null;
  topIngredients: AnalyticsShrinkageIngredient[];
}

export interface OwnerDashboardAnalytics {
  period: AnalyticsPeriod;
  periodLabel: string;
  dateRange: AnalyticsDateRange;
  granularity: AnalyticsGranularity;
  summary: AnalyticsSummary;
  previousComparison: AnalyticsPreviousComparison | null;
  timeSeries: AnalyticsTimeSeriesPoint[];
  peakHours: AnalyticsPeakHourPoint[];
  dayPatterns: AnalyticsDayPatterns;
  channels: AnalyticsChannelBreakdown[];
  topSellingMenus: AnalyticsTopSellingMenus;
  shrinkage: AnalyticsShrinkageSummary;
}
