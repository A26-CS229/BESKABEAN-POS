import type { DashboardStats } from '@/context/AppContext';
import type {
  AIForecastItem,
  Ingredient,
  IngredientCategory,
  MenuItem,
  Order,
  RecipeItem,
} from '@/types';

export type StockSeverity = 'emergency' | 'low' | 'safe';

export interface FinancialSummary {
  totalRevenue: number;
  totalHPP: number;
  grossProfit: number;
  grossMarginPct: number;
  hppRatioPct: number;
  completedOrdersCount: number;
  totalOrdersCount: number;
  nonCompletedOrdersCount: number;
  completionRatePct: number;
  averageOrderValue: number;
  isUsingFallbackOrders: boolean;
}

export interface StockHealthRow {
  ingredient: Ingredient;
  severity: StockSeverity;
  ropRatio: number | null;
  ropPercent: number | null;
  barWidthPercent: number;
  stockValue: number;
  avgDailyUsage: number | null;
  daysUntilDepleted: number | null;
  recommendedRestockQty: number;
  urgency: AIForecastItem['urgency'] | null;
}

export interface StockHealthSummary {
  totalCount: number;
  safeCount: number;
  lowCount: number;
  emergencyCount: number;
  warningOnlyLowCount: number;
  totalInventoryValue: number;
  rows: StockHealthRow[];
}

export interface PrioritizedForecastRow extends AIForecastItem {
  category: IngredientCategory | 'other';
  minStock: number;
  costPerUnit: number;
  ropRatio: number | null;
  estimatedRestockCost: number;
  isEmergencyRop: boolean;
}

export interface ForecastSummary {
  criticalCount: number;
  warningCount: number;
  safeCount: number;
  actionableCount: number;
  unquantifiedActionableCount: number;
  totalEstimatedRestockCost: number;
  rows: PrioritizedForecastRow[];
}

export interface MenuMarginRow {
  id: string;
  name: string;
  category: MenuItem['category'];
  available: boolean;
  price: number;
  hpp: number;
  grossProfit: number;
  grossMarginPct: number;
  hppPct: number;
  recipeCount: number;
}

export interface CategoryMarginRow {
  category: MenuItem['category'];
  menuCount: number;
  avgPrice: number;
  avgHpp: number;
  avgGrossProfit: number;
  avgGrossMarginPct: number;
  minMarginPct: number;
  maxMarginPct: number;
}

export interface MenuProfitabilitySummary {
  activeCount: number;
  avgGrossMarginPct: number;
  lowestMarginMenu: MenuMarginRow | null;
  highestMarginMenu: MenuMarginRow | null;
  menus: MenuMarginRow[];
  categories: CategoryMarginRow[];
}

export interface PaymentMixItem {
  method: Order['paymentMethod'];
  label: string;
  count: number;
  amount: number;
  countSharePct: number;
  amountSharePct: number;
}

export interface RecentOrdersSummary {
  sampleCount: number;
  sampleTotalAmount: number;
  sampleTotalHpp: number;
  sampleGrossMarginPct: number;
  newestTimestamp: string | null;
  oldestTimestamp: string | null;
  paymentMix: PaymentMixItem[];
}

export type AnalyticsPeriod = string;

export type AnalyticsGranularity = 'month' | 'day';

export type AnalyticsOrderChannel = 'Dine-in' | 'Takeaway' | 'Online Delivery';

export type ShrinkageAlertLevel = 'normal' | 'medium' | 'high';

export interface AnalyticsPeriodOption {
  value: AnalyticsPeriod;
  label: string;
}

