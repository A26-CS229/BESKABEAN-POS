import { connection } from "next/server";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { createShortId10, serializeMenu } from "@/lib/pos-serializers";
import { calculateMenuHppWithMargin } from "@/lib/services/hppService";
import { createMenuSchema, parseBody } from "@/lib/validation";

export const GET = withErrorHandler("GET /api/menus", async () => {
  await connection();
  await requireRole(["owner", "developer"], "Resep Menu & HPP");

  const [menusRaw, ingredientsRaw] = await Promise.all([
    prisma.menu.findMany({
      include: { recipes: { orderBy: { id: "asc" } } },
      orderBy: { id: "asc" },
    }),
    prisma.ingredient.findMany(),
  ]);

  const costMap = new Map(
    ingredientsRaw.map((i) => [
      i.id,
      {
        id: i.id,
        name: i.name,
        unit: fromPrismaIngredientUnit(i.unit),
        unitCost: Number(i.unitCost),
      },
    ])
  );

  const menuItems = menusRaw.map((menu) => {
    const serialized = serializeMenu(menu);
    const hpp = calculateMenuHppWithMargin(
      serialized.price,
      menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        qtyRequired: Number(r.qtyRequired),
      })),
      costMap
    );
    return {
      ...serialized,
      hppPerUnit: hpp.hppPerUnit,
      grossMargin: hpp.grossMargin,
      marginPct: hpp.marginPct,
    };
  });

  return ok({ menuItems, total: menuItems.length });
});

export const POST = withErrorHandler("POST /api/menus", async (req: Request) => {
  await requireRole(["owner", "developer"], "Resep Menu & HPP");
  const body = await parseBody(createMenuSchema, req);

  const ingredientIds = [...new Set(body.recipe.map((r) => r.ingredientId))];
  const ingredients =
    ingredientIds.length > 0
      ? await prisma.ingredient.findMany({
          where: { id: { in: ingredientIds } },
        })
      : [];
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));

  // Strictly reject unknown ingredient IDs instead of silently dropping them
  const missingIds = ingredientIds.filter((id) => !ingMap.has(id));
  if (missingIds.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Bahan baku resep tidak ditemukan di database: ${missingIds.join(", ")}.`,
      400,
      missingIds.map((id) => ({
        field: "recipe",
        message: `Bahan baku '${id}' tidak ditemukan.`,
      }))
    );
  }

  const created = await prisma.menu.create({
    data: {
      id: createShortId10("MN"),
      name: body.name,
      category: body.category,
      unitPrice: body.price,
      description: body.description || null,
      imageUrl: body.imageUrl || null,
      isActive: body.available,
      recipes: {
        create: body.recipe.map((r, idx) => ({
          id: createShortId10("RCP", idx),
          ingredientId: r.ingredientId,
          qtyRequired: r.amount,
          unit: ingMap.get(r.ingredientId)!.unit,
        })),
      },
    },
    include: { recipes: { orderBy: { id: "asc" } } },
  });

  const costMap = new Map(
    ingredients.map((i) => [
      i.id,
      {
        id: i.id,
        name: i.name,
        unit: fromPrismaIngredientUnit(i.unit),
        unitCost: Number(i.unitCost),
      },
    ])
  );
  const serialized = serializeMenu(created);
  const hpp = calculateMenuHppWithMargin(
    serialized.price,
    created.recipes.map((r) => ({
      ingredientId: r.ingredientId,
      qtyRequired: Number(r.qtyRequired),
    })),
    costMap
  );

  return ok(
    {
      menuItem: {
        ...serialized,
        hppPerUnit: hpp.hppPerUnit,
        grossMargin: hpp.grossMargin,
        marginPct: hpp.marginPct,
      },
    },
    201
  );
});
