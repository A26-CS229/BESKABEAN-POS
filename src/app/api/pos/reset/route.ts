import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  BASELINE_INGREDIENTS,
  BASELINE_MENUS,
  BASELINE_RECIPES,
} from "@/lib/pos-baseline";

const DEMO_CUTOFF = new Date("2026-01-01T00:00:00+07:00");

export async function POST() {
  try {
    await prisma.$transaction(async (tx) => {
      const baselineIngIds = BASELINE_INGREDIENTS.map((i) => i.id);
      const baselineMenuIds = BASELINE_MENUS.map((m) => m.id);

      await tx.inventoryLog.deleteMany({
        where: { createdAt: { gte: DEMO_CUTOFF } },
      });
      await tx.order.deleteMany({
        where: { createdAt: { gte: DEMO_CUTOFF } },
      });

      await tx.recipe.deleteMany({
        where: {
          OR: [
            { menuId: { notIn: baselineMenuIds } },
            { ingredientId: { notIn: baselineIngIds } },
          ],
        },
      });
      await tx.menu.deleteMany({
        where: { id: { notIn: baselineMenuIds } },
      });
      await tx.ingredient.deleteMany({
        where: { id: { notIn: baselineIngIds } },
      });

      for (const ing of BASELINE_INGREDIENTS) {
        await tx.ingredient.upsert({
          where: { id: ing.id },
          update: {
            name: ing.name,
            category: ing.category,
            unit: ing.unit,
            unitCost: ing.unitCost,
            physicalStock: ing.physicalStock,
            reservedStock: ing.reservedStock,
            reorderPoint: ing.reorderPoint,
            shelfLifeDays: ing.shelfLifeDays,
            supplierLeadTimeDays: ing.supplierLeadTimeDays,
            lastRestockDate: new Date(`${ing.lastRestockDate}T08:00:00+07:00`),
          },
          create: {
            id: ing.id,
            name: ing.name,
            category: ing.category,
            unit: ing.unit,
            unitCost: ing.unitCost,
            physicalStock: ing.physicalStock,
            reservedStock: ing.reservedStock,
            reorderPoint: ing.reorderPoint,
            shelfLifeDays: ing.shelfLifeDays,
            supplierLeadTimeDays: ing.supplierLeadTimeDays,
            lastRestockDate: new Date(`${ing.lastRestockDate}T08:00:00+07:00`),
          },
        });
      }

      for (const menu of BASELINE_MENUS) {
        await tx.menu.upsert({
          where: { id: menu.id },
          update: {
            name: menu.name,
            category: menu.category,
            unitPrice: menu.unitPrice,
            description: menu.description,
            imageUrl: menu.imageUrl,
            isActive: menu.isActive,
          },
          create: {
            id: menu.id,
            name: menu.name,
            category: menu.category,
            unitPrice: menu.unitPrice,
            description: menu.description,
            imageUrl: menu.imageUrl,
            isActive: menu.isActive,
          },
        });
      }

      for (const rcp of BASELINE_RECIPES) {
        await tx.recipe.upsert({
          where: {
            menuId_ingredientId: {
              menuId: rcp.menuId,
              ingredientId: rcp.ingredientId,
            },
          },
          update: {
            qtyRequired: rcp.qtyRequired,
            unit: rcp.unit,
          },
          create: {
            id: rcp.id,
            menuId: rcp.menuId,
            ingredientId: rcp.ingredientId,
            qtyRequired: rcp.qtyRequired,
            unit: rcp.unit,
          },
        });
      }
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("POST /api/pos/reset error:", error);
    return NextResponse.json(
      { error: "Gagal mereset data simulasi ke baseline." },
      { status: 500 }
    );
  }
}
