import type { IngredientCategory } from "@/types";

export type ForecastUrgency = "safe" | "warning" | "critical" | "emergency";

export interface DailyActualPoint {
  date: string;
  actualQty: number;
  isWeekend: boolean;
  isPayday: boolean;
}

export interface DailyForecastPoint {
  date: string;
  dayOffset: number;
  predP50: number;
  predP90: number;
  isWeekend: boolean;
  isPayday: boolean;
}

export interface StockSimDayPoint {
  dayOffset: number;
  date: string;
  isWeekend: boolean;
  isPayday: boolean;
  stockNoOrderP50: number;
  stockWithOrderP50: number;
  stockWithOrderP90: number;
}

export interface HybridForecastItem {
  ingredientId: string;
  ingredientName: string;
  category: IngredientCategory;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  unit: "gr" | "ml" | "pcs";
  avgDailyUsage: number;
  predNext1dP50: number;
  predLeadTimeP50: number;
  predLeadTimeP90: number;
  staticRop: number;
  dynamicRop: number;
  dynamicSafetyStock: number;
  shelfLifeCapQty: number;
  shelfLifeDays: number;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  reviewPeriodDemand: number;
  rawOrderQty: number;
  daysUntilDepleted: number;
  recommendedRestockQty: number;
  moq: number;
  orderStep: number;
  unitCost: number;
  estimatedPoCostRp: number;
  estimatedOverstockSavingsRp: number;
  supplierId: string;
  supplierName: string;
  deliverySchedule: string;
  poScheduleAction: string;
  shelfLifeCapped: boolean;
  overstockRiskNote?: string | null;
  rolling7dShrinkageRatePct: number;
  leadTimeWeekendDays: number;
  leadTimePaydayDays: number;
  projectedStockoutDate: string | null;
  skuTestWapePct?: number | null;
  urgency: ForecastUrgency;
  confidenceScore: number;
  demandHistory21d: DailyActualPoint[];
  demandForecast14d: DailyForecastPoint[];
  stockSimulation14d: StockSimDayPoint[];
}

export interface SupplierRecord {
  supplier_id: string;
  supplier_name: string;
  category_focus: IngredientCategory[];
  lead_time_days: number;
  delivery_schedule: string;
  contact_pic: string;
  contact_phone: string;
  notes: string;
}

export interface IngredientProcurementRule {
  category: IngredientCategory;
  supplier_id: string;
  moq: number;
  order_step: number;
  review_period_days: number;
  max_coverage_days: number;
}

export interface SupplierOrderGroup {
  supplierId: string;
  supplierName: string;
  deliverySchedule: string;
  ingredientCount: number;
  orderItemCount: number;
  urgentCount: number;
  totalEstimatedPoCostRp: number;
  whatsappDraft: string;
  items: HybridForecastItem[];
}

export interface CategoryOrderGroup {
  category: IngredientCategory;
  ingredientCount: number;
  urgentCount: number;
  warningCount: number;
  safeCount: number;
  totalEstimatedPoCostRp: number;
  items: HybridForecastItem[];
}

export interface HybridForecastSummary {
  totalIngredients: number;
  emergencyCount: number;
  criticalCount: number;
  warningCount: number;
  safeCount: number;
  totalEstimatedPoCostRp: number;
  estimatedOverstockSavingsRp: number;
  hybridNext1dWapePct: number | null;
  naiveNext1dWapePct: number | null;
  hybridLeadTimeWapePct: number | null;
  naiveLeadTimeWapePct: number | null;
  hybridLeadTimeP90CoveragePct: number | null;
}

export interface RecipeReadinessItem {
  ingredientId: string;
  ingredientName: string;
  qtyRequired: number;
  unit: "gr" | "ml" | "pcs";
  availableStock: number;
  supportedPortions: number;
  isBottleneck: boolean;
  costContributionRp: number;
}

export interface ProductionCapacityMenu {
  menuId: string;
  menuName: string;
  unitPrice: number;
  hppPerUnit: number;
  grossMarginPct: number;
  salesMixPct: number;
  maxIndependentPortions: number;
  bottleneckIngredientId: string;
  bottleneckIngredientName: string;
  realisticSharedPortions: number;
  postRestockMaxPortions: number;
  postRestockSharedPortions: number;
  recipeReadiness: RecipeReadinessItem[];
}

export interface ProductionCapacitySummary {
  totalMenus: number;
  totalRealisticPortionsCurrent: number;
  strictFullMenuPortionsCurrent: number;
  firstBottleneckIngredientId: string | null;
  firstBottleneckIngredientName: string;
  totalHppCurrentRp: number;
  totalPotentialRevenueCurrentRp: number;
  totalGrossProfitCurrentRp: number;
  totalRealisticPortionsPostRestock: number;
  strictFullMenuPortionsPostRestock: number;
  additionalPortionsAfterRestock: number;
  postRestockFirstBottleneckName: string;
  totalHppPostRestockRp: number;
  totalPotentialRevenuePostRestockRp: number;
  additionalRevenueAfterRestockRp: number;
  mostConstrainedMenuName: string;
  mostConstrainedMaxPortions: number;
  mostConstrainedBottleneckName: string;
}

export interface ProductionCapacityPayload {
  summary: ProductionCapacitySummary;
  menus: ProductionCapacityMenu[];
}

export interface HybridForecastResponse {
  schemaVersion: string;
  modelVersion: string;
  modelArchitecture: string;
  generatedAt: string;
  forecastReferenceDate: string;
  sourceMode: "ai_service_http" | "hybrid_artifact_live_db" | "fallback_baseline";
  valuationMethodDefault: "moving_average" | "fifo";
  summary: HybridForecastSummary;
  items: HybridForecastItem[];
  byCategory: CategoryOrderGroup[];
  bySupplier: SupplierOrderGroup[];
  suppliers: SupplierRecord[];
  ingredientProcurement: Record<string, IngredientProcurementRule>;
  productionCapacity: ProductionCapacityPayload | null;
}
