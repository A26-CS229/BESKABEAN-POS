import { connection } from "next/server";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { calculateMenuHppWithMargin } from "@/lib/services/hppService";

export const GET = withErrorHandler(
  "GET /api/menus/[id]/hpp",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    await connection();
    await requireRole(["owner", "developer"], "Analisis HPP Menu");

    const { id } = await context.params;
    const menu = await prisma.menu.findUnique({
      where: { id },
      include: {
        recipes: {
          orderBy: { id: "asc" },
          include: { ingredient: true },
        },
      },
    });

    if (!menu) {
      throw new AppError("NOT_FOUND", "Menu tidak ditemukan.", 404);
    }

    const costMap = new Map(
      menu.recipes.map((r) => [
        r.ingredientId,
        {
          id: r.ingredient.id,
          name: r.ingredient.name,
          unit: fromPrismaIngredientUnit(r.ingredient.unit),
          unitCost: Number(r.ingredient.unitCost),
        },
      ])
    );

    const price = Number(menu.unitPrice);
    const hpp = calculateMenuHppWithMargin(
      price,
      menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        qtyRequired: Number(r.qtyRequired),
      })),
      costMap
    );

    return ok({
      menuId: menu.id,
      menuName: menu.name,
      category: menu.category,
      price,
      hppPerUnit: hpp.hppPerUnit,
      grossMargin: hpp.grossMargin,
      marginPct: hpp.marginPct,
      breakdown: hpp.breakdown,
    });
  }
);
