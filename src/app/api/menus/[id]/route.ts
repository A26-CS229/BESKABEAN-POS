import { connection } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { createShortId10, serializeMenu } from "@/lib/pos-serializers";
import { calculateMenuHppWithMargin } from "@/lib/services/hppService";
import { parseBody, updateMenuSchema } from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/menus/[id]",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    await connection();
    await requireRole(["owner", "developer"], "Resep Menu & HPP");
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

    const serialized = serializeMenu(menu);
    const hpp = calculateMenuHppWithMargin(
      serialized.price,
      menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        qtyRequired: Number(r.qtyRequired),
      })),
      costMap
    );

    return ok({
      menuItem: {
        ...serialized,
        hppPerUnit: hpp.hppPerUnit,
        grossMargin: hpp.grossMargin,
        marginPct: hpp.marginPct,
      },
      hppBreakdown: hpp.breakdown,
    });
  }
);

export const PATCH = withErrorHandler(
  "PATCH /api/menus/[id]",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    await requireRole(["owner", "developer"], "Resep Menu & HPP");
    const { id } = await context.params;
    const body = await parseBody(updateMenuSchema, req);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT menu_id FROM menus WHERE menu_id = ${id} FOR UPDATE`;
      const existing = await tx.menu.findUnique({ where: { id } });
      if (!existing) return null;

      if (body.recipe !== undefined) {
        const ingredientIds = [
          ...new Set(body.recipe.map((r) => r.ingredientId)),
        ].sort();
        if (ingredientIds.length > 0) {
          await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id IN (${Prisma.join(ingredientIds)}) ORDER BY ingredient_id ASC FOR SHARE`;
        }
        const ingredients =
          ingredientIds.length > 0
            ? await tx.ingredient.findMany({
                where: { id: { in: ingredientIds } },
              })
            : [];
        const ingMap = new Map(ingredients.map((i) => [i.id, i]));

        const missingIds = ingredientIds.filter((ingId) => !ingMap.has(ingId));
        if (missingIds.length > 0) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Bahan baku resep tidak ditemukan di database: ${missingIds.join(", ")}.`,
            400,
            missingIds.map((ingId) => ({
              field: "recipe",
              message: `Bahan baku '${ingId}' tidak ditemukan.`,
            }))
          );
        }

        await tx.recipe.deleteMany({ where: { menuId: id } });

        if (body.recipe.length > 0) {
          await tx.recipe.createMany({
            data: body.recipe.map((r, idx) => ({
              id: createShortId10("RCP", idx),
              menuId: id,
              ingredientId: r.ingredientId,
              qtyRequired: r.amount,
              unit: ingMap.get(r.ingredientId)!.unit,
            })),
          });
        }
      }

      return tx.menu.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.price !== undefined ? { unitPrice: body.price } : {}),
          ...(body.description !== undefined
            ? { description: body.description || null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl || null }
            : {}),
          ...(body.available !== undefined ? { isActive: body.available } : {}),
        },
        include: {
          recipes: {
            orderBy: { id: "asc" },
            include: { ingredient: true },
          },
        },
      });
    });

    if (!updated) {
      throw new AppError("NOT_FOUND", "Menu tidak ditemukan.", 404);
    }

    const costMap = new Map(
      updated.recipes.map((r) => [
        r.ingredientId,
        {
          id: r.ingredient.id,
          name: r.ingredient.name,
          unit: fromPrismaIngredientUnit(r.ingredient.unit),
          unitCost: Number(r.ingredient.unitCost),
        },
      ])
    );
    const serialized = serializeMenu(updated);
    const hpp = calculateMenuHppWithMargin(
      serialized.price,
      updated.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        qtyRequired: Number(r.qtyRequired),
      })),
      costMap
    );

    return ok({
      menuItem: {
        ...serialized,
        hppPerUnit: hpp.hppPerUnit,
        grossMargin: hpp.grossMargin,
        marginPct: hpp.marginPct,
      },
    });
  }
);

export const DELETE = withErrorHandler(
  "DELETE /api/menus/[id]",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    await requireRole(["owner", "developer"], "Resep Menu & HPP");
    const { id } = await context.params;

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT menu_id FROM menus WHERE menu_id = ${id} FOR UPDATE`;
      const existing = await tx.menu.findUnique({
        where: { id },
        select: { id: true, name: true },
      });
      if (!existing) {
        throw new AppError("NOT_FOUND", "Menu tidak ditemukan.", 404);
      }

      const referencedCount = await tx.orderItem.count({
        where: { menuId: id },
      });
      if (referencedCount > 0) {
        throw new AppError(
          "CONFLICT",
          `Menu "${existing.name}" masih tercatat pada ${referencedCount} riwayat transaksi. Silakan nonaktifkan menu (available: false) alih-alih menghapus permanen.`,
          409
        );
      }

      await tx.menu.delete({ where: { id } });
    });

    return ok({ deletedId: id });
  }
);
