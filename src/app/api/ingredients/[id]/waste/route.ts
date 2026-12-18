import { StockMutationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { createShortId20, serializeIngredient } from "@/lib/pos-serializers";
import { parseBody, wasteSchema } from "@/lib/validation";

export const POST = withErrorHandler(
  "POST /api/ingredients/[id]/waste",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireRole(["owner", "developer"], "Pencatatan Waste");
    const { id } = await context.params;
    const body = await parseBody(wasteSchema, req);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const physicalStock = Number(existing.physicalStock);
      const reservedStock = Number(existing.reservedStock);
      const availableStock = Number(Math.max(0, physicalStock - reservedStock).toFixed(3));
      const requestedWaste = Number(body.amount.toFixed(3));

      if (requestedWaste > availableStock) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          `Jumlah waste (${requestedWaste} ${existing.unit}) melebihi stok tersedia "${existing.name}" (${availableStock} ${existing.unit}).`,
          400
        );
      }

      const now = new Date();
      const nextStock = Number(Math.max(0, physicalStock - requestedWaste).toFixed(3));
      const unitCostRecorded = Number(existing.unitCost);

      const updated = await tx.ingredient.update({
        where: { id },
        data: { physicalStock: nextStock },
      });

      const log = await tx.inventoryLog.create({
        data: {
          id: createShortId20("LOG"),
          ingredientId: id,
          mutationType: StockMutationType.WASTE,
          qtyChange: -Number(body.amount.toFixed(3)),
          unitCostRecorded,
          performedBy: body.performedBy ?? user.fullName,
          notes: body.reason,
          createdAt: now,
        },
      });

      return { updated, log };
    });

    if (!result) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    return ok(
      {
        ingredient: serializeIngredient(result.updated),
        wasteLog: {
          id: result.log.id,
          ingredientId: result.log.ingredientId,
          mutationType: result.log.mutationType,
          qtyChange: Number(result.log.qtyChange),
          unitCostRecorded: Number(result.log.unitCostRecorded),
          estimatedLossRp: Number(
            (Math.abs(Number(result.log.qtyChange)) * Number(result.log.unitCostRecorded)).toFixed(2)
          ),
          performedBy: result.log.performedBy,
          notes: result.log.notes,
          createdAt: result.log.createdAt.toISOString(),
        },
      },
      201
    );
  }
);
