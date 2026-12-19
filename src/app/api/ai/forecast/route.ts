import { NextResponse, connection } from "next/server";
import { withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import {
  BASELINE_INGREDIENTS,
  BASELINE_MENUS,
  BASELINE_RECIPES,
  fromPrismaIngredientUnit,
} from "@/lib/pos-baseline";
import { fromPrismaIngredientCategory } from "@/lib/pos-serializers";
import { buildAiServiceUrl } from "@/lib/ai/aiServiceClient";
import {
  buildHybridForecastResponse,
  readLatestArtifact,
  readPolicyFile,
  type LiveIngredientSnapshot,
  type LiveMenuRecipeSnapshot,
} from "@/lib/replenishment-bridge";

async function loadLiveIngredients(): Promise<{
  items: LiveIngredientSnapshot[];
  fromDb: boolean;
}> {
  try {
    const rows = await prisma.ingredient.findMany({ orderBy: { id: "asc" } });
    if (rows.length > 0) {
      return {
        fromDb: true,
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          category: fromPrismaIngredientCategory(row.category),
          unit: fromPrismaIngredientUnit(row.unit),
          physicalStock: Number(row.physicalStock),
          reservedStock: Number(row.reservedStock),
          reorderPoint: Number(row.reorderPoint),
          unitCost: Number(row.unitCost),
          shelfLifeDays: row.shelfLifeDays,
          supplierLeadTimeDays: row.supplierLeadTimeDays,
        })),
      };
    }
  } catch (error) {
    console.warn("GET /api/ai/forecast: PostgreSQL unavailable, using baseline stock:", error);
  }

  return {
    fromDb: false,
    items: BASELINE_INGREDIENTS.map((b) => ({
      id: b.id,
      name: b.name,
      category: fromPrismaIngredientCategory(b.category),
      unit: fromPrismaIngredientUnit(b.unit),
      physicalStock: b.physicalStock,
      reservedStock: b.reservedStock,
      reorderPoint: b.reorderPoint,
      unitCost: b.unitCost,
      shelfLifeDays: b.shelfLifeDays,
      supplierLeadTimeDays: b.supplierLeadTimeDays,
    })),
  };
}

async function loadLiveMenus(): Promise<LiveMenuRecipeSnapshot[]> {
  try {
    const rows = await prisma.menu.findMany({
      where: { isActive: true },
      include: { recipes: true },
      orderBy: { id: "asc" },
    });
    if (rows.length > 0) {
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        unitPrice: Number(row.unitPrice),
        recipes: row.recipes.map((rec) => ({
          ingredientId: rec.ingredientId,
          qtyRequired: Number(rec.qtyRequired),
        })),
      }));
    }
  } catch (error) {
    console.warn("GET /api/ai/forecast: PostgreSQL menus unavailable, using baseline recipes:", error);
  }

  return BASELINE_MENUS.filter((m) => m.isActive).map((m) => ({
    id: m.id,
    name: m.name,
    unitPrice: m.unitPrice,
    recipes: BASELINE_RECIPES.filter((r) => r.menuId === m.id).map((r) => ({
      ingredientId: r.ingredientId,
      qtyRequired: r.qtyRequired,
    })),
  }));
}

export const GET = withErrorHandler("GET /api/ai/forecast", async () => {
  await connection();
  await requireRole(["owner", "developer"], "Prediksi Restock AI");

  const [policy, liveIngResult, liveMenus] = await Promise.all([
    readPolicyFile(),
    loadLiveIngredients(),
    loadLiveMenus(),
  ]);
  const liveIngredients = liveIngResult.items;

  // 1. Live HTTP bridge via AI_SERVICE_URL (bound from Vercel service 'ai-service')
  const aiServiceUrl = process.env.AI_SERVICE_URL?.trim();
  if (aiServiceUrl) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstreamHeaders: Record<string, string> = {};
      const aiApiKey = process.env.AI_SERVICE_API_KEY?.trim();
      if (aiApiKey) {
        upstreamHeaders["X-API-Key"] = aiApiKey;
      }
      const upstream = await fetch(
        buildAiServiceUrl(aiServiceUrl, "api/v1/replenishment?live_refresh=false"),
        { cache: "no-store", headers: upstreamHeaders, signal: controller.signal }
      );
      if (upstream.ok) {
        const upstreamJson = await upstream.json();
        if (
          upstreamJson &&
          typeof upstreamJson === "object" &&
          Array.isArray((upstreamJson as { items?: unknown }).items) &&
          (upstreamJson as { items: unknown[] }).items.length > 0
        ) {
          const payload = buildHybridForecastResponse(
            liveIngredients,
            upstreamJson,
            policy,
            liveIngResult.fromDb ? "ai_service_http" : "fallback_baseline",
            liveMenus
          );
          return NextResponse.json(payload);
        }
      }
    } catch (err) {
      console.warn("AI_SERVICE_URL unreachable, falling back to local hybrid artifact:", err);
    } finally {
      clearTimeout(timeout);
    }
  }

  // 2. Primary local/serverless bridge: Hybrid ML artifact + live PostgreSQL stock & menus
  const artifact = await readLatestArtifact();
  const payload = buildHybridForecastResponse(
    liveIngredients,
    artifact,
    policy,
    artifact && liveIngResult.fromDb ? "hybrid_artifact_live_db" : "fallback_baseline",
    liveMenus
  );

  return NextResponse.json(payload);
});
