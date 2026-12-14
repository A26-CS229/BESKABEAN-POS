import type { DashboardStats } from '@/context/AppContext';
import type {
  AIForecastItem,
  Ingredient,
  IngredientCategory,
  MenuItem,
  Order,
  RecipeItem,
  StockOpnameRecord,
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
  ropRatio: number | null; // physical_stock / minStock (null if minStock <= 0)
  ropPercent: number | null;
  barWidthPercent: number; // scaled against 0..150% of ROP so 100% ROP sits at 66.7%
  stockValue: number;
  avgDailyUsage: number | null;
  daysUntilDepleted: number | null;
  recommendedRestockQty: number;
  urgency: AIForecastItem['urgency'] | null;
}

export interface StockHealthSummary {
  totalCount: number;
  safeCount: number;
  lowCount: number; // matches AppContext lowStockAlerts (stock <= minStock)
  emergencyCount: number; // subset of lowCount: minStock > 0 && stock <= 0.65 * minStock
  warningOnlyLowCount: number; // lowCount - emergencyCount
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

export interface OpnameIngredientSummary {
  ingredientId: string;
  ingredientName: string;
  unit: StockOpnameRecord['unit'];
  recordCount: number;
  deficitCount: number;
  matchCount: number;
  surplusCount: number;
  netDifference: number;
  totalDeficitQty: number;
  totalSurplusQty: number;
  estimatedDeficitValue: number;
  estimatedNetVarianceValue: number;
  latestDate: string;
}

export interface OpnameMonthlyBucket {
  monthKey: string; // YYYY-MM
  label: string; // e.g. "Jan", "Feb"
  fullLabel: string; // e.g. "Jan 2025"
  recordCount: number;
  deficitCount: number;
  estimatedDeficitValue: number;
  byIngredient: Array<{
    ingredientId: string;
    ingredientName: string;
    unit: StockOpnameRecord['unit'];
    deficitQty: number;
    estimatedValue: number;
  }>;
}

export interface OpnameSummary {
  totalRecords: number;
  deficitCount: number;
  matchCount: number;
  surplusCount: number;
  dateRangeStart: string | null;
  dateRangeEnd: string | null;
  totalEstimatedDeficitValue: number;
  byIngredient: OpnameIngredientSummary[];
  monthlyTrend: OpnameMonthlyBucket[];
  recentRecords: StockOpnameRecord[];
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

export function formatRupiah(value: number): string {
  const rounded = Math.round(value);
  return `Rp ${rounded.toLocaleString('id-ID')}`;
}

export function formatCompactRupiah(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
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
  return formatRupiah(value);
}

export function formatDecimal(value: number, maxFractionDigits = 1): string {
  return value.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
}

export function formatPercent(value: number, fractionDigits = 1): string {
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  })}%`;
}

export function computeFinancialSummary(
  dashboardStats: DashboardStats,
  orders: Order[]
): FinancialSummary {
  const hasAggregateStats =
    dashboardStats.completedOrdersCount > 0 ||
    dashboardStats.totalRevenue > 0 ||
    dashboardStats.totalHPP > 0;

  const totalRevenue = hasAggregateStats
    ? dashboardStats.totalRevenue
    : orders.reduce((sum, ord) => sum + ord.totalAmount, 0);

  const totalHPP = hasAggregateStats
    ? dashboardStats.totalHPP
    : orders.reduce((sum, ord) => sum + ord.totalHPP, 0);

  const completedOrdersCount = hasAggregateStats
    ? dashboardStats.completedOrdersCount
    : orders.length;

  const totalOrdersCount = hasAggregateStats
    ? Math.max(dashboardStats.totalOrdersCount, completedOrdersCount)
    : orders.length;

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
    const isLow = ing.stock <= ing.minStock;
    const isEmergency = ing.minStock > 0 && ing.stock <= ing.minStock * 0.65;

    let severity: StockSeverity = 'safe';
    if (isEmergency) {
      severity = 'emergency';
      emergencyCount += 1;
      lowCount += 1;
    } else if (isLow) {
      severity = 'low';
      lowCount += 1;
    }

    const ropRatio = ing.minStock > 0 ? ing.stock / ing.minStock : null;
    const ropPercent = ropRatio !== null ? ropRatio * 100 : null;
    // Scale bar so 100% ROP aligns consistently at 66.7% width (max visual scale 150% ROP)
    const barWidthPercent =
      ropRatio !== null
        ? Math.min(100, Math.max(4, (ropRatio / 1.5) * 100))
        : ing.stock > 0
          ? 100
          : 4;

    const stockValue = ing.stock * ing.costPerUnit;
    totalInventoryValue += stockValue;

    return {
      ingredient: ing,
      severity,
      ropRatio,
      ropPercent,
      barWidthPercent,
      stockValue,
      avgDailyUsage: forecast?.avgDailyUsage ?? null,
      daysUntilDepleted: forecast?.daysUntilDepleted ?? null,
      recommendedRestockQty: forecast?.recommendedRestockQty ?? 0,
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
  let totalEstimatedRestockCost = 0;

  const rows: PrioritizedForecastRow[] = forecasts.map((f) => {
    const ing = ingMap.get(f.ingredientId);
    const minStock = ing?.minStock ?? 0;
    const costPerUnit = ing?.costPerUnit ?? 0;
    const ropRatio = minStock > 0 ? f.currentStock / minStock : null;
    const isEmergencyRop = minStock > 0 && f.currentStock <= minStock * 0.65;
    const estimatedRestockCost = f.recommendedRestockQty * costPerUnit;

    if (f.urgency === 'critical') criticalCount += 1;
    else if (f.urgency === 'warning') warningCount += 1;
    else safeCount += 1;

    if (f.urgency !== 'safe' && f.recommendedRestockQty > 0) {
      totalEstimatedRestockCost += estimatedRestockCost;
    }

    return {
      ...f,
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
    if (a.daysUntilDepleted !== b.daysUntilDepleted) {
      return a.daysUntilDepleted - b.daysUntilDepleted;
    }
    return (a.ropRatio ?? Number.POSITIVE_INFINITY) - (b.ropRatio ?? Number.POSITIVE_INFINITY);
  });

  return {
    criticalCount,
    warningCount,
    safeCount,
    actionableCount: criticalCount + warningCount,
    totalEstimatedRestockCost,
    rows,
  };
}

export function computeMenuProfitabilitySummary(
  menuItems: MenuItem[],
  calculateMenuHPP: (recipe: RecipeItem[]) => number
): MenuProfitabilitySummary {
  const menus: MenuMarginRow[] = menuItems.map((m) => {
    const hpp = calculateMenuHPP(m.recipe);
    const grossProfit = m.price - hpp;
    const grossMarginPct = m.price > 0 ? (grossProfit / m.price) * 100 : 0;
    const hppPct = m.price > 0 ? (hpp / m.price) * 100 : 0;

    return {
      id: m.id,
      name: m.name,
      category: m.category,
      available: m.available,
      price: m.price,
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

export function computeOpnameSummary(
  opnameRecords: StockOpnameRecord[],
  ingredients: Ingredient[]
): OpnameSummary {
  const costMap = new Map(ingredients.map((i) => [i.id, i.costPerUnit]));

  let deficitCount = 0;
  let matchCount = 0;
  let surplusCount = 0;

  const groupMap = new Map<
    string,
    {
      ingredientId: string;
      ingredientName: string;
      unit: StockOpnameRecord['unit'];
      recordCount: number;
      deficitCount: number;
      matchCount: number;
      surplusCount: number;
      netDifference: number;
      totalDeficitQty: number;
      totalSurplusQty: number;
      latestDate: string;
    }
  >();

  let dateRangeStart: string | null = null;
  let dateRangeEnd: string | null = null;

  for (const rec of opnameRecords) {
    if (rec.difference < 0) deficitCount += 1;
    else if (rec.difference > 0) surplusCount += 1;
    else matchCount += 1;

    if (!dateRangeStart || rec.date < dateRangeStart) dateRangeStart = rec.date;
    if (!dateRangeEnd || rec.date > dateRangeEnd) dateRangeEnd = rec.date;

    const existing = groupMap.get(rec.ingredientId);
    if (!existing) {
      groupMap.set(rec.ingredientId, {
        ingredientId: rec.ingredientId,
        ingredientName: rec.ingredientName,
        unit: rec.unit,
        recordCount: 1,
        deficitCount: rec.difference < 0 ? 1 : 0,
        matchCount: rec.difference === 0 ? 1 : 0,
        surplusCount: rec.difference > 0 ? 1 : 0,
        netDifference: rec.difference,
        totalDeficitQty: rec.difference < 0 ? Math.abs(rec.difference) : 0,
        totalSurplusQty: rec.difference > 0 ? rec.difference : 0,
        latestDate: rec.date,
      });
    } else {
      existing.recordCount += 1;
      if (rec.difference < 0) {
        existing.deficitCount += 1;
        existing.totalDeficitQty += Math.abs(rec.difference);
      } else if (rec.difference > 0) {
        existing.surplusCount += 1;
        existing.totalSurplusQty += rec.difference;
      } else {
        existing.matchCount += 1;
      }
      existing.netDifference += rec.difference;
      if (rec.date > existing.latestDate) existing.latestDate = rec.date;
    }
  }

  let totalEstimatedDeficitValue = 0;

  const byIngredient: OpnameIngredientSummary[] = Array.from(groupMap.values())
    .map((g) => {
      const unitCost = costMap.get(g.ingredientId) ?? 0;
      const estimatedDeficitValue = g.totalDeficitQty * unitCost;
      // Positive = net deficit loss; Negative = net surplus
      const estimatedNetVarianceValue = -g.netDifference * unitCost;
      totalEstimatedDeficitValue += estimatedDeficitValue;

      return {
        ...g,
        estimatedDeficitValue,
        estimatedNetVarianceValue,
      };
    })
    .sort((a, b) => b.estimatedDeficitValue - a.estimatedDeficitValue);

  const MONTH_SHORT_ID = [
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
  ];

  const monthMap = new Map<
    string,
    {
      monthKey: string;
      recordCount: number;
      deficitCount: number;
      estimatedDeficitValue: number;
      ingMap: Map<
        string,
        {
          ingredientId: string;
          ingredientName: string;
          unit: StockOpnameRecord['unit'];
          deficitQty: number;
          estimatedValue: number;
        }
      >;
    }
  >();

  for (const rec of opnameRecords) {
    const monthKey = rec.date.slice(0, 7); // YYYY-MM
    if (!/^\d{4}-\d{2}$/.test(monthKey)) continue;

    let bucket = monthMap.get(monthKey);
    if (!bucket) {
      bucket = {
        monthKey,
        recordCount: 0,
        deficitCount: 0,
        estimatedDeficitValue: 0,
        ingMap: new Map(),
      };
      monthMap.set(monthKey, bucket);
    }

    bucket.recordCount += 1;
    if (rec.difference < 0) {
      const qty = Math.abs(rec.difference);
      const unitCost = costMap.get(rec.ingredientId) ?? 0;
      const val = qty * unitCost;
      bucket.deficitCount += 1;
      bucket.estimatedDeficitValue += val;

      const ingEntry = bucket.ingMap.get(rec.ingredientId);
      if (!ingEntry) {
        bucket.ingMap.set(rec.ingredientId, {
          ingredientId: rec.ingredientId,
          ingredientName: rec.ingredientName,
          unit: rec.unit,
          deficitQty: qty,
          estimatedValue: val,
        });
      } else {
        ingEntry.deficitQty += qty;
        ingEntry.estimatedValue += val;
      }
    }
  }

  const monthlyTrend: OpnameMonthlyBucket[] = Array.from(monthMap.values())
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey))
    .map((m) => {
      const [yr, moStr] = m.monthKey.split('-');
      const moIdx = Math.max(0, Math.min(11, Number(moStr) - 1));
      const shortMonth = MONTH_SHORT_ID[moIdx] ?? moStr;
      return {
        monthKey: m.monthKey,
        label: shortMonth,
        fullLabel: `${shortMonth} ${yr}`,
        recordCount: m.recordCount,
        deficitCount: m.deficitCount,
        estimatedDeficitValue: m.estimatedDeficitValue,
        byIngredient: Array.from(m.ingMap.values()).sort(
          (a, b) => b.estimatedValue - a.estimatedValue
        ),
      };
    });

  return {
    totalRecords: opnameRecords.length,
    deficitCount,
    matchCount,
    surplusCount,
    dateRangeStart,
    dateRangeEnd,
    totalEstimatedDeficitValue,
    byIngredient,
    monthlyTrend,
    recentRecords: opnameRecords.slice(0, 4),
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
    sampleTotalAmount += ord.totalAmount;
    sampleTotalHpp += ord.totalHPP;
    if (!newestTimestamp || ord.timestamp > newestTimestamp) {
      newestTimestamp = ord.timestamp;
    }
    if (!oldestTimestamp || ord.timestamp < oldestTimestamp) {
      oldestTimestamp = ord.timestamp;
    }
    methodAgg[ord.paymentMethod].count += 1;
    methodAgg[ord.paymentMethod].amount += ord.totalAmount;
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
