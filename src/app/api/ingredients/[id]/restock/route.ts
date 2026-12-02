import { NextResponse } from "next/server";
import { StockMutationType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { createShortId20, serializeIngredient } from "@/lib/pos-serializers";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as { amount?: number; notes?: string };
    const amount = Number(body.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Jumlah restock harus lebih dari 0." },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const now = new Date();
      const nextStock = Number((Number(existing.physicalStock) + amount).toFixed(3));

      const ing = await tx.ingredient.update({
        where: { id },
        data: {
          physicalStock: nextStock,
          lastRestockDate: now,
        },
      });

      await tx.inventoryLog.create({
        data: {
          id: createShortId20("LOG"),
          ingredientId: id,
          mutationType: StockMutationType.RESTOCK,
          qtyChange: amount,
          unitCostRecorded: existing.unitCost,
          performedBy: "Roastery Palembang",
          notes: body.notes?.trim() || "Restock masuk ke outlet",
          createdAt: now,
        },
      });

      return ing;
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Bahan baku tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ingredient: serializeIngredient(updated) });
  } catch (error) {
    console.error("POST /api/ingredients/[id]/restock error:", error);
    return NextResponse.json(
      { error: "Gagal melakukan restock bahan baku." },
      { status: 500 }
    );
  }
}
