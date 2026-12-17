import { ForecastSource, ForecastUrgency } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { createShortId24 } from "@/lib/pos-serializers";
import { requestMlStockForecast } from "@/lib/ai/aiServiceClient";
import { computeFallbackForecast } from "@/lib/services/forecastFallback";
import { getIngredientDailyUsageStats } from "@/lib/services/usageService";
import type { AIForecastItem, ForecastMeta } from "@/types";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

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

function fromPrismaUrgency(u: ForecastUrgency): "safe" | "warning" | "critical" {
  switch (u) {
    case ForecastUrgency.CRITICAL:
      return "critical";
    case ForecastUrgency.WARNING:
      return "warning";
    default:
      return "safe";
  }
}

function fromPrismaSource(s: ForecastSource): "ml" | "fallback" {
  return s === ForecastSource.ML ? "ml" : "fallback";
}

export interface StockForecastPayload {
  forecasts: AIForecastItem[];
  meta: ForecastMeta;
}

async function persistForecastResults(
  items: AIForecastItem[],
  source: ForecastSource,
  modelVersion: string,
  generatedAt: Date
): Promise<void> {
  if (items.length === 0) return;
  try {
    await prisma.forecastResult.createMany({
      data: items.map((item, idx) => ({
        id: createShortId24("FRC", idx),
        ingredientId: item.ingredientId,
        generatedAt,
        modelVersion,
        source,
        predictedDailyUsage: item.avgDailyUsage,
        daysUntilDepleted: item.daysUntilDepleted,
        stockoutDate: item.stockoutDate
          ? new Date(`${item.stockoutDate}T00:00:00.000Z`)
          : null,
        recommendedRestockQty: item.recommendedRestockQty,
        urgency: toPrismaUrgency(item.urgency),
        confidence: item.confidenceScore,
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
}> {
  if (ingredientIds.length === 0) {
    return { rows: [], newestGeneratedAt: null };
  }
  try {
    const allRecent = await prisma.forecastResult.findMany({
      where: { ingredientId: { in: ingredientIds } },
      orderBy: [{ generatedAt: "desc" }],
      take: ingredientIds.length * 3,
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
    return { rows, newestGeneratedAt };
  } catch {
    return { rows: [], newestGeneratedAt: null };
  }
}

export async function getStockForecasts(options?: {
  refresh?: boolean;
}): Promise<StockForecastPayload> {
  const refresh = options?.refresh ?? false;
  const ingredients = await prisma.ingredient.findMany({
    orderBy: { id: "asc" },
  });
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const ingredientIds = ingredients.map((i) => i.id);
  const now = new Date();

  const cached = await loadLatestCachedForecasts(ingredientIds);
  const hasFullCache =
    cached.rows.length === ingredients.length &&
    ingredients.length > 0 &&
    cached.newestGeneratedAt !== null;
  const isCacheFresh =
    hasFullCache &&
    cached.newestGeneratedAt !== null &&
    now.getTime() - cached.newestGeneratedAt.getTime() < CACHE_TTL_MS;

  const mapCacheToItems = (): AIForecastItem[] => {
    const items: AIForecastItem[] = [];
    for (const ing of ingredients) {
      const row = cached.rows.find((r) => r.ingredientId === ing.id);
      if (!row) continue;
      const available = Math.max(
        0,
        Number(ing.physicalStock) - Number(ing.reservedStock)
      );
      items.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        currentStock: Number(available.toFixed(3)),
        unit: fromPrismaIngredientUnit(ing.unit),
        avgDailyUsage: Number(Number(row.predictedDailyUsage).toFixed(1)),
        daysUntilDepleted:
          row.daysUntilDepleted !== null
            ? Number(Number(row.daysUntilDepleted).toFixed(1))
            : null,
        stockoutDate: row.stockoutDate
          ? row.stockoutDate.toISOString().slice(0, 10)
          : null,
        recommendedRestockQty: Number(row.recommendedRestockQty),
        urgency: fromPrismaUrgency(row.urgency),
        confidenceScore:
          row.confidence !== null ? Number(row.confidence) : null,
        source: fromPrismaSource(row.source),
        modelVersion: row.modelVersion,
      });
    }
    return items;
  };

  // Return fresh ML cache if not forced to refresh
  if (!refresh && isCacheFresh && cached.rows[0]?.source === ForecastSource.ML) {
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
      const pred = predMap.get(ing.id);
      if (pred) {
        return {
          ingredientId: ing.id,
          ingredientName: ing.name,
          currentStock: Number(available.toFixed(3)),
          unit: fromPrismaIngredientUnit(ing.unit),
          avgDailyUsage: Number(pred.predicted_daily_usage.toFixed(1)),
          daysUntilDepleted:
            pred.days_until_depleted !== null
              ? Number(pred.days_until_depleted.toFixed(1))
              : null,
          stockoutDate: pred.stockout_date ?? null,
          recommendedRestockQty: Math.ceil(pred.recommended_restock_qty),
          urgency: pred.urgency,
          confidenceScore: pred.confidence ?? null,
          source: "ml",
          modelVersion: mlResult.data!.model_version,
        };
      }
      const stat = usageStats.get(ing.id);
      return computeFallbackForecast({
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: fromPrismaIngredientUnit(ing.unit),
        availableStock: available,
        reorderPoint: Number(ing.reorderPoint),
        supplierLeadTimeDays: ing.supplierLeadTimeDays,
        avgDailyUsage: stat?.avgDailyUsage ?? 0,
        stdDevDailyUsage: stat?.stdDevDailyUsage ?? 0,
        asOfDate: now,
      });
    });

    await persistForecastResults(
      mlForecasts,
      ForecastSource.ML,
      mlResult.data.model_version,
      now
    );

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

  // AI service unavailable/unconfigured: prefer last cached ML result if available
  const hasCachedMl =
    hasFullCache && cached.rows.every((r) => r.source === ForecastSource.ML);
  if (hasCachedMl && cached.newestGeneratedAt) {
    return {
      forecasts: mapCacheToItems(),
      meta: {
        source: "ml",
        cached: true,
        modelVersion: cached.rows[0].modelVersion,
        generatedAt: cached.newestGeneratedAt.toISOString(),
        aiServiceAvailable: false,
        message:
          "Layanan prediksi AI sedang tidak tersedia. Menampilkan hasil prediksi terakhir yang tersimpan di database.",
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
    const existingIng = ingMap.get(ing.id)!;
    return computeFallbackForecast({
      ingredientId: existingIng.id,
      ingredientName: existingIng.name,
      unit: fromPrismaIngredientUnit(existingIng.unit),
      availableStock: available,
      reorderPoint: Number(existingIng.reorderPoint),
      supplierLeadTimeDays: existingIng.supplierLeadTimeDays,
      avgDailyUsage: stat?.avgDailyUsage ?? 0,
      stdDevDailyUsage: stat?.stdDevDailyUsage ?? 0,
      asOfDate: now,
    });
  });

  await persistForecastResults(
    fallbackForecasts,
    ForecastSource.FALLBACK,
    "safety-stock-formula-v1",
    now
  );

  return {
    forecasts: fallbackForecasts,
    meta: {
      source: "fallback",
      cached: false,
      modelVersion: "safety-stock-formula-v1",
      generatedAt: now.toISOString(),
      aiServiceAvailable: false,
      message:
        "Layanan prediksi AI sedang tidak tersedia. Menampilkan estimasi rumus safety stock berbasis pemakaian 28 hari terakhir.",
    },
  };
}
