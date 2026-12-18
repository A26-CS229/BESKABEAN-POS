import { connection } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { StockMutationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import { ingredientLogsQuerySchema, parseQuery } from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/ingredients/[id]/logs",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    await connection();
    await requireRole(["owner", "developer"], "Riwayat Mutasi Stok");

    const { id } = await context.params;
    const url = new URL(req.url);
    const query = parseQuery(ingredientLogsQuerySchema, url.searchParams);

    const ingredient = await prisma.ingredient.findUnique({
      where: { id },
      select: { id: true, name: true, unit: true },
    });
    if (!ingredient) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    const where: Prisma.InventoryLogWhereInput = {
      ingredientId: id,
      ...(query.type
        ? { mutationType: query.type as StockMutationType }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from
                ? { gte: new Date(`${query.from}T00:00:00+07:00`) }
                : {}),
              ...(query.to
                ? { lt: new Date(new Date(`${query.to}T00:00:00+07:00`).getTime() + 86_400_000) }
                : {}),
            },
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [total, rows] = await Promise.all([
      prisma.inventoryLog.count({ where }),
      prisma.inventoryLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take: query.limit,
      }),
    ]);

    return ok({
      ingredient: {
        id: ingredient.id,
        name: ingredient.name,
        unit: fromPrismaIngredientUnit(ingredient.unit),
      },
      logs: rows.map((row) => ({
        id: row.id,
        ingredientId: row.ingredientId,
        mutationType: row.mutationType,
        qtyChange: Number(row.qtyChange),
        unitCostRecorded: Number(row.unitCostRecorded),
        referenceOrderId: row.referenceOrderId,
        systemStock:
          row.systemStock !== null ? Number(row.systemStock) : null,
        physicalStock:
          row.physicalStock !== null ? Number(row.physicalStock) : null,
        performedBy: row.performedBy,
        notes: row.notes,
        createdAt: row.createdAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    });
  }
);
