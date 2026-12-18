import { readFile, writeFile, mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { AppError } from "@/lib/api/errors";
import type { IngredientCategory } from "@/types";
import type {
  CategoryOrderGroup,
  DailyActualPoint,
  DailyForecastPoint,
  ForecastUrgency,
  HybridForecastItem,
  HybridForecastResponse,
  IngredientProcurementRule,
  ProductionCapacityMenu,
  ProductionCapacityPayload,
  RecipeReadinessItem,
  StockSimDayPoint,
  SupplierOrderGroup,
  SupplierRecord,
} from "@/types/forecast";
import {
  BASELINE_DAILY_USAGE_BY_INGREDIENT,
  BASELINE_MENUS,
  BASELINE_RECIPES,
} from "@/lib/pos-baseline";

export interface ReplenishmentPolicyFile {
  version: string;
  updated_at: string;
  warehouse_rules: {
    routine_po_days: string[];
    routine_po_time_wib: string;
    emergency_rop_ratio_threshold: number;
    shrinkage_tolerance_pct: number;
    shrinkage_high_alert_pct: number;
    default_review_period_days: number;
    dry_goods_review_period_days: number;
    perishable_shelf_life_threshold_days: number;
    max_shelf_life_coverage_ratio: number;
    default_valuation_method: "moving_average" | "fifo";
    quantile_safety_alpha: number;
  };
  suppliers: SupplierRecord[];
  ingredient_procurement: Record<string, IngredientProcurementRule>;
}

interface RawArtifactItem {
  ingredient_id: string;
  ingredient_name: string;
  category: IngredientCategory;
  unit: string;
  supplier_id: string;
  supplier_name: string;
  delivery_schedule: string;
  moq: number;
  order_step: number;
  shelf_life_days: number;
  supplier_lead_time_days: number;
  unit_cost: number;
  physical_stock: number;
  reserved_stock: number;
  available_stock: number;
  static_rop: number;
  dynamic_rop: number;
  dynamic_safety_stock: number;
  shelf_life_cap_qty: number;
  pred_next_1d_p50: number;
  pred_next_1d_p90: number;
  pred_lead_time_p50: number;
  pred_lead_time_p90: number;
  avg_daily_demand: number;
  days_until_depleted: number;
  urgency: ForecastUrgency;
  po_schedule_action: string;
  raw_order_qty?: number;
  recommended_order_qty: number;
  estimated_po_cost_rp: number;
  estimated_overstock_savings_rp: number;
  shelf_life_capped: boolean;
  overstock_risk_note?: string | null;
  rolling_7d_shrinkage_rate_pct?: number;
  lead_time_weekend_days?: number;
  lead_time_payday_days?: number;
  projected_stockout_date?: string | null;
  sku_test_wape_pct?: number | null;
  confidence_score: number;
  demand_history_21d?: Array<{
    date: string;
    actual_qty: number;
    is_weekend: number;
    is_payday: number;
  }>;
  demand_forecast_14d?: Array<{
    date: string;
    day_offset: number;
    pred_p50: number;
    pred_p90: number;
    is_weekend: number;
    is_payday: number;
  }>;
}

interface RawArtifactPayload {
  schema_version: string;
  model_version?: string;
  generated_at: string;
  forecast_reference_date: string;
  model_architecture: string;
  valuation_method_default?: "moving_average" | "fifo";
  summary: {
    hybrid_next_1d_wape_pct?: number | null;
    naive_next_1d_wape_pct?: number | null;
    hybrid_lead_time_wape_pct?: number | null;
    naive_lead_time_wape_pct?: number | null;
    hybrid_lead_time_p90_coverage_pct?: number | null;
  };
  items: RawArtifactItem[];
  production_capacity?: {
    menus?: Array<{
      menu_id: string;
      sales_mix_pct: number;
    }>;
  } | null;
}

export interface LiveIngredientSnapshot {
  id: string;
  name: string;
  category: IngredientCategory;
  unit: "gr" | "ml" | "pcs";
  physicalStock: number;
  reservedStock: number;
  reorderPoint: number;
  unitCost: number;
  shelfLifeDays: number;
  supplierLeadTimeDays: number;
}

export interface LiveMenuRecipeSnapshot {
  id: string;
  name: string;
  unitPrice: number;
  recipes: Array<{
    ingredientId: string;
    qtyRequired: number;
  }>;
}

const DEFAULT_SALES_MIX_PCT: Record<string, number> = {
  MN01: 17.94,
  MN02: 16.01,
  MN03: 11.76,
  MN04: 8.07,
  MN05: 6.64,
  MN06: 9.37,
  MN07: 9.25,
  MN08: 6.75,
  MN09: 6.01,
  MN10: 8.33,
};

function getBaselineMenusWithRecipes(): LiveMenuRecipeSnapshot[] {
  return BASELINE_MENUS.filter((m) => m.isActive).map((menu) => ({
    id: menu.id,
    name: menu.name,
    unitPrice: menu.unitPrice,
    recipes: BASELINE_RECIPES.filter((r) => r.menuId === menu.id).map((r) => ({
      ingredientId: r.ingredientId,
      qtyRequired: r.qtyRequired,
    })),
  }));
}

function allocateSharedStock(
  stockMap: Record<string, number>,
  recipesByMenu: Record<string, Array<{ ingredientId: string; qtyRequired: number }>>,
  mixWeights: Record<string, number>
): {
  firstBottleneckId: string | null;
  strictFullMenuPortions: number;
  realisticByMenu: Record<string, number>;
} {
  const menuIds = Object.keys(recipesByMenu).sort();
  if (menuIds.length === 0) {
    return { firstBottleneckId: null, strictFullMenuPortions: 0, realisticByMenu: {} };
  }

  const totalW = menuIds.reduce((s, m) => s + Math.max(0, mixWeights[m] ?? 0), 0);
  const normMix: Record<string, number> = {};
  for (const m of menuIds) {
    normMix[m] = totalW > 0 ? Math.max(0, mixWeights[m] ?? 0) / totalW : 1 / menuIds.length;
  }

  // 1. Strict full-menu limit before 1st ingredient bottleneck runs out
  const ingPerCup: Record<string, number> = {};
  for (const m of menuIds) {
    const w = normMix[m];
    for (const comp of recipesByMenu[m]) {
      ingPerCup[comp.ingredientId] = (ingPerCup[comp.ingredientId] ?? 0) + w * comp.qtyRequired;
    }
  }

  let firstBottleneckId: string | null = null;
  let minTotalCups = Number.POSITIVE_INFINITY;
  for (const iid of Object.keys(ingPerCup).sort()) {
    const req = ingPerCup[iid];
    if (req <= 0) continue;
    const limit = Math.max(0, stockMap[iid] ?? 0) / req;
    if (limit < minTotalCups) {
      minTotalCups = limit;
      firstBottleneckId = iid;
    }
  }
  const strictFullMenuPortions = Number.isFinite(minTotalCups) ? Math.floor(minTotalCups) : 0;

  // 2. Realistic cafe continuity allocation
  const rem: Record<string, number> = {};
  for (const [iid, val] of Object.entries(stockMap)) {
    rem[iid] = Math.max(0, val);
  }
  const alloc: Record<string, number> = {};
  for (const m of menuIds) alloc[m] = 0;

  const canMake = (menuId: string, qtyCups: number): boolean => {
    const comps = recipesByMenu[menuId];
    if (!comps || comps.length === 0) return false;
    return comps.every((c) => (rem[c.ingredientId] ?? 0) + 1e-9 >= c.qtyRequired * qtyCups);
  };

  let active = menuIds.filter((m) => canMake(m, 1));
  while (active.length > 0) {
    const wSum = active.reduce((s, m) => s + normMix[m], 0);
    const ingReq: Record<string, number> = {};
    for (const m of active) {
      const w = wSum > 0 ? normMix[m] / wSum : 1 / active.length;
      for (const comp of recipesByMenu[m]) {
        ingReq[comp.ingredientId] = (ingReq[comp.ingredientId] ?? 0) + w * comp.qtyRequired;
      }
    }

    let maxBatch = Number.POSITIVE_INFINITY;
    for (const [iid, req] of Object.entries(ingReq)) {
      if (req > 0) {
        maxBatch = Math.min(maxBatch, (rem[iid] ?? 0) / req);
      }
    }

    const orderByMix = [...active].sort((a, b) => {
      if (normMix[b] !== normMix[a]) return normMix[b] - normMix[a];
      return a.localeCompare(b);
    });

    let progressed = false;
    if (Number.isFinite(maxBatch) && maxBatch >= 1) {
      for (const m of orderByMix) {
        const w = wSum > 0 ? normMix[m] / wSum : 1 / active.length;
        const addQ = Math.floor(maxBatch * w);
        if (addQ > 0 && canMake(m, addQ)) {
          for (const comp of recipesByMenu[m]) {
            rem[comp.ingredientId] = Math.max(0, (rem[comp.ingredientId] ?? 0) - comp.qtyRequired * addQ);
          }
          alloc[m] += addQ;
          progressed = true;
        }
      }
    }

    if (!progressed) {
      for (const m of orderByMix) {
        if (canMake(m, 1)) {
          for (const comp of recipesByMenu[m]) {
            rem[comp.ingredientId] = Math.max(0, (rem[comp.ingredientId] ?? 0) - comp.qtyRequired);
          }
          alloc[m] += 1;
          progressed = true;
        }
      }
    }

    if (!progressed) break;
    active = active.filter((m) => canMake(m, 1));
  }

  return {
    firstBottleneckId,
    strictFullMenuPortions,
    realisticByMenu: alloc,
  };
}

export function buildProductionCapacity(
  items: HybridForecastItem[],
  menusInput: LiveMenuRecipeSnapshot[],
  artifact: RawArtifactPayload | null
): ProductionCapacityPayload | null {
  const validMenus = menusInput.filter((m) => m.recipes.length > 0);
  if (validMenus.length === 0 || items.length === 0) return null;

  const ingMap = new Map(items.map((it) => [it.ingredientId, it]));
  const artifactMix = new Map(
    (artifact?.production_capacity?.menus ?? []).map((m) => [m.menu_id, m.sales_mix_pct])
  );

  const rawMix: Record<string, number> = {};
  const recipesByMenu: Record<string, Array<{ ingredientId: string; qtyRequired: number }>> = {};
  for (const menu of validMenus) {
    recipesByMenu[menu.id] = menu.recipes.map((r) => ({
      ingredientId: r.ingredientId,
      qtyRequired: Math.max(1e-6, Number(r.qtyRequired)),
    }));
    rawMix[menu.id] = artifactMix.get(menu.id) ?? DEFAULT_SALES_MIX_PCT[menu.id] ?? 10;
  }

  const totalRawMix = Object.values(rawMix).reduce((s, v) => s + v, 0);
  const normMixPct: Record<string, number> = {};
  for (const m of validMenus) {
    normMixPct[m.id] = totalRawMix > 0 ? (rawMix[m.id] / totalRawMix) * 100 : 100 / validMenus.length;
  }

  const availStockMap: Record<string, number> = {};
  const postStockMap: Record<string, number> = {};
  for (const it of items) {
    availStockMap[it.ingredientId] = it.availableStock;
    postStockMap[it.ingredientId] = it.availableStock + Math.max(0, it.recommendedRestockQty);
  }

  const curAlloc = allocateSharedStock(availStockMap, recipesByMenu, normMixPct);
  const postAlloc = allocateSharedStock(postStockMap, recipesByMenu, normMixPct);

  const menusOut: ProductionCapacityMenu[] = validMenus.map((menu) => {
    const comps = recipesByMenu[menu.id];
    const hpp = comps.reduce((sum, c) => {
      const ing = ingMap.get(c.ingredientId);
      return sum + c.qtyRequired * (ing?.unitCost ?? 0);
    }, 0);
    const grossMarginPct =
      menu.unitPrice > 0 ? Number((((menu.unitPrice - hpp) / menu.unitPrice) * 100).toFixed(1)) : 0;

    const readiness: RecipeReadinessItem[] = comps
      .map((c) => {
        const ing = ingMap.get(c.ingredientId);
        const avail = ing?.availableStock ?? 0;
        const unitCost = ing?.unitCost ?? 0;
        const supported = Math.floor(avail / c.qtyRequired);
        return {
          ingredientId: c.ingredientId,
          ingredientName: ing?.ingredientName ?? c.ingredientId,
          qtyRequired: Number(c.qtyRequired.toFixed(3)),
          unit: ing?.unit ?? "pcs",
          availableStock: Number(avail.toFixed(2)),
          supportedPortions: supported,
          isBottleneck: false,
          costContributionRp: Number((c.qtyRequired * unitCost).toFixed(2)),
        };
      })
      .sort((a, b) =>
        a.supportedPortions !== b.supportedPortions
          ? a.supportedPortions - b.supportedPortions
          : a.ingredientId.localeCompare(b.ingredientId)
      );

    readiness[0].isBottleneck = true;
    const maxIndep = readiness[0].supportedPortions;
    const postMaxIndep = comps.reduce((minP, c) => {
      const postAvail = postStockMap[c.ingredientId] ?? 0;
      return Math.min(minP, Math.floor(postAvail / c.qtyRequired));
    }, Number.POSITIVE_INFINITY);

    return {
      menuId: menu.id,
      menuName: menu.name,
      unitPrice: Number(menu.unitPrice.toFixed(2)),
      hppPerUnit: Number(hpp.toFixed(2)),
      grossMarginPct,
      salesMixPct: Number(normMixPct[menu.id].toFixed(2)),
      maxIndependentPortions: maxIndep,
      bottleneckIngredientId: readiness[0].ingredientId,
      bottleneckIngredientName: readiness[0].ingredientName,
      realisticSharedPortions: curAlloc.realisticByMenu[menu.id] ?? 0,
      postRestockMaxPortions: Number.isFinite(postMaxIndep) ? postMaxIndep : 0,
      postRestockSharedPortions: postAlloc.realisticByMenu[menu.id] ?? 0,
      recipeReadiness: readiness,
    };
  });

  menusOut.sort((a, b) => {
    if (a.maxIndependentPortions !== b.maxIndependentPortions) {
      return a.maxIndependentPortions - b.maxIndependentPortions;
    }
    if (a.realisticSharedPortions !== b.realisticSharedPortions) {
      return a.realisticSharedPortions - b.realisticSharedPortions;
    }
    return a.menuId.localeCompare(b.menuId);
  });

  const totCurPortions = menusOut.reduce((s, m) => s + m.realisticSharedPortions, 0);
  const totCurHpp = Number(
    menusOut.reduce((s, m) => s + m.realisticSharedPortions * m.hppPerUnit, 0).toFixed(2)
  );
  const totCurRev = Number(
    menusOut.reduce((s, m) => s + m.realisticSharedPortions * m.unitPrice, 0).toFixed(2)
  );

  const totPostPortions = menusOut.reduce((s, m) => s + m.postRestockSharedPortions, 0);
  const totPostHpp = Number(
    menusOut.reduce((s, m) => s + m.postRestockSharedPortions * m.hppPerUnit, 0).toFixed(2)
  );
  const totPostRev = Number(
    menusOut.reduce((s, m) => s + m.postRestockSharedPortions * m.unitPrice, 0).toFixed(2)
  );

  const mostConstrained = menusOut[0];
  const firstBnName = curAlloc.firstBottleneckId
    ? (ingMap.get(curAlloc.firstBottleneckId)?.ingredientName ?? curAlloc.firstBottleneckId)
    : "-";
  const postFirstBnName = postAlloc.firstBottleneckId
    ? (ingMap.get(postAlloc.firstBottleneckId)?.ingredientName ?? postAlloc.firstBottleneckId)
    : "-";

  return {
    summary: {
      totalMenus: menusOut.length,
      totalRealisticPortionsCurrent: totCurPortions,
      strictFullMenuPortionsCurrent: curAlloc.strictFullMenuPortions,
      firstBottleneckIngredientId: curAlloc.firstBottleneckId,
      firstBottleneckIngredientName: firstBnName,
      totalHppCurrentRp: totCurHpp,
      totalPotentialRevenueCurrentRp: totCurRev,
      totalGrossProfitCurrentRp: Number((totCurRev - totCurHpp).toFixed(2)),
      totalRealisticPortionsPostRestock: totPostPortions,
      strictFullMenuPortionsPostRestock: postAlloc.strictFullMenuPortions,
      additionalPortionsAfterRestock: Math.max(0, totPostPortions - totCurPortions),
      postRestockFirstBottleneckName: postFirstBnName,
      totalHppPostRestockRp: totPostHpp,
      totalPotentialRevenuePostRestockRp: totPostRev,
      additionalRevenueAfterRestockRp: Number(Math.max(0, totPostRev - totCurRev).toFixed(2)),
      mostConstrainedMenuName: mostConstrained?.menuName ?? "-",
      mostConstrainedMaxPortions: mostConstrained?.maxIndependentPortions ?? 0,
      mostConstrainedBottleneckName: mostConstrained?.bottleneckIngredientName ?? "-",
    },
    menus: menusOut,
  };
}

const POLICY_FILE_PATH = path.join(
  process.cwd(),
  "ai-service",
  "config",
  "replenishment_policy.json"
);
const LATEST_ARTIFACT_PATH = path.join(
  process.cwd(),
  "ai-service",
  "artifacts",
  "latest_replenishment_output.json"
);

const DEFAULT_POLICY: ReplenishmentPolicyFile = {
  version: "1.0.0",
  updated_at: new Date().toISOString(),
  warehouse_rules: {
    routine_po_days: ["Monday", "Thursday"],
    routine_po_time_wib: "07:15",
    emergency_rop_ratio_threshold: 0.65,
    shrinkage_tolerance_pct: 2.5,
    shrinkage_high_alert_pct: 3.5,
    default_review_period_days: 4,
    dry_goods_review_period_days: 7,
    perishable_shelf_life_threshold_days: 30,
    max_shelf_life_coverage_ratio: 0.7,
    default_valuation_method: "moving_average",
    quantile_safety_alpha: 0.9,
  },
  suppliers: [],
  ingredient_procurement: {},
};

export async function readPolicyFile(): Promise<ReplenishmentPolicyFile> {
  try {
    const raw = await readFile(POLICY_FILE_PATH, "utf-8");
    return JSON.parse(raw) as ReplenishmentPolicyFile;
  } catch {
    return DEFAULT_POLICY;
  }
}

/**
 * Strict read used before mutating `replenishment_policy.json` so a transient
 * parse/IO failure never overwrites existing suppliers with empty `DEFAULT_POLICY`.
 */
export async function readPolicyFileStrict(): Promise<ReplenishmentPolicyFile> {
  const raw = await readFile(POLICY_FILE_PATH, "utf-8");
  return JSON.parse(raw) as ReplenishmentPolicyFile;
}

let policyWriteQueue: Promise<void> = Promise.resolve();

export async function withPolicyWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const previous = policyWriteQueue;
  let release!: () => void;
  policyWriteQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function writePolicyFile(
  policy: ReplenishmentPolicyFile
): Promise<ReplenishmentPolicyFile> {
  const next: ReplenishmentPolicyFile = {
    ...policy,
    updated_at: new Date().toISOString(),
  };
  let tmpPath: string | null = null;
  try {
    const dir = path.dirname(POLICY_FILE_PATH);
    await mkdir(dir, { recursive: true });
    tmpPath = `${POLICY_FILE_PATH}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    await writeFile(tmpPath, JSON.stringify(next, null, 2) + "\n", "utf-8");
    await rename(tmpPath, POLICY_FILE_PATH);
    return next;
  } catch (err) {
    if (tmpPath) {
      await unlink(tmpPath).catch(() => undefined);
    }
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    if (code === "EROFS" || code === "EACCES" || code === "EPERM") {
      throw new AppError(
        "AI_SERVICE_UNAVAILABLE",
        "Konfigurasi pemasok tidak dapat disimpan karena filesystem server bersifat read-only.",
        503
      );
    }
    throw err;
  }
}

export async function readLatestArtifact(): Promise<RawArtifactPayload | null> {
  try {
    const raw = await readFile(LATEST_ARTIFACT_PATH, "utf-8");
    return JSON.parse(raw) as RawArtifactPayload;
  } catch {
    return null;
  }
}

function normalizeUiUnit(unit: string): "gr" | "ml" | "pcs" {
  const lower = unit.trim().toLowerCase();
  if (lower === "gram" || lower === "gr" || lower === "g") return "gr";
  if (lower === "ml") return "ml";
  return "pcs";
}

function roundToMoqAndStep(rawQty: number, moq: number, step: number): number {
  if (rawQty <= 0) return 0;
  const safeStep = Math.max(1, step);
  const safeMoq = Math.max(safeStep, moq);
  if (rawQty <= safeMoq) return safeMoq;
  return Math.ceil(rawQty / safeStep) * safeStep;
}

const URGENCY_RANK: Record<ForecastUrgency, number> = {
  emergency: 0,
  critical: 1,
  warning: 2,
  safe: 3,
};

export function buildHybridForecastResponse(
  liveIngredients: LiveIngredientSnapshot[],
  artifact: RawArtifactPayload | null,
  policy: ReplenishmentPolicyFile,
  sourceMode: HybridForecastResponse["sourceMode"],
  liveMenus?: LiveMenuRecipeSnapshot[]
): HybridForecastResponse {
  const supplierMap = new Map(policy.suppliers.map((s) => [s.supplier_id, s]));
  const artifactMap = new Map(
    (artifact?.items ?? []).map((item) => [item.ingredient_id, item])
  );
  const rules = policy.warehouse_rules;
  const emergencyRatio = rules.emergency_rop_ratio_threshold ?? 0.65;
  const maxSlRatio = rules.max_shelf_life_coverage_ratio ?? 0.7;
  const wibTodayStr = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const rawRefDate = artifact?.forecast_reference_date;
  const refDateStr =
    typeof rawRefDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawRefDate)
      ? rawRefDate
      : wibTodayStr;

  const items: HybridForecastItem[] = liveIngredients.map((ing) => {
    const art = artifactMap.get(ing.id);
    const proc = policy.ingredient_procurement[ing.id];
    const category = (proc?.category ?? art?.category ?? ing.category ?? "other") as IngredientCategory;
    const supplierId = proc?.supplier_id ?? art?.supplier_id ?? "SUP_UNASSIGNED";
    const sup = supplierMap.get(supplierId);
    const supplierName = sup?.supplier_name ?? art?.supplier_name ?? "Roastery Pusat / Umum";
    const deliverySchedule =
      sup?.delivery_schedule ?? art?.delivery_schedule ?? "Senin & Kamis 07:15 WIB";
    const moq = proc?.moq ?? art?.moq ?? 100;
    const orderStep = proc?.order_step ?? art?.order_step ?? 50;
    const reviewDays = proc?.review_period_days ?? (ing.shelfLifeDays <= 30 ? 4 : 7);
    const maxCoverageDays = proc?.max_coverage_days ?? (ing.shelfLifeDays <= 30 ? 9 : 21);

    const physicalStock = Number.isFinite(Number(ing.physicalStock)) ? Number(ing.physicalStock) : 0;
    const reservedStock = Number.isFinite(Number(ing.reservedStock)) ? Number(ing.reservedStock) : 0;
    const availableStock = Math.max(0, Number((physicalStock - reservedStock).toFixed(2)));
    const staticRop = Number.isFinite(Number(ing.reorderPoint)) ? Math.max(0, Number(ing.reorderPoint)) : 0;
    const unitCost = Number.isFinite(Number(ing.unitCost)) ? Math.max(0, Number(ing.unitCost)) : 0;
    const leadTimeDays = Number.isFinite(ing.supplierLeadTimeDays) ? Math.max(1, ing.supplierLeadTimeDays) : 1;
    const shelfLifeDays = Number.isFinite(ing.shelfLifeDays) ? Math.max(1, ing.shelfLifeDays) : 1;

    // Use Hybrid Model predictions if available, otherwise fallback to baseline usage
    const fallbackDaily = BASELINE_DAILY_USAGE_BY_INGREDIENT[ing.id] ?? Math.max(10, staticRop / 5);
    const rawDaily = art?.avg_daily_demand;
    const avgDailyUsage = Number(
      Math.max(0, rawDaily !== undefined && Number.isFinite(rawDaily) ? rawDaily : fallbackDaily).toFixed(2)
    );
    const predNext1dP50 = Number(
      Math.max(0, art?.pred_next_1d_p50 ?? avgDailyUsage).toFixed(2)
    );
    const predLeadTimeP50 = Number(
      Math.max(0, art?.pred_lead_time_p50 ?? avgDailyUsage * leadTimeDays).toFixed(2)
    );
    const predLeadTimeP90 = Number(
      Math.max(0, art?.pred_lead_time_p90 ?? predLeadTimeP50 * 1.2).toFixed(2)
    );
    const dynamicSafetyStock = Number(
      Math.max(0, art?.dynamic_safety_stock ?? Math.max(0, predLeadTimeP90 - predLeadTimeP50)).toFixed(2)
    );
    const dynamicRop = Number(
      Math.max(0, art?.dynamic_rop ?? predLeadTimeP50 + dynamicSafetyStock).toFixed(2)
    );

    const daysUntilDepleted = Number(
      (availableStock / Math.max(avgDailyUsage, 0.01)).toFixed(1)
    );
    const maxSafeDays = Math.min(shelfLifeDays * maxSlRatio, maxCoverageDays);
    const shelfLifeCapQty = maxSafeDays * avgDailyUsage;
    const effectiveEmergencyRop = dynamicRop > 0 ? dynamicRop : staticRop;

    let urgency: ForecastUrgency = "safe";
    let poScheduleAction = "Stok Aman — Pantau Harian";
    if (
      availableStock <= 0 ||
      availableStock <= effectiveEmergencyRop * emergencyRatio ||
      daysUntilDepleted <= leadTimeDays
    ) {
      urgency = "emergency";
      poScheduleAction = "Emergency Restock Segera (Sabtu/Minggu / Express)";
    } else if (availableStock <= dynamicRop || availableStock <= staticRop) {
      urgency = "critical";
      poScheduleAction = "Wajib Masuk PO Rutin Terdekat (Senin/Kamis 07:15)";
    } else if (daysUntilDepleted <= leadTimeDays + reviewDays) {
      urgency = "warning";
      poScheduleAction = "Jadwalkan di PO Rutin Berikutnya";
    }

    let recommendedRestockQty = 0;
    let rawOrderQty = 0;
    let shelfLifeCapped = false;
    let overstockRiskNote: string | null = null;

    if (urgency !== "safe") {
      let targetOrderUpTo = Math.min(
        predLeadTimeP50 + avgDailyUsage * reviewDays + dynamicSafetyStock,
        shelfLifeCapQty
      );
      targetOrderUpTo = Math.max(targetOrderUpTo, Math.min(dynamicRop, shelfLifeCapQty));
      rawOrderQty = Math.max(0, targetOrderUpTo - availableStock);
      if (rawOrderQty <= 0 && (urgency === "emergency" || urgency === "critical")) {
        const ropFallbackTarget =
          staticRop > 0 ? Math.max(staticRop * 1.5, staticRop + 1) : 0;
        rawOrderQty = Math.max(
          0,
          predLeadTimeP50 + avgDailyUsage * reviewDays - availableStock,
          ropFallbackTarget - availableStock
        );
        if (rawOrderQty <= 0 && availableStock <= 0) {
          rawOrderQty = 1;
        }
      }

      const roundedQty = roundToMoqAndStep(rawOrderQty, moq, orderStep);
      const expectedOnArrival = Math.max(0, availableStock - predLeadTimeP50);
      const postArrivalStock = expectedOnArrival + roundedQty;
      const perishableThreshold = rules.perishable_shelf_life_threshold_days ?? 30;

      if (roundedQty <= 0) {
        recommendedRestockQty = 0;
      } else if (shelfLifeDays <= perishableThreshold && postArrivalStock > shelfLifeCapQty) {
        const maxSafeOrder = Math.max(0, shelfLifeCapQty - expectedOnArrival);
        if (maxSafeOrder >= moq) {
          recommendedRestockQty = Math.max(
            moq,
            Math.floor(maxSafeOrder / Math.max(1, orderStep)) * Math.max(1, orderStep)
          );
          shelfLifeCapped = true;
          overstockRiskNote = `Dibatasi Shelf-Life Cap (${maxSafeDays.toFixed(1)} hari) agar bahan umur simpan ${shelfLifeDays} hari tidak basi.`;
        } else {
          recommendedRestockQty = moq;
          overstockRiskNote = `MOQ pemasok (${moq.toLocaleString("id-ID")} ${ing.unit}) mendekati batas aman umur simpan ${shelfLifeDays} hari — terapkan rotasi FEFO ketat.`;
        }
      } else {
        recommendedRestockQty = roundedQty;
      }
    }

    const estimatedPoCostRp = Math.round(recommendedRestockQty * unitCost);
    const estimatedOverstockSavingsRp = Math.round(recommendedRestockQty * 0.35 * unitCost);
    const rolling7dShrinkageRatePct = Number((art?.rolling_7d_shrinkage_rate_pct ?? 0).toFixed(2));
    const shrinkTol = rules.shrinkage_tolerance_pct ?? 2.5;
    const shrinkMultiplier = 1 + Math.min(Math.max(0, rolling7dShrinkageRatePct), shrinkTol) / 100;

    // Continuous 21d actual history + 14d calendar-aware Hybrid forecast series (WIB date)
    const demandHistory21d: DailyActualPoint[] = (art?.demand_history_21d ?? []).map((p) => ({
      date: p.date,
      actualQty: Number(p.actual_qty),
      isWeekend: Boolean(p.is_weekend),
      isPayday: Boolean(p.is_payday),
    }));

    const hasArtifactForecastSeries = Boolean(
      art?.demand_forecast_14d && art.demand_forecast_14d.length > 0
    );
    const demandForecast14d: DailyForecastPoint[] =
      hasArtifactForecastSeries
        ? art!.demand_forecast_14d!.map((p) => ({
            date: p.date,
            dayOffset: p.day_offset,
            predP50: Number(p.pred_p50),
            predP90: Number(p.pred_p90),
            isWeekend: Boolean(p.is_weekend),
            isPayday: Boolean(p.is_payday),
          }))
        : Array.from({ length: 14 }, (_, idx) => {
            const d = new Date(`${refDateStr}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() + idx + 1);
            const dow = d.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
            const dom = d.getUTCDate();
            const isWeekend = dow === 0 || dow === 5 || dow === 6;
            const isPayday = dom >= 25 || dom <= 5;
            const mult =
              isWeekend && isPayday ? 1.38 : isWeekend ? 1.16 : isPayday ? 0.9 : 0.77;
            const p50 = Number((avgDailyUsage * mult).toFixed(1));
            return {
              date: d.toISOString().slice(0, 10),
              dayOffset: idx + 1,
              predP50: p50,
              predP90: Number((p50 * 1.24).toFixed(1)),
              isWeekend,
              isPayday,
            };
          });

    // Live calendar-aware 14-day stock simulation using live availableStock & recommendedRestockQty
    const refDt = new Date(`${refDateStr}T00:00:00Z`);
    const refDow = refDt.getUTCDay();
    const refDom = refDt.getUTCDate();
    const stockSimulation14d: StockSimDayPoint[] = [
      {
        dayOffset: 0,
        date: refDateStr,
        isWeekend: refDow === 0 || refDow === 5 || refDow === 6,
        isPayday: refDom >= 25 || refDom <= 5,
        stockNoOrderP50: Number(availableStock.toFixed(1)),
        stockWithOrderP50: Number(availableStock.toFixed(1)),
        stockWithOrderP90: Number(availableStock.toFixed(1)),
      },
    ];
    let simNoP50 = availableStock;
    let simWithP50 = availableStock;
    let simWithP90 = availableStock;
    let projectedStockoutDate: string | null = null;
    // Apply shrinkage multiplier only on raw ML forecast series (fallback avgDailyUsage already includes shrinkage)
    const effectiveSimShrinkMult = hasArtifactForecastSeries ? shrinkMultiplier : 1;

    for (const pt of demandForecast14d) {
      const demP50 = pt.predP50 * effectiveSimShrinkMult;
      const demP90 = pt.predP90 * effectiveSimShrinkMult;
      simNoP50 = Math.max(0, simNoP50 - demP50);
      if (simNoP50 <= 0 && projectedStockoutDate === null) {
        projectedStockoutDate = pt.date;
      }
      simWithP50 = Math.max(0, simWithP50 - demP50);
      simWithP90 = Math.max(0, simWithP90 - demP90);
      if (pt.dayOffset === leadTimeDays && recommendedRestockQty > 0) {
        simWithP50 += recommendedRestockQty;
        simWithP90 += recommendedRestockQty;
      }
      stockSimulation14d.push({
        dayOffset: pt.dayOffset,
        date: pt.date,
        isWeekend: pt.isWeekend,
        isPayday: pt.isPayday,
        stockNoOrderP50: Number(simNoP50.toFixed(1)),
        stockWithOrderP50: Number(simWithP50.toFixed(1)),
        stockWithOrderP90: Number(simWithP90.toFixed(1)),
      });
    }

    const ltSlice = demandForecast14d.slice(0, Math.max(1, leadTimeDays));
    const leadTimeWeekendDays = ltSlice.filter((d) => d.isWeekend).length;
    const leadTimePaydayDays = ltSlice.filter((d) => d.isPayday).length;

    return {
      ingredientId: ing.id,
      ingredientName: ing.name,
      category,
      currentStock: physicalStock,
      reservedStock,
      availableStock,
      unit: normalizeUiUnit(ing.unit),
      avgDailyUsage,
      predNext1dP50,
      predLeadTimeP50,
      predLeadTimeP90,
      staticRop,
      dynamicRop,
      dynamicSafetyStock,
      shelfLifeCapQty: Number(shelfLifeCapQty.toFixed(2)),
      shelfLifeDays,
      supplierLeadTimeDays: leadTimeDays,
      reviewPeriodDays: reviewDays,
      reviewPeriodDemand: Number((avgDailyUsage * reviewDays).toFixed(2)),
      rawOrderQty: Number(rawOrderQty.toFixed(2)),
      daysUntilDepleted,
      recommendedRestockQty,
      moq,
      orderStep,
      unitCost,
      estimatedPoCostRp,
      estimatedOverstockSavingsRp,
      supplierId,
      supplierName,
      deliverySchedule,
      poScheduleAction,
      shelfLifeCapped,
      overstockRiskNote,
      rolling7dShrinkageRatePct,
      leadTimeWeekendDays,
      leadTimePaydayDays,
      projectedStockoutDate,
      skuTestWapePct: art?.sku_test_wape_pct ?? null,
      urgency,
      confidenceScore: art?.confidence_score ?? 0,
      demandHistory21d,
      demandForecast14d,
      stockSimulation14d,
    };
  });

  items.sort((a, b) => {
    const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    return rankDiff !== 0 ? rankDiff : a.daysUntilDepleted - b.daysUntilDepleted;
  });

  // Group by category
  const catNames = [...new Set(items.map((i) => i.category))].sort();
  const byCategory: CategoryOrderGroup[] = catNames.map((cat) => {
    const catItems = items.filter((i) => i.category === cat);
    return {
      category: cat,
      ingredientCount: catItems.length,
      urgentCount: catItems.filter((i) => i.urgency === "emergency" || i.urgency === "critical").length,
      warningCount: catItems.filter((i) => i.urgency === "warning").length,
      safeCount: catItems.filter((i) => i.urgency === "safe").length,
      totalEstimatedPoCostRp: catItems.reduce((s, i) => s + i.estimatedPoCostRp, 0),
      items: catItems,
    };
  });

  // Group by supplier
  const supIds = [...new Set(items.map((i) => i.supplierId))].sort();
  const bySupplier: SupplierOrderGroup[] = supIds.map((sid) => {
    const supItems = items.filter((i) => i.supplierId === sid);
    const orderItems = supItems.filter((i) => i.recommendedRestockQty > 0);
    const supName = supItems[0]?.supplierName ?? sid;
    const schedule = supItems[0]?.deliverySchedule ?? "Senin & Kamis 07:15 WIB";
    const totalPo = orderItems.reduce((s, i) => s + i.estimatedPoCostRp, 0);

    const lines = [
      `*PURCHASE ORDER — ${supName.toUpperCase()}*`,
      "Outlet: BeskaBean Coffee Roastery Cabang UPN Veteran Jakarta",
      `Jadwal Kirim: ${schedule}`,
      "",
    ];
    if (orderItems.length > 0) {
      for (const it of orderItems) {
        lines.push(
          `• [${it.urgency.toUpperCase()}] *${it.ingredientName}* (${it.category}): ${it.recommendedRestockQty.toLocaleString("id-ID")} ${it.unit} (Est. Rp ${it.estimatedPoCostRp.toLocaleString("id-ID")} | Sisa ~${it.daysUntilDepleted} hari)`
        );
      }
      lines.push("", `*Total Estimasi PO:* Rp ${totalPo.toLocaleString("id-ID")}`);
    } else {
      lines.push("Belum ada kebutuhan order mendesak saat ini.");
    }

    return {
      supplierId: sid,
      supplierName: supName,
      deliverySchedule: schedule,
      ingredientCount: supItems.length,
      orderItemCount: orderItems.length,
      urgentCount: supItems.filter((i) => i.urgency === "emergency" || i.urgency === "critical").length,
      totalEstimatedPoCostRp: totalPo,
      whatsappDraft: lines.join("\n"),
      items: supItems,
    };
  });

  return {
    schemaVersion: artifact?.schema_version ?? "1.0.0",
    modelVersion: artifact?.model_version ?? "baseline-fallback",
    modelArchitecture:
      artifact?.model_architecture ??
      "Hybrid (Per-SKU Holt-Winters + RidgeCV TS & Global Panel XGBoost P50/P90)",
    generatedAt: new Date().toISOString(),
    forecastReferenceDate: refDateStr,
    sourceMode,
    valuationMethodDefault: rules.default_valuation_method ?? "moving_average",
    summary: {
      totalIngredients: items.length,
      emergencyCount: items.filter((i) => i.urgency === "emergency").length,
      criticalCount: items.filter((i) => i.urgency === "critical").length,
      warningCount: items.filter((i) => i.urgency === "warning").length,
      safeCount: items.filter((i) => i.urgency === "safe").length,
      totalEstimatedPoCostRp: items.reduce((s, i) => s + i.estimatedPoCostRp, 0),
      estimatedOverstockSavingsRp: items.reduce((s, i) => s + i.estimatedOverstockSavingsRp, 0),
      hybridNext1dWapePct: artifact?.summary?.hybrid_next_1d_wape_pct ?? null,
      naiveNext1dWapePct: artifact?.summary?.naive_next_1d_wape_pct ?? null,
      hybridLeadTimeWapePct: artifact?.summary?.hybrid_lead_time_wape_pct ?? null,
      naiveLeadTimeWapePct: artifact?.summary?.naive_lead_time_wape_pct ?? null,
      hybridLeadTimeP90CoveragePct: artifact?.summary?.hybrid_lead_time_p90_coverage_pct ?? null,
    },
    items,
    byCategory,
    bySupplier,
    suppliers: policy.suppliers,
    ingredientProcurement: policy.ingredient_procurement,
    productionCapacity: buildProductionCapacity(
      items,
      liveMenus && liveMenus.length > 0 ? liveMenus : getBaselineMenusWithRecipes(),
      artifact
    ),
  };
}