export const ANALYTICS_PERIOD_OPTIONS: readonly AnalyticsPeriodOption[] = [
  { value: '30d', label: '30 Hari' },
  { value: 'this_month', label: 'Bulan Ini' },
  { value: 'this_year', label: 'Tahun Ini' },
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
  availablePeriods: AnalyticsPeriodOption[];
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

export const INGREDIENT_CATEGORY_LABELS: Record<IngredientCategory, string> = {
  coffee: 'Kopi',
  dairy: 'Dairy / Susu',
  sweetener: 'Pemanis',
  flavor: 'Sirup / Flavor',
  packaging: 'Kemasan',
  other: 'Lainnya',
};

export const PAYMENT_METHOD_LABELS: Record<Order['paymentMethod'], string> = {
  qris: 'QRIS',
  cash: 'Tunai',
  transfer: 'Transfer',
};

const INDONESIAN_MONTHS_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const INDONESIAN_MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function formatIsoDateWithMonths(isoDate: string | null, months: readonly string[]): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return isoDate;
  const year = Number(parts[0]);
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const monthLabel = months[monthIdx];
  if (!Number.isInteger(year) || year <= 0 || !Number.isInteger(day) || day < 1 || day > 31 || !monthLabel) {
    return isoDate;
  }
  return `${day} ${monthLabel} ${year}`;
}

export function formatIsoDateId(isoDate: string | null): string {
  return formatIsoDateWithMonths(isoDate, INDONESIAN_MONTHS_LONG);
}

export function formatShortDateId(isoDate: string | null): string {
  return formatIsoDateWithMonths(isoDate, INDONESIAN_MONTHS_SHORT);
}

function safeFinite(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) || value === 0 ? 0 : value;
}

export function formatRupiah(value: number): string {
  const rounded = normalizeZero(Math.round(safeFinite(value)));
  if (rounded < 0) {
    return `-Rp ${Math.abs(rounded).toLocaleString('id-ID')}`;
  }
  return `Rp ${rounded.toLocaleString('id-ID')}`;
}

