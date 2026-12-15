import { NextResponse, connection } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  BASELINE_INGREDIENTS,
  BASELINE_MENUS,
  BASELINE_RECIPES,
  fromPrismaIngredientUnit,
} from "@/lib/pos-baseline";
import { fromPrismaIngredientCategory } from "@/lib/pos-serializers";
import {
  buildHybridForecastResponse,
  readLatestArtifact,
  readPolicyFile,
  type LiveIngredientSnapshot,
  type LiveMenuRecipeSnapshot,
} from "@/lib/replenishment-bridge";

async function loadLiveIngredients(): Promise<LiveIngredientSnapshot[]> {
  try {
    const rows = await prisma.ingredient.findMany({ orderBy: { id: "asc" } });
    if (rows.length > 0) {
      return rows.map((row) => ({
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
      }));
    }
  } catch (error) {
    console.warn("GET /api/ai/forecast: PostgreSQL unavailable, using baseline stock:", error);
  }

  return BASELINE_INGREDIENTS.map((b) => ({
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
  }));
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

export async function GET() {
  await connection();

  try {
    const [policy, liveIngredients, liveMenus] = await Promise.all([
      readPolicyFile(),
      loadLiveIngredients(),
      loadLiveMenus(),
    ]);

    // 1. Optional live HTTP bridge if AI_SERVICE_URL (FastAPI) is configured
    const aiServiceUrl = process.env.AI_SERVICE_URL?.trim();
    if (aiServiceUrl) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2500);
        const upstream = await fetch(
          `${aiServiceUrl.replace(/\/$/, "")}/api/v1/replenishment?live_refresh=true`,
          { cache: "no-store", signal: controller.signal }
        );
        clearTimeout(timeout);
        if (upstream.ok) {
          const upstreamJson = await upstream.json();
          const payload = buildHybridForecastResponse(
            liveIngredients,
            upstreamJson,
            policy,
            "ai_service_http",
            liveMenus
          );
          return NextResponse.json(payload);
        }
      } catch (err) {
        console.warn("AI_SERVICE_URL unreachable, falling back to local hybrid artifact:", err);
      }
    }

    // 2. Primary local/serverless bridge: Hybrid ML artifact + live PostgreSQL stock & menus
    const artifact = await readLatestArtifact();
    const payload = buildHybridForecastResponse(
      liveIngredients,
      artifact,
      policy,
      artifact ? "hybrid_artifact_live_db" : "fallback_baseline",
      liveMenus
    );

    return NextResponse.json(payload);
  } catch (error) {
    console.error("GET /api/ai/forecast error:", error);
    return NextResponse.json(
      { error: "Gagal memuat prediksi kebutuhan pasokan Hybrid AI." },
      { status: 500 }
    );
  }
}
