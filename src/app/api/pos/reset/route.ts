import { timingSafeEqual } from "crypto";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { getCurrentSessionUser } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import {
  BASELINE_INGREDIENTS,
  BASELINE_MENUS,
  BASELINE_RECIPES,
} from "@/lib/pos-baseline";

const DEMO_CUTOFF = new Date("2026-01-01T00:00:00+07:00");

export function verifyDemoResetAccess(req: Request): void {
  const isEnabled = process.env.ENABLE_DEMO_RESET === "true";
  const expectedToken = process.env.ADMIN_RESET_TOKEN?.trim() ?? "";
  const providedToken = req.headers.get("x-admin-token")?.trim() ?? "";

  if (!isEnabled || expectedToken.length === 0) {
    throw new AppError(
      "FORBIDDEN",
      "Endpoint reset demo dinonaktifkan pada lingkungan ini.",
      403
    );
  }

  const expectedBuf = Buffer.from(expectedToken, "utf8");
  const providedBuf = Buffer.from(providedToken, "utf8");
  const isMatch =
    expectedBuf.length === providedBuf.length &&
    timingSafeEqual(expectedBuf, providedBuf);

  if (!isMatch) {
    throw new AppError(
      "FORBIDDEN",
      "Akses ditolak. Token admin tidak valid untuk menjalankan reset data demo.",
      403
    );
  }
}

export const POST = withErrorHandler(
  "POST /api/pos/reset",
  async (req: Request) => {
    const sessionUser = await getCurrentSessionUser();
    const hasAdminTokenHeader = Boolean(req.headers.get("x-admin-token")?.trim());

    if (sessionUser?.role === "developer") {
      // Fail-closed in production: developer reset requires explicit ENABLE_DEMO_RESET=true
      if (
        process.env.NODE_ENV === "production" &&
        process.env.ENABLE_DEMO_RESET !== "true"
      ) {
        throw new AppError(
          "FORBIDDEN",
          "Endpoint reset demo dinonaktifkan pada lingkungan produksi.",
          403
        );
      }
    } else if (hasAdminTokenHeader) {
      verifyDemoResetAccess(req);
    } else if (sessionUser) {
      throw new AppError(
        "FORBIDDEN",
        "Akses ditolak. Hanya peran Developer atau token admin valid yang dapat mereset data demo.",
        403
      );
    } else {
      verifyDemoResetAccess(req);
    }

    await prisma.$transaction(async (tx) => {
      const baselineIngIds = BASELINE_INGREDIENTS.map((i) => i.id);
      const baselineMenuIds = BASELINE_MENUS.map((m) => m.id);

      await tx.inventoryLog.deleteMany({
        where: {
          OR: [
            { createdAt: { gte: DEMO_CUTOFF } },
            { ingredientId: { notIn: baselineIngIds } },
            {
              referenceOrder: {
                is: {
                  OR: [
                    { createdAt: { gte: DEMO_CUTOFF } },
                    { items: { some: { menuId: { notIn: baselineMenuIds } } } },
                  ],
                },
              },
            },
          ],
        },
      });
      await tx.order.deleteMany({
        where: {
          OR: [
            { createdAt: { gte: DEMO_CUTOFF } },
            { items: { some: { menuId: { notIn: baselineMenuIds } } } },
          ],
        },
      });

      await tx.recipe.deleteMany({
        where: {
          NOT: {
            OR: BASELINE_RECIPES.map((r) => ({
              menuId: r.menuId,
              ingredientId: r.ingredientId,
            })),
          },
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
    }, { maxWait: 10_000, timeout: 30_000 });

    return ok({ message: "Data simulasi berhasil direset ke baseline." });
  }
);
