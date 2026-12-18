import { ForecastSource, ForecastUrgency } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { createShortId24 } from "@/lib/pos-serializers";
import { requestMlStockForecast } from "@/lib/ai/aiServiceClient";
import {
  readPolicyFile,
  type ReplenishmentPolicyFile,
} from "@/lib/replenishment-bridge";
import { computeFallbackForecast } from "@/lib/services/forecastFallback";
import { getIngredientDailyUsageStats } from "@/lib/services/usageService";
import type { AIForecastItem, ForecastMeta } from "@/types";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const MAX_STALE_ML_CACHE_MS = 24 * 60 * 60 * 1000; // 24 hours max age when ML is down
const FALLBACK_PERSIST_MIN_INTERVAL_MS = 15 * 60 * 1000; // avoid unbounded table bloat

function toPrismaUrgency(u: "safe" | "warning" | "critical"): ForecastUrgency {
  switch (u) {
    case "critical":
      return ForecastUrgency.CRITICAL;
    case "warning":
      return ForecastUrgency.WARNING;
    default:
      return ForecastUrgency.SAFE;
  }
}

function fromPrismaSource(s: ForecastSource): "ml" | "fallback" {
  return s === ForecastSource.ML ? "ml" : "fallback";
}

export interface StockForecastPayload {
  forecasts: AIForecastItem[];
  meta: ForecastMeta;
}

