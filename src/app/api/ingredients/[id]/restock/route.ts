import { StockMutationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { createShortId20, serializeIngredient } from "@/lib/pos-serializers";
import { parseBody, restockSchema } from "@/lib/validation";

export const POST = withErrorHandler(
  "POST /api/ingredients/[id]/restock",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireRole(["owner", "developer"], "Restock Bahan Baku");
    const { id } = await context.params;
    const body = await parseBody(restockSchema, req);

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const now = new Date();
      const oldStock = Math.max(0, Number(existing.physicalStock));
      const oldUnitCost = Number(existing.unitCost);
      const nextStock = Number((oldStock + body.amount).toFixed(3));
      const effectiveUnitCost =
        body.unitCost !== undefined ? body.unitCost : oldUnitCost;
      // Weighted Moving Average valuation aligned with ai-service policy
      const movingAvgUnitCost =
        body.unitCost !== undefined
          ? nextStock > 0
            ? Math.round(
                ((oldStock * oldUnitCost + body.amount * body.unitCost) /
                  nextStock) *
                  100
              ) / 100
            : body.unitCost
          : undefined;

      const ing = await tx.ingredient.update({
        where: { id },
        data: {
          physicalStock: nextStock,
          lastRestockDate: now,
          ...(movingAvgUnitCost !== undefined ? { unitCost: movingAvgUnitCost } : {}),
        },
      });

      await tx.inventoryLog.create({
        data: {
          id: createShortId20("LOG"),
          ingredientId: id,
          mutationType: StockMutationType.RESTOCK,
          qtyChange: Number(body.amount.toFixed(3)),
          unitCostRecorded: effectiveUnitCost,
          performedBy: body.performedBy ?? user.fullName,
          notes: body.notes || "Restock masuk ke outlet",
          createdAt: now,
        },
      });

      return ing;
    });

    if (!updated) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    return ok({ ingredient: serializeIngredient(updated) });
  }
);
