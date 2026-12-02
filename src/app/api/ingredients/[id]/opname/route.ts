import { NextResponse } from "next/server";
import { StockMutationType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  createShortId20,
  serializeIngredient,
  serializeOpnameRecord,
} from "@/lib/pos-serializers";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      physicalStock?: number;
      notes?: string;
      performedBy?: string;
    };
    const physicalStock = Number(body.physicalStock);

    if (!Number.isFinite(physicalStock) || physicalStock < 0) {
      return NextResponse.json(
        { error: "Kuantitas fisik harus berupa angka non-negatif." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${id} FOR UPDATE`;
      const existing = await tx.ingredient.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const systemStock = Number(existing.physicalStock);
      const difference = Number((physicalStock - systemStock).toFixed(3));
      const notes =
        body.notes?.trim() ||
        (difference === 0 ? "Sesuai (Match)" : "Penyesuaian stock opname");
      const performedBy = body.performedBy?.trim() || "Barista / PIC Cabang";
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
      return NextResponse.json(
        { error: "Bahan baku tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("POST /api/ingredients/[id]/opname error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan stock opname." },
      { status: 500 }
    );
  }
}
