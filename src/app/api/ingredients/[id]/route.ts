import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  serializeIngredient,
  toPrismaIngredientCategory,
} from "@/lib/pos-serializers";
import type { IngredientCategory } from "@/types";

interface UpdateIngredientBody {
  name?: string;
  category?: IngredientCategory;
  stock?: number;
  unit?: string;
  minStock?: number;
  costPerUnit?: number;
  lastRestockDate?: string;
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as UpdateIngredientBody;

    const updated = await prisma.ingredient.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.category !== undefined
          ? { category: toPrismaIngredientCategory(body.category) }
          : {}),
        ...(body.unit !== undefined
          ? { unit: toPrismaIngredientUnit(body.unit) }
          : {}),
        ...(body.stock !== undefined
          ? { physicalStock: Math.max(0, Number(body.stock) || 0) }
          : {}),
        ...(body.minStock !== undefined
          ? { reorderPoint: Math.max(0, Number(body.minStock) || 0) }
          : {}),
        ...(body.costPerUnit !== undefined
          ? { unitCost: Math.max(0, Number(body.costPerUnit) || 0) }
          : {}),
        ...(body.lastRestockDate !== undefined
          ? { lastRestockDate: new Date(`${body.lastRestockDate}T08:00:00+07:00`) }
          : {}),
      },
    });

    return NextResponse.json({ ingredient: serializeIngredient(updated) });
  } catch (error) {
    console.error("PATCH /api/ingredients/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui bahan baku." },
      { status: 500 }
    );
  }
}