export function formatCompactRupiah(value: number): string {
  const safe = safeFinite(value);
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString('id-ID', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} jt`;
  }
  return formatRupiah(safe);
}

export function formatDecimal(value: number, maxFractionDigits = 1): string {
  const digits = Math.max(0, Math.min(6, Math.floor(safeFinite(maxFractionDigits, 1))));
  const safe = safeFinite(value);
  const factor = Math.pow(10, digits);
  const normalized = normalizeZero(Math.round(safe * factor) / factor);
  return normalized.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function formatPercent(value: number, fractionDigits = 1): string {
  const digits = Math.max(0, Math.min(4, Math.floor(safeFinite(fractionDigits, 1))));
  const safe = safeFinite(value);
  const factor = Math.pow(10, digits);
  const normalized = normalizeZero(Math.round(safe * factor) / factor);
  return `${normalized.toLocaleString('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

export function computeFinancialSummary(
  dashboardStats: DashboardStats,
  orders: Order[]
): FinancialSummary {
  const completedOrders = orders.filter(
    (ord) => (ord.status ?? 'COMPLETED') === 'COMPLETED'
  );
  const statsTotalOrders = Math.max(0, safeFinite(dashboardStats.totalOrdersCount));
  const statsCompletedOrders = Math.max(0, safeFinite(dashboardStats.completedOrdersCount));
  const statsRevenue = safeFinite(dashboardStats.totalRevenue);
  const statsHPP = safeFinite(dashboardStats.totalHPP);

  const hasAggregateStats =
    statsTotalOrders > 0 ||
    statsCompletedOrders > 0 ||
    statsRevenue > 0 ||
    statsHPP > 0;

  const totalRevenue = hasAggregateStats
    ? statsRevenue
    : completedOrders.reduce((sum, ord) => sum + safeFinite(ord.totalAmount), 0);

  const totalHPP = hasAggregateStats
    ? statsHPP
    : completedOrders.reduce((sum, ord) => sum + safeFinite(ord.totalHPP), 0);

  const completedOrdersCount = hasAggregateStats
    ? statsCompletedOrders
    : completedOrders.length;

  const totalOrdersCount = hasAggregateStats
    ? Math.max(statsTotalOrders, completedOrdersCount)
    : Math.max(orders.length, completedOrders.length);

  const nonCompletedOrdersCount = Math.max(0, totalOrdersCount - completedOrdersCount);
  const completionRatePct =
    totalOrdersCount > 0 ? (completedOrdersCount / totalOrdersCount) * 100 : 0;

  const grossProfit = totalRevenue - totalHPP;
  const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;
  const hppRatioPct = totalRevenue > 0 ? (totalHPP / totalRevenue) * 100 : 0;
  const averageOrderValue =
    completedOrdersCount > 0 ? totalRevenue / completedOrdersCount : 0;

  return {
    totalRevenue,
    totalHPP,
    grossProfit,
    grossMarginPct,
    hppRatioPct,
    completedOrdersCount,
    totalOrdersCount,
    nonCompletedOrdersCount,
    completionRatePct,
    averageOrderValue,
    isUsingFallbackOrders: !hasAggregateStats && orders.length > 0,
  };
}

export function computeStockHealthSummary(
  ingredients: Ingredient[],
  forecasts: AIForecastItem[]
): StockHealthSummary {
  const forecastMap = new Map(forecasts.map((f) => [f.ingredientId, f]));

  let emergencyCount = 0;
  let lowCount = 0;
  let totalInventoryValue = 0;

  const rows: StockHealthRow[] = ingredients.map((ing) => {
    const forecast = forecastMap.get(ing.id);
    const available = Math.max(0, safeFinite(ing.availableStock ?? ing.stock));
    const minStock = Math.max(0, safeFinite(ing.minStock));
    const isLow = available <= minStock;
    const isEmergency = minStock > 0 && available <= minStock * 0.65;

    let severity: StockSeverity = 'safe';
    if (isEmergency) {
      severity = 'emergency';
      emergencyCount += 1;
      lowCount += 1;
    } else if (isLow) {
      severity = 'low';
      lowCount += 1;
    }

    const ropRatio = minStock > 0 ? available / minStock : null;
    const ropPercent = ropRatio !== null ? ropRatio * 100 : null;
    const barWidthPercent =
      ropRatio !== null
        ? ropRatio > 0
          ? Math.min(100, Math.max(3, (ropRatio / 1.5) * 100))
          : 0
        : available > 0
          ? 100
          : 0;

    const stockValue = Math.max(0, safeFinite(ing.stock)) * Math.max(0, safeFinite(ing.costPerUnit));
    totalInventoryValue += stockValue;

    const avgDailyUsage =
      forecast && Number.isFinite(forecast.avgDailyUsage) ? forecast.avgDailyUsage : null;
    const daysUntilDepleted =
      forecast && forecast.daysUntilDepleted !== null && Number.isFinite(forecast.daysUntilDepleted)
        ? Math.max(0, forecast.daysUntilDepleted)
        : null;

    return {
      ingredient: ing,
      severity,
      ropRatio,
      ropPercent,
      barWidthPercent,
      stockValue,
      avgDailyUsage,
      daysUntilDepleted,
      recommendedRestockQty: Math.max(0, safeFinite(forecast?.recommendedRestockQty ?? 0)),
      urgency: forecast?.urgency ?? null,
    };
  });

  const severityRank: Record<StockSeverity, number> = {
    emergency: 0,
    low: 1,
    safe: 2,
  };

  rows.sort((a, b) => {
    const sevDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const ratioA = a.ropRatio ?? Number.POSITIVE_INFINITY;
    const ratioB = b.ropRatio ?? Number.POSITIVE_INFINITY;
    if (ratioA !== ratioB) return ratioA - ratioB;
    const daysA = a.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    const daysB = b.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    return daysA - daysB;
  });

  return {
    totalCount: ingredients.length,
    safeCount: Math.max(0, ingredients.length - lowCount),
    lowCount,
    emergencyCount,
    warningOnlyLowCount: Math.max(0, lowCount - emergencyCount),
    totalInventoryValue,
    rows,
  };
}

export function computeForecastSummary(
  forecasts: AIForecastItem[],
  ingredients: Ingredient[]
): ForecastSummary {
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));

  const urgencyRank: Record<AIForecastItem['urgency'], number> = {
    critical: 0,
    warning: 1,
    safe: 2,
  };

  let criticalCount = 0;
  let warningCount = 0;
  let safeCount = 0;
  let unquantifiedActionableCount = 0;
  let totalEstimatedRestockCost = 0;

  const rows: PrioritizedForecastRow[] = forecasts.map((f) => {
    const ing = ingMap.get(f.ingredientId);
    const minStock = Math.max(0, safeFinite(ing?.minStock ?? 0));
    const costPerUnit = Math.max(0, safeFinite(ing?.costPerUnit ?? 0));
    const currentStock = Math.max(0, safeFinite(f.currentStock));
    const recommendedRestockQty = Math.max(0, safeFinite(f.recommendedRestockQty));
    const daysUntilDepleted =
      f.daysUntilDepleted !== null && Number.isFinite(f.daysUntilDepleted)
        ? Math.max(0, f.daysUntilDepleted)
        : null;
    const ropRatio = minStock > 0 ? currentStock / minStock : null;
    const isEmergencyRop = minStock > 0 && currentStock <= minStock * 0.65;
    const estimatedRestockCost = recommendedRestockQty * costPerUnit;

    if (f.urgency === 'critical') criticalCount += 1;
    else if (f.urgency === 'warning') warningCount += 1;
    else safeCount += 1;

    if (f.urgency !== 'safe') {
      if (recommendedRestockQty > 0) {
        totalEstimatedRestockCost += estimatedRestockCost;
      } else {
        unquantifiedActionableCount += 1;
      }
    }

    return {
      ...f,
      currentStock,
      avgDailyUsage: Math.max(0, safeFinite(f.avgDailyUsage)),
      daysUntilDepleted,
      recommendedRestockQty,
      category: ing?.category ?? 'other',
      minStock,
      costPerUnit,
      ropRatio,
      estimatedRestockCost,
      isEmergencyRop,
    };
  });

  rows.sort((a, b) => {
    const urgDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (urgDiff !== 0) return urgDiff;
    if (a.isEmergencyRop !== b.isEmergencyRop) return a.isEmergencyRop ? -1 : 1;
    const daysA = a.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    const daysB = b.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    if (daysA !== daysB) {
      return daysA - daysB;
    }
    return (a.ropRatio ?? Number.POSITIVE_INFINITY) - (b.ropRatio ?? Number.POSITIVE_INFINITY);
  });

  return {
    criticalCount,
    warningCount,
    safeCount,
    actionableCount: criticalCount + warningCount,
    unquantifiedActionableCount,
    totalEstimatedRestockCost,
    rows,
  };
}

export function computeMenuProfitabilitySummary(
  menuItems: MenuItem[],
  calculateMenuHPP: (recipe: RecipeItem[]) => number
): MenuProfitabilitySummary {
  const menus: MenuMarginRow[] = menuItems.map((m) => {
    const price = Math.max(0, safeFinite(m.price));
    const hpp = Math.max(0, safeFinite(calculateMenuHPP(m.recipe)));
    const grossProfit = price - hpp;
    const grossMarginPct = price > 0 ? (grossProfit / price) * 100 : 0;
    const hppPct = price > 0 ? (hpp / price) * 100 : 0;

    return {
      id: m.id,
      name: m.name,
      category: m.category,
      available: m.available,
      price,
      hpp,
      grossProfit,
      grossMarginPct,
      hppPct,
      recipeCount: m.recipe.length,
    };
  });

  const activeMenus = menus.filter((m) => m.available);
  const pool = activeMenus.length > 0 ? activeMenus : menus;

  const avgGrossMarginPct =
    pool.length > 0
      ? pool.reduce((sum, m) => sum + m.grossMarginPct, 0) / pool.length
      : 0;

  const byMarginAsc = [...pool].sort((a, b) => a.grossMarginPct - b.grossMarginPct);
  const lowestMarginMenu = byMarginAsc[0] ?? null;
  const highestMarginMenu = byMarginAsc[byMarginAsc.length - 1] ?? null;

  const categoryMap = new Map<MenuItem['category'], MenuMarginRow[]>();
  for (const m of pool) {
    const list = categoryMap.get(m.category) ?? [];
    list.push(m);
    categoryMap.set(m.category, list);
  }

  const categories: CategoryMarginRow[] = Array.from(categoryMap.entries())
    .map(([category, items]) => {
      const count = items.length;
      const avgPrice = items.reduce((s, i) => s + i.price, 0) / count;
      const avgHpp = items.reduce((s, i) => s + i.hpp, 0) / count;
      const avgGrossProfit = items.reduce((s, i) => s + i.grossProfit, 0) / count;
      const avgGrossMargin = items.reduce((s, i) => s + i.grossMarginPct, 0) / count;
      const margins = items.map((i) => i.grossMarginPct);
      return {
        category,
        menuCount: count,
        avgPrice,
        avgHpp,
        avgGrossProfit,
        avgGrossMarginPct: avgGrossMargin,
        minMarginPct: Math.min(...margins),
        maxMarginPct: Math.max(...margins),
      };
    })
    .sort((a, b) => a.avgGrossMarginPct - b.avgGrossMarginPct);

  return {
    activeCount: activeMenus.length,
    avgGrossMarginPct,
    lowestMarginMenu,
    highestMarginMenu,
    menus,
    categories,
  };
}

export function computeRecentOrdersSummary(orders: Order[]): RecentOrdersSummary {
  const sampleCount = orders.length;
  let sampleTotalAmount = 0;
  let sampleTotalHpp = 0;
  let newestTimestamp: string | null = null;
  let oldestTimestamp: string | null = null;

  const methodAgg: Record<Order['paymentMethod'], { count: number; amount: number }> = {
    qris: { count: 0, amount: 0 },
    cash: { count: 0, amount: 0 },
    transfer: { count: 0, amount: 0 },
  };

  for (const ord of orders) {
    const amount = safeFinite(ord.totalAmount);
    const hpp = safeFinite(ord.totalHPP);
    sampleTotalAmount += amount;
    sampleTotalHpp += hpp;
    if (!newestTimestamp || ord.timestamp > newestTimestamp) {
      newestTimestamp = ord.timestamp;
    }
    if (!oldestTimestamp || ord.timestamp < oldestTimestamp) {
      oldestTimestamp = ord.timestamp;
    }
    if (methodAgg[ord.paymentMethod]) {
      methodAgg[ord.paymentMethod].count += 1;
      methodAgg[ord.paymentMethod].amount += amount;
    }
  }

  const sampleGrossMarginPct =
    sampleTotalAmount > 0
      ? ((sampleTotalAmount - sampleTotalHpp) / sampleTotalAmount) * 100
      : 0;

  const methods: Order['paymentMethod'][] = ['qris', 'cash', 'transfer'];
  const paymentMix: PaymentMixItem[] = methods
    .map((method) => ({
      method,
      label: PAYMENT_METHOD_LABELS[method],
      count: methodAgg[method].count,
      amount: methodAgg[method].amount,
      countSharePct: sampleCount > 0 ? (methodAgg[method].count / sampleCount) * 100 : 0,
      amountSharePct:
        sampleTotalAmount > 0 ? (methodAgg[method].amount / sampleTotalAmount) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    sampleCount,
    sampleTotalAmount,
    sampleTotalHpp,
    sampleGrossMarginPct,
    newestTimestamp,
    oldestTimestamp,
    paymentMix,
  };
}
