import type { AIForecastItem } from "@/types";

/**
 * Supplier Minimum Order Quantity (MOQ) per ingredient, sourced directly from
 * Data Science operational knowledge base (`data/RAG.md`, Section 3).
 */
export const SUPPLIER_MOQ_BY_INGREDIENT: Record<string, number> = {
  ING01: 5000, // Espresso Blend Beska (5 kg)
  ING02: 24000, // Susu UHT (2 karton)
  ING03: 24000, // Susu Creamy (2 karton)
  ING04: 5000, // Gula Aren Cair
  ING05: 5000, // SKM
  ING06: 5000, // Sirup Bolu Kojo
  ING07: 1000, // Bubuk Keju
  ING08: 1000, // Bubuk Matcha
  ING09: 500, // Cup 14oz
  ING10: 100, // Botol 500ml
};

const SAFETY_STOCK_Z_95 = 1.65;
const DEFAULT_ORDER_CYCLE_DAYS = 7;

export interface FallbackForecastInput {
  ingredientId: string;
  ingredientName: string;
  unit: "gr" | "ml" | "pcs";
  availableStock: number;
  reorderPoint: number;
  supplierLeadTimeDays: number;
  avgDailyUsage: number;
  stdDevDailyUsage: number;
  moq?: number;
  orderStep?: number;
  asOfDate?: Date;
}

function roundUpToMoqAndStep(
  rawQty: number,
  moq?: number,
  orderStep?: number
): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  if (orderStep !== undefined && Number.isFinite(orderStep) && orderStep > 0) {
    const baseMoq = moq && moq > 0 ? Math.max(moq, orderStep) : orderStep;
    if (rawQty <= baseMoq) return baseMoq;
    return Math.ceil(rawQty / orderStep) * orderStep;
  }
  return roundUpToMoq(rawQty, moq);
}

export function roundUpToMoq(rawQty: number, moq?: number): number {
  if (!Number.isFinite(rawQty) || rawQty <= 0) return 0;
  if (!moq || moq <= 0) return Math.ceil(rawQty);
  return Math.ceil(rawQty / moq) * moq;
}

function addDaysIso(baseDate: Date, days: number): string | null {
  if (!Number.isFinite(days) || days < 0 || days > 3650) {
    return null;
  }
  const wibMs = baseDate.getTime() + 7 * 3600_000;
  const target = new Date(wibMs + Math.floor(days) * 86_400_000);
  if (Number.isNaN(target.getTime())) {
    return null;
  }
  return target.toISOString().slice(0, 10);
}

/**
 * Deterministic safety-stock fallback forecast (Risk #4 backup plan in Project Plan).
 * - Avoids division by zero when `avgDailyUsage <= 0` (`daysUntilDepleted = null`).
 * - Returns `confidenceScore = null` (never fabricates a confidence percentage).
 */
export function computeFallbackForecast(
  input: FallbackForecastInput
): AIForecastItem {
  const available = Math.max(0, input.availableStock);
  const leadTime = Math.max(1, input.supplierLeadTimeDays);
  const avgDaily = Math.max(0, input.avgDailyUsage);
  const stdDev = Math.max(0, input.stdDevDailyUsage);
  const moq = input.moq ?? SUPPLIER_MOQ_BY_INGREDIENT[input.ingredientId];
  const now = input.asOfDate ?? new Date();

  const daysUntilDepleted =
    avgDaily > 0 ? Number((available / avgDaily).toFixed(1)) : null;

  const stockoutDate =
    daysUntilDepleted !== null ? addDaysIso(now, daysUntilDepleted) : null;

  let urgency: "safe" | "warning" | "critical" = "safe";
  if (
    available <= 0 ||
    available <= input.reorderPoint ||
    (daysUntilDepleted !== null && daysUntilDepleted <= leadTime)
  ) {
    urgency = "critical";
  } else if (daysUntilDepleted !== null && daysUntilDepleted <= leadTime + 3) {
    urgency = "warning";
  }

  const safetyStock = SAFETY_STOCK_Z_95 * stdDev * Math.sqrt(leadTime);
  const targetStock =
    avgDaily * (leadTime + DEFAULT_ORDER_CYCLE_DAYS) + safetyStock;
  const rawDeficit = Math.max(0, targetStock - available);
  const recommendedRestockQty =
    urgency === "safe" || rawDeficit <= 0
      ? 0
      : roundUpToMoqAndStep(rawDeficit, moq, input.orderStep);

  return {
    ingredientId: input.ingredientId,
    ingredientName: input.ingredientName,
    currentStock: Number(available.toFixed(3)),
    unit: input.unit,
    avgDailyUsage: Number(avgDaily.toFixed(1)),
    daysUntilDepleted,
    stockoutDate,
    recommendedRestockQty,
    urgency,
    confidenceScore: null,
    source: "fallback",
    modelVersion: "safety-stock-formula-v1",
  };
}
