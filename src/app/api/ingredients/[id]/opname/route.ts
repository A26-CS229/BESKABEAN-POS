import { StockMutationType } from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import {
  createShortId20,
  serializeIngredient,
  serializeOpnameRecord,
} from "@/lib/pos-serializers";
import { opnameSchema, parseBody } from "@/lib/validation";

export const POST = withErrorHandler(
  "POST /api/ingredients/[id]/opname",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireRole(["owner", "developer"], "Stock Opname");
    const { id } = await context.params;
    const body = await parseBody(opnameSchema, req);

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const systemStock = Number(existing.physicalStock);
      const reservedStock = Number(existing.reservedStock);
      const physicalStock = Number(body.physicalStock.toFixed(3));
      if (physicalStock < reservedStock) {
        throw new AppError(
          "VALIDATION_ERROR",
          `Stok fisik opname (${physicalStock} ${existing.unit}) tidak boleh lebih kecil dari stok yang sedang direservasi (${reservedStock} ${existing.unit}).`,
          400,
          [
            {
              field: "physicalStock",
              message: "Stok fisik tidak boleh lebih kecil dari stok yang direservasi.",
            },
          ]
        );
      }
      const difference = Number((physicalStock - systemStock).toFixed(3));
      const notes =
        body.notes ||
        (difference === 0 ? "Sesuai (Match)" : "Penyesuaian stock opname");
      const performedBy = body.performedBy || user.fullName;
      const now = new Date();

      const updatedIng = await tx.ingredient.update({
        where: { id },
        data: { physicalStock },
      });

      const createdLog = await tx.inventoryLog.create({
        data: {
          id: createShortId20("OPN"),
          ingredientId: id,
          mutationType: StockMutationType.OPNAME_DIFF,
          qtyChange: difference,
          unitCostRecorded: existing.unitCost,
          systemStock,
          physicalStock,
          performedBy,
          notes,
          createdAt: now,
        },
        include: { ingredient: true },
      });

      return {
        ingredient: serializeIngredient(updatedIng),
        opnameRecord: serializeOpnameRecord(createdLog),
      };
    });

    if (!result) {
      throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
    }

    return ok(result, 201);
  }
);
