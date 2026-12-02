import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  createShortId10,
  serializeIngredient,
  toPrismaIngredientCategory,
} from "@/lib/pos-serializers";
import type { IngredientCategory } from "@/types";

interface CreateIngredientBody {
  name: string;
  category?: IngredientCategory;
  stock?: number;
  unit?: string;
  minStock?: number;
  costPerUnit?: number;
  lastRestockDate?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CreateIngredientBody;
    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json(
        { error: "Nama bahan baku wajib diisi." },
        { status: 400 }
      );
    }

    const created = await prisma.ingredient.create({
      data: {
        id: createShortId10("ING"),
        name,
        category: toPrismaIngredientCategory(body.category ?? "other"),
        unit: toPrismaIngredientUnit(body.unit ?? "gr"),
        unitCost: Math.max(0, Number(body.costPerUnit) || 0),
        shelfLifeDays: 30,
        physicalStock: Math.max(0, Number(body.stock) || 0),
        reservedStock: 0,
        reorderPoint: Math.max(0, Number(body.minStock) || 0),
        supplierLeadTimeDays: 3,
        lastRestockDate: body.lastRestockDate
          ? new Date(`${body.lastRestockDate}T08:00:00+07:00`)
          : new Date(),
      },
    });

    return NextResponse.json(
      { ingredient: serializeIngredient(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/ingredients error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan bahan baku." },
      { status: 500 }
    );
  }
}
