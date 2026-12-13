import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type {
  AIForecastItem,
  CategoryOrderGroup,
  ForecastUrgency,
  HybridForecastResponse,
  IngredientCategory,
  IngredientProcurementRule,
  SupplierOrderGroup,
  SupplierRecord,
} from "@/types";
import { BASELINE_DAILY_USAGE_BY_INGREDIENT } from "@/lib/pos-baseline";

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
  recommended_order_qty: number;
  estimated_po_cost_rp: number;
  estimated_overstock_savings_rp: number;
  shelf_life_capped: boolean;
  overstock_risk_note?: string | null;
  sku_test_wape_pct?: number | null;
  confidence_score: number;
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

export async function writePolicyFile(
  policy: ReplenishmentPolicyFile
): Promise<ReplenishmentPolicyFile> {
  const next: ReplenishmentPolicyFile = {
    ...policy,
    updated_at: new Date().toISOString(),
  };
  await mkdir(path.dirname(POLICY_FILE_PATH), { recursive: true });
  await writeFile(POLICY_FILE_PATH, JSON.stringify(next, null, 2) + "\n", "utf-8");
  return next;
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
  sourceMode: HybridForecastResponse["sourceMode"]
): HybridForecastResponse {
  const supplierMap = new Map(policy.suppliers.map((s) => [s.supplier_id, s]));
  const artifactMap = new Map(
    (artifact?.items ?? []).map((item) => [item.ingredient_id, item])
  );
  const rules = policy.warehouse_rules;
  const emergencyRatio = rules.emergency_rop_ratio_threshold ?? 0.65;
  const maxSlRatio = rules.max_shelf_life_coverage_ratio ?? 0.7;

  const items: AIForecastItem[] = liveIngredients.map((ing) => {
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

    const physicalStock = Number(ing.physicalStock);
    const reservedStock = Number(ing.reservedStock);
    const availableStock = Math.max(0, Number((physicalStock - reservedStock).toFixed(2)));
    const staticRop = Number(ing.reorderPoint);
    const unitCost = Number(ing.unitCost);
    const leadTimeDays = Math.max(1, ing.supplierLeadTimeDays);
    const shelfLifeDays = Math.max(1, ing.shelfLifeDays);

    // Use Hybrid Model predictions if available, otherwise fallback to baseline usage
    const fallbackDaily = BASELINE_DAILY_USAGE_BY_INGREDIENT[ing.id] ?? Math.max(10, staticRop / 5);
    const avgDailyUsage = Number((art?.avg_daily_demand ?? fallbackDaily).toFixed(2));
    const predNext1dP50 = Number((art?.pred_next_1d_p50 ?? avgDailyUsage).toFixed(2));
    const predLeadTimeP50 = Number(
      (art?.pred_lead_time_p50 ?? avgDailyUsage * leadTimeDays).toFixed(2)
    );
    const predLeadTimeP90 = Number(
      (art?.pred_lead_time_p90 ?? predLeadTimeP50 * 1.2).toFixed(2)
    );
    const dynamicSafetyStock = Number(
      (art?.dynamic_safety_stock ?? Math.max(0, predLeadTimeP90 - predLeadTimeP50)).toFixed(2)
    );
    const dynamicRop = Number((art?.dynamic_rop ?? predLeadTimeP50 + dynamicSafetyStock).toFixed(2));

    const daysUntilDepleted = Number(
      (availableStock / Math.max(avgDailyUsage, 0.01)).toFixed(1)
    );
    const maxSafeDays = Math.min(shelfLifeDays * maxSlRatio, maxCoverageDays);
    const shelfLifeCapQty = maxSafeDays * avgDailyUsage;

    let urgency: ForecastUrgency = "safe";
    let poScheduleAction = "Stok Aman — Pantau Harian";
    if (availableStock <= dynamicRop * emergencyRatio || daysUntilDepleted <= leadTimeDays) {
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
    let shelfLifeCapped = false;
    let overstockRiskNote: string | null = null;

    if (urgency !== "safe") {
      let targetOrderUpTo = Math.min(
        predLeadTimeP50 + avgDailyUsage * reviewDays + dynamicSafetyStock,
        shelfLifeCapQty
      );
      targetOrderUpTo = Math.max(targetOrderUpTo, Math.min(dynamicRop, shelfLifeCapQty));
      let rawQty = Math.max(0, targetOrderUpTo - availableStock);
      if (rawQty <= 0 && (urgency === "emergency" || urgency === "critical")) {
        rawQty = Math.max(0, predLeadTimeP50 + avgDailyUsage * reviewDays - availableStock);
      }

      const roundedQty = roundToMoqAndStep(rawQty, moq, orderStep);
      const expectedOnArrival = Math.max(0, availableStock - predLeadTimeP50);
      const postArrivalStock = expectedOnArrival + roundedQty;

      if (shelfLifeDays <= 30 && postArrivalStock > shelfLifeCapQty) {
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
      shelfLifeDays,
      supplierLeadTimeDays: leadTimeDays,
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
      skuTestWapePct: art?.sku_test_wape_pct ?? null,
      urgency,
      confidenceScore: art?.confidence_score ?? 0.9,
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
    forecastReferenceDate: artifact?.forecast_reference_date ?? new Date().toISOString().slice(0, 10),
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
  };
}
