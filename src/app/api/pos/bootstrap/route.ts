import { connection } from "next/server";
import { OrderStatus, StockMutationType } from "@/generated/prisma/enums";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/guard";
import { canViewFullOwnerDashboard } from "@/lib/auth/roles";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  serializeIngredient,
  serializeMenu,
  serializeOpnameRecord,
  serializeOrder,
} from "@/lib/pos-serializers";
import { calculateMenuHppWithMargin } from "@/lib/services/hppService";
import { getDailyUsageMap } from "@/lib/services/usageService";

const round2 = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export const GET = withErrorHandler("GET /api/pos/bootstrap", async () => {
  await connection();
  const user = await requireAuth();
  const canSeeFinancials = canViewFullOwnerDashboard(user.role);

  const [
    ingredientsRaw,
    menusRaw,
    recentOrdersRaw,
    opnameLogsRaw,
    completedAgg,
    totalOrdersCount,
    dailyUsageByIngredient,
  ] = await Promise.all([
    prisma.ingredient.findMany({ orderBy: { id: "asc" } }),
    prisma.menu.findMany({
      include: { recipes: { orderBy: { id: "asc" } } },
      orderBy: { id: "asc" },
    }),
    prisma.order.findMany({
      include: { items: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
    }),
    canSeeFinancials
      ? prisma.inventoryLog.findMany({
          where: { mutationType: StockMutationType.OPNAME_DIFF },
          include: { ingredient: true },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 120,
        })
      : Promise.resolve([]),
    canSeeFinancials
      ? prisma.order.aggregate({
          where: { status: OrderStatus.COMPLETED },
          _sum: { totalAmount: true, totalHpp: true },
          _count: { _all: true },
        })
      : prisma.order
          .count({ where: { status: OrderStatus.COMPLETED } })
          .then((count) => ({
            _sum: { totalAmount: null, totalHpp: null },
            _count: { _all: count },
          })),
    prisma.order.count(),
    canSeeFinancials ? getDailyUsageMap() : Promise.resolve({}),
  ]);

  const costMap = new Map(
    ingredientsRaw.map((i) => [
      i.id,
      {
        id: i.id,
        name: i.name,
        unit: fromPrismaIngredientUnit(i.unit),
        unitCost: Number(i.unitCost),
      },
    ])
  );

  const ingredients = ingredientsRaw.map((row) => {
    const serialized = serializeIngredient(row);
    if (!canSeeFinancials) {
      return { ...serialized, costPerUnit: 0 };
    }
    return serialized;
  });

  const menuItems = menusRaw.map((menu) => {
    const serialized = serializeMenu(menu);
    if (!canSeeFinancials) {
      return serialized;
    }
    const hpp = calculateMenuHppWithMargin(
      serialized.price,
      menu.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        qtyRequired: Number(r.qtyRequired),
      })),
      costMap
    );
    return {
      ...serialized,
      hppPerUnit: hpp.hppPerUnit,
      grossMargin: hpp.grossMargin,
      marginPct: hpp.marginPct,
    };
  });

  const orders = recentOrdersRaw.map((row) => {
    const serialized = serializeOrder(row);
    if (!canSeeFinancials) {
      return {
        ...serialized,
        totalHPP: 0,
        items: serialized.items.map((it) => ({ ...it, hppPerUnit: 0 })),
      };
    }
    return serialized;
  });

  return ok({
    ingredients,
    menuItems,
    orders,
    opnameRecords: opnameLogsRaw.map(serializeOpnameRecord),
    stats: {
      totalRevenue: canSeeFinancials
        ? round2(completedAgg._sum.totalAmount ?? 0)
        : 0,
      totalHPP: canSeeFinancials ? round2(completedAgg._sum.totalHpp ?? 0) : 0,
      completedOrdersCount: completedAgg._count._all,
      totalOrdersCount,
    },
    dailyUsageByIngredient,
  });
});
