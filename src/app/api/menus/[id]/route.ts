import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createShortId10, serializeMenu } from "@/lib/pos-serializers";
import type { RecipeItem } from "@/types";

interface UpdateMenuBody {
  name?: string;
  category?: string;
  price?: number;
  description?: string;
  imageUrl?: string;
  available?: boolean;
  recipe?: RecipeItem[];
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as UpdateMenuBody;

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.menu.findUnique({ where: { id } });
      if (!existing) return null;

      if (Array.isArray(body.recipe)) {
        const ingredientIds = [
          ...new Set(body.recipe.map((r) => r.ingredientId)),
        ];
        const ingredients =
          ingredientIds.length > 0
            ? await tx.ingredient.findMany({
                where: { id: { in: ingredientIds } },
              })
            : [];
        const ingMap = new Map(ingredients.map((i) => [i.id, i]));

        await tx.recipe.deleteMany({ where: { menuId: id } });

        const validRecipes = body.recipe.filter(
          (r) => ingMap.has(r.ingredientId) && Number(r.amount) > 0
        );
        if (validRecipes.length > 0) {
          await tx.recipe.createMany({
            data: validRecipes.map((r, idx) => ({
              id: createShortId10("RCP", idx),
              menuId: id,
              ingredientId: r.ingredientId,
              qtyRequired: Number(r.amount),
              unit: ingMap.get(r.ingredientId)!.unit,
            })),
          });
        }
      }

      return tx.menu.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name.trim() } : {}),
          ...(body.category !== undefined ? { category: body.category } : {}),
          ...(body.price !== undefined
            ? { unitPrice: Math.max(0, Number(body.price) || 0) }
            : {}),
          ...(body.description !== undefined
            ? { description: body.description?.trim() || null }
            : {}),
          ...(body.imageUrl !== undefined
            ? { imageUrl: body.imageUrl?.trim() || null }
            : {}),
          ...(body.available !== undefined ? { isActive: body.available } : {}),
        },
        include: { recipes: { orderBy: { id: "asc" } } },
      });
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Menu tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ menuItem: serializeMenu(updated) });
  } catch (error) {
    console.error("PATCH /api/menus/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui menu dan resep." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await prisma.menu.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/menus/[id] error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus menu (kemungkinan masih dipakai di riwayat pesanan)." },
      { status: 400 }
    );
  }
}
