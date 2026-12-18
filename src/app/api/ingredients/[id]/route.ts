import { connection } from "next/server";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  serializeIngredient,
  toPrismaIngredientCategory,
} from "@/lib/pos-serializers";
import { parseBody, updateIngredientSchema } from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/ingredients/[id]",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    await connection();
    await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const { id } = await context.params;

    const existing = await prisma.ingredient.findUnique({
      where: { id },
      include: {
        recipes: {
          include: {
            menu: { select: { id: true, name: true, isActive: true } },
          },
        },
      },
    });

    if (!existing) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    return ok({
      ingredient: serializeIngredient(existing),
      usedInMenus: existing.recipes.map((r) => ({
        menuId: r.menu.id,
        menuName: r.menu.name,
        isActive: r.menu.isActive,
        qtyRequired: Number(r.qtyRequired),
      })),
    });
  }
);

export const PATCH = withErrorHandler(
  "PATCH /api/ingredients/[id]",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const { id } = await context.params;
    const body = await parseBody(updateIngredientSchema, req);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({
        where: { id },
        include: {
          _count: {
            select: { recipes: true, inventoryLogs: true },
          },
        },
      });
      if (!existing) {
        return null;
      }

      const nextUnit =
        body.unit !== undefined ? toPrismaIngredientUnit(body.unit) : undefined;
      if (
        nextUnit !== undefined &&
        nextUnit !== existing.unit &&
        (existing._count.recipes > 0 || existing._count.inventoryLogs > 0)
      ) {
        throw new AppError(
          "CONFLICT",
          `Satuan bahan "${existing.name}" tidak dapat diubah karena sudah terhubung pada resep atau riwayat mutasi stok.`,
          409
        );
      }

      return tx.ingredient.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.category !== undefined
            ? { category: toPrismaIngredientCategory(body.category) }
            : {}),
          ...(nextUnit !== undefined ? { unit: nextUnit } : {}),
          ...(body.minStock !== undefined ? { reorderPoint: body.minStock } : {}),
          ...(body.costPerUnit !== undefined ? { unitCost: body.costPerUnit } : {}),
          ...(body.shelfLifeDays !== undefined
            ? { shelfLifeDays: body.shelfLifeDays }
            : {}),
          ...(body.supplierLeadTimeDays !== undefined
            ? { supplierLeadTimeDays: body.supplierLeadTimeDays }
            : {}),
          ...(body.lastRestockDate !== undefined
            ? { lastRestockDate: new Date(`${body.lastRestockDate}T08:00:00+07:00`) }
            : {}),
        },
      });
    });

    if (!updated) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    return ok({ ingredient: serializeIngredient(updated) });
  }
);

export const DELETE = withErrorHandler(
  "DELETE /api/ingredients/[id]",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const { id } = await context.params;

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({
        where: { id },
        include: {
          recipes: {
            include: {
              menu: { select: { name: true } },
            },
          },
          _count: {
            select: { inventoryLogs: true },
          },
        },
      });

      if (!existing) {
        throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
      }

      if (existing.recipes.length > 0) {
        const menuNames = [
          ...new Set(existing.recipes.map((r) => r.menu.name)),
        ];
        throw new AppError(
          "CONFLICT",
          `Bahan masih dipakai di resep: ${menuNames.join(", ")}. Hapus bahan dari resep tersebut terlebih dahulu.`,
          409
        );
      }

      if (existing._count.inventoryLogs > 0) {
        throw new AppError(
          "CONFLICT",
          `Bahan "${existing.name}" masih tercatat pada ${existing._count.inventoryLogs} riwayat mutasi stok sehingga tidak dapat dihapus permanen.`,
          409
        );
      }

      await tx.ingredient.delete({ where: { id } });
    });

    return ok({ deletedId: id });
  }
);