function parseOptionalDateOnly(value?: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function sanitizeDecimal10_2(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  return Number(Math.min(99_999_999.99, value).toFixed(2));
}

function sanitizeConfidence(value: number | null): number | null {
  if (value === null || !Number.isFinite(value)) return null;
  return Number(Math.min(1, Math.max(0, value)).toFixed(4));
}

async function persistForecastResults(
  items: AIForecastItem[],
  generatedAt: Date
): Promise<void> {
  if (items.length === 0) return;
  try {
    await prisma.forecastResult.createMany({
      data: items.map((item, idx) => ({
        id: createShortId24("FRC", idx),
        ingredientId: item.ingredientId,
        generatedAt,
        modelVersion: item.modelVersion ?? "safety-stock-formula-v1",
        source: item.source === "ml" ? ForecastSource.ML : ForecastSource.FALLBACK,
        predictedDailyUsage: item.avgDailyUsage,
        daysUntilDepleted: sanitizeDecimal10_2(item.daysUntilDepleted),
        stockoutDate: parseOptionalDateOnly(item.stockoutDate),
        recommendedRestockQty: item.recommendedRestockQty,
        urgency: toPrismaUrgency(item.urgency),
        confidence: sanitizeConfidence(item.confidenceScore),
      })),
    });
  } catch (err) {
    // Non-fatal if forecast_results table migration hasn't been deployed yet
    console.warn(
      "Unable to persist forecast_results cache:",
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function loadLatestCachedForecasts(
  ingredientIds: string[]
): Promise<{
  rows: Array<{
    ingredientId: string;
    generatedAt: Date;
    modelVersion: string;
    source: ForecastSource;
    predictedDailyUsage: unknown;
    daysUntilDepleted: unknown;
    stockoutDate: Date | null;
    recommendedRestockQty: unknown;
    urgency: ForecastUrgency;
    confidence: unknown;
  }>;
  newestGeneratedAt: Date | null;
  oldestGeneratedAt: Date | null;
}> {
  if (ingredientIds.length === 0) {
    return { rows: [], newestGeneratedAt: null, oldestGeneratedAt: null };
  }
  try {
    const allRecent = await prisma.forecastResult.findMany({
      where: { ingredientId: { in: ingredientIds } },
      distinct: ["ingredientId"],
      orderBy: [{ generatedAt: "desc" }, { id: "desc" }],
    });

    const latestByIng = new Map<string, (typeof allRecent)[number]>();
    for (const row of allRecent) {
      if (!latestByIng.has(row.ingredientId)) {
        latestByIng.set(row.ingredientId, row);
      }
    }
    const rows = Array.from(latestByIng.values());
    const newestGeneratedAt =
      rows.length > 0
        ? rows.reduce(
            (latest, r) => (r.generatedAt > latest ? r.generatedAt : latest),
            rows[0].generatedAt
          )
        : null;
    const oldestGeneratedAt =
      rows.length > 0
        ? rows.reduce(
            (oldest, r) => (r.generatedAt < oldest ? r.generatedAt : oldest),
            rows[0].generatedAt
          )
        : null;
    return { rows, newestGeneratedAt, oldestGeneratedAt };
  } catch {
    return { rows: [], newestGeneratedAt: null, oldestGeneratedAt: null };
  }
}

export async function getStockForecasts(options?: {
  refresh?: boolean;
}): Promise<StockForecastPayload> {
  const refresh = options?.refresh ?? false;
  const ingredients = await prisma.ingredient.findMany({
    orderBy: { id: "asc" },
  });
  const now = new Date();

  if (ingredients.length === 0) {
    return {
      forecasts: [],
      meta: {
        source: "fallback",
        cached: false,
        modelVersion: "safety-stock-formula-v1",
        generatedAt: now.toISOString(),
        aiServiceAvailable: false,
        message: "Belum ada bahan baku yang terdaftar untuk diprediksi.",
      },
    };
  }

  const ingredientIds = ingredients.map((i) => i.id);

  const [cached, policy] = await Promise.all([
    loadLatestCachedForecasts(ingredientIds),
    readPolicyFile().catch((): ReplenishmentPolicyFile | null => null),
  ]);
  const cachedByIng = new Map(cached.rows.map((r) => [r.ingredientId, r]));
  const hasFullCache =
    cached.rows.length === ingredients.length &&
    cached.oldestGeneratedAt !== null &&
    cached.newestGeneratedAt !== null;
  const allCachedRowsAreMl =
    hasFullCache && cached.rows.every((r) => r.source === ForecastSource.ML);
  const isCacheFresh =
    hasFullCache &&
    cached.oldestGeneratedAt !== null &&
    now.getTime() - cached.oldestGeneratedAt.getTime() < CACHE_TTL_MS;

  // Recompute stock-dependent fields (daysUntilDepleted, urgency, recommendedRestockQty)
  // against live availableStock so restock/opname/checkout changes reflect immediately.
  const mapCacheToItems = (): AIForecastItem[] => {
    const items: AIForecastItem[] = [];
    for (const ing of ingredients) {
      const row = cachedByIng.get(ing.id);
      if (!row) continue;
      const available = Math.max(
        0,
        Number(ing.physicalStock) - Number(ing.reservedStock)
      );
      const rawPredicted = Number(row.predictedDailyUsage);
      const predictedDaily = Number.isFinite(rawPredicted)
        ? Math.max(0, rawPredicted)
        : 0;
      const rawConf =
        row.confidence !== null && row.confidence !== undefined
          ? Number(row.confidence)
          : null;
      const confidenceScore =
        rawConf !== null && Number.isFinite(rawConf) ? rawConf : null;
      const proc = policy?.ingredient_procurement?.[ing.id];
      const recalculated = computeFallbackForecast({
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: fromPrismaIngredientUnit(ing.unit),
        availableStock: available,
        reorderPoint: Number(ing.reorderPoint),
        supplierLeadTimeDays: ing.supplierLeadTimeDays,
        avgDailyUsage: predictedDaily,
        stdDevDailyUsage: predictedDaily * 0.2,
        moq: proc?.moq,
        orderStep: proc?.order_step,
        asOfDate: now,
      });
      items.push({
        ...recalculated,
        confidenceScore,
        source: fromPrismaSource(row.source),
        modelVersion: row.modelVersion,
      });
    }
    return items;
  };

  // Return fresh ML cache if not forced to refresh
  if (!refresh && isCacheFresh && allCachedRowsAreMl) {
    return {
      forecasts: mapCacheToItems(),
      meta: {
        source: "ml",
        cached: true,
        modelVersion: cached.rows[0].modelVersion,
        generatedAt: cached.newestGeneratedAt!.toISOString(),
        aiServiceAvailable: true,
        message: "Menampilkan hasil prediksi model Machine Learning (cached).",
      },
    };
  }

  // Compute real 28-day usage stats (DEDUCT + WASTE only)
  const usageStats = await getIngredientDailyUsageStats(28);
  const wibToday = new Date(now.getTime() + 7 * 3600_000)
    .toISOString()
    .slice(0, 10);

  // Attempt ML service call if configured
  const mlResult = await requestMlStockForecast({
    as_of_date: wibToday,
    horizon_days: 14,
    ingredients: ingredients.map((ing) => {
      const stat = usageStats.get(ing.id);
      const physical = Number(ing.physicalStock);
      const reserved = Number(ing.reservedStock);
      return {
        ingredient_id: ing.id,
        physical_stock: physical,
        available_stock: Math.max(0, physical - reserved),
        reorder_point: Number(ing.reorderPoint),
        lead_time_days: ing.supplierLeadTimeDays,
        avg_daily_usage_28d: stat?.avgDailyUsage ?? 0,
        stddev_daily_usage_28d: stat?.stdDevDailyUsage ?? 0,
      };
    }),
  });

  if (mlResult.ok && mlResult.data) {
    const predMap = new Map(
      mlResult.data.predictions.map((p) => [p.ingredient_id, p])
    );
    const mlForecasts: AIForecastItem[] = ingredients.map((ing) => {
      const available = Math.max(
        0,
        Number(ing.physicalStock) - Number(ing.reservedStock)
      );
      const reorderPoint = Math.max(0, Number(ing.reorderPoint));
      const stat = usageStats.get(ing.id);
      const proc = policy?.ingredient_procurement?.[ing.id];
      const pred = predMap.get(ing.id);
      if (pred) {
        const predictedDaily = Number.isFinite(pred.predicted_daily_usage)
          ? Math.max(0, pred.predicted_daily_usage)
          : 0;
        const daysUntilDepleted =
          pred.days_until_depleted !== null &&
          Number.isFinite(pred.days_until_depleted)
            ? Number(Math.max(0, pred.days_until_depleted).toFixed(1))
            : null;
        const effectiveUrgency: "safe" | "warning" | "critical" =
          available <= 0 || available <= reorderPoint
            ? "critical"
            : pred.urgency;
        let recommendedRestockQty =
          effectiveUrgency === "safe"
            ? 0
            : Math.ceil(Math.max(0, pred.recommended_restock_qty));
        if (effectiveUrgency !== "safe" && recommendedRestockQty <= 0) {
          recommendedRestockQty = computeFallbackForecast({
            ingredientId: ing.id,
            ingredientName: ing.name,
            unit: fromPrismaIngredientUnit(ing.unit),
            availableStock: available,
            reorderPoint,
            supplierLeadTimeDays: ing.supplierLeadTimeDays,
            avgDailyUsage: predictedDaily,
            stdDevDailyUsage: stat?.stdDevDailyUsage ?? predictedDaily * 0.2,
            moq: proc?.moq,
            orderStep: proc?.order_step,
            asOfDate: now,
          }).recommendedRestockQty;
        }
        return {
          ingredientId: ing.id,
          ingredientName: ing.name,
          currentStock: Number(available.toFixed(3)),
          unit: fromPrismaIngredientUnit(ing.unit),
          avgDailyUsage: Number(predictedDaily.toFixed(1)),
          daysUntilDepleted,
          stockoutDate: pred.stockout_date ?? null,
          recommendedRestockQty,
          urgency: effectiveUrgency,
          confidenceScore: pred.confidence ?? null,
          source: "ml",
          modelVersion: mlResult.data!.model_version,
        };
      }
      return computeFallbackForecast({
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: fromPrismaIngredientUnit(ing.unit),
        availableStock: available,
        reorderPoint,
        supplierLeadTimeDays: ing.supplierLeadTimeDays,
        avgDailyUsage: stat?.avgDailyUsage ?? 0,
        stdDevDailyUsage: stat?.stdDevDailyUsage ?? 0,
        moq: proc?.moq,
        orderStep: proc?.order_step,
        asOfDate: now,
      });
    });

    await persistForecastResults(mlForecasts, now);

    return {
      forecasts: mlForecasts,
      meta: {
        source: "ml",
        cached: false,
        modelVersion: mlResult.data.model_version,
        generatedAt: now.toISOString(),
        aiServiceAvailable: true,
        message: "Prediksi diperbarui dari model Machine Learning.",
      },
    };
  }

  // AI service unavailable/unconfigured: prefer recent cached ML result (< 24h) recalculated against live stock
  const isStaleMlUsable =
    allCachedRowsAreMl &&
    cached.oldestGeneratedAt !== null &&
    now.getTime() - cached.oldestGeneratedAt.getTime() < MAX_STALE_ML_CACHE_MS;
  if (isStaleMlUsable && cached.newestGeneratedAt) {
    return {
      forecasts: mapCacheToItems(),
      meta: {
        source: "ml",
        cached: true,
        modelVersion: cached.rows[0].modelVersion,
        generatedAt: cached.newestGeneratedAt.toISOString(),
        aiServiceAvailable: false,
        message:
          "Layanan prediksi AI sedang tidak tersedia. Menampilkan hasil prediksi terakhir yang disesuaikan dengan stok saat ini.",
      },
    };
  }

  // Deterministic safety-stock fallback (always accurate to live stock)
  const fallbackForecasts: AIForecastItem[] = ingredients.map((ing) => {
    const available = Math.max(
      0,
      Number(ing.physicalStock) - Number(ing.reservedStock)
    );
    const stat = usageStats.get(ing.id);
    const proc = policy?.ingredient_procurement?.[ing.id];
    return computeFallbackForecast({
      ingredientId: ing.id,
      ingredientName: ing.name,
      unit: fromPrismaIngredientUnit(ing.unit),
      availableStock: available,
      reorderPoint: Number(ing.reorderPoint),
      supplierLeadTimeDays: ing.supplierLeadTimeDays,
      avgDailyUsage: stat?.avgDailyUsage ?? 0,
      stdDevDailyUsage: stat?.stdDevDailyUsage ?? 0,
      moq: proc?.moq,
      orderStep: proc?.order_step,
      asOfDate: now,
    });
  });

  const recentlyPersistedFallback =
    hasFullCache &&
    cached.newestGeneratedAt !== null &&
    cached.rows.every((r) => r.source === ForecastSource.FALLBACK) &&
    now.getTime() - cached.newestGeneratedAt.getTime() <
      FALLBACK_PERSIST_MIN_INTERVAL_MS;

  if (!recentlyPersistedFallback) {
    await persistForecastResults(fallbackForecasts, now);
  }

  return {
    forecasts: fallbackForecasts,
    meta: {
      source: "fallback",
      cached: false,
      modelVersion: "safety-stock-formula-v1",
      generatedAt: now.toISOString(),
      aiServiceAvailable: false,
      message:
        "Layanan prediksi AI sedang tidak tersedia. Menampilkan estimasi rumus safety stock berbasis pemakaian 28 hari terakhir dan batas aman stok (ROP).",
    },
  };
}
