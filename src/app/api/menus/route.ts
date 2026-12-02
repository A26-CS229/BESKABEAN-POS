import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createShortId10, serializeMenu } from "@/lib/pos-serializers";
import type { RecipeItem } from "@/types";

interface CreateMenuBody {
  name: string;
  category?: string;
  price?: number;
  description?: string;
  imageUrl?: string;
  available?: boolean;
  recipe?: RecipeItem[];
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CreateMenuBody;
    const name = body.name?.trim();
    if (!name) {
      return NextResponse.json(
        { error: "Nama menu wajib diisi." },
        { status: 400 }
      );
    }

    const recipeItems = Array.isArray(body.recipe) ? body.recipe : [];
    const ingredientIds = [...new Set(recipeItems.map((r) => r.ingredientId))];
    const ingredients =
      ingredientIds.length > 0
        ? await prisma.ingredient.findMany({
            where: { id: { in: ingredientIds } },
          })
        : [];
    const ingMap = new Map(ingredients.map((i) => [i.id, i]));

    const created = await prisma.menu.create({
      data: {
        id: createShortId10("MN"),
        name,
        category: body.category ?? "Signature Coffee",
        unitPrice: Math.max(0, Number(body.price) || 0),
        description: body.description?.trim() || null,
        imageUrl: body.imageUrl?.trim() || null,
        isActive: body.available ?? true,
        recipes: {
          create: recipeItems
            .filter((r) => ingMap.has(r.ingredientId) && Number(r.amount) > 0)
            .map((r, idx) => ({
              id: createShortId10("RCP", idx),
              ingredientId: r.ingredientId,
              qtyRequired: Number(r.amount),
              unit: ingMap.get(r.ingredientId)!.unit,
            })),
        },
      },
      include: { recipes: { orderBy: { id: "asc" } } },
    });

    return NextResponse.json(
      { menuItem: serializeMenu(created) },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/menus error:", error);
    return NextResponse.json(
      { error: "Gagal menambahkan menu baru." },
      { status: 500 }
    );
  }
}
