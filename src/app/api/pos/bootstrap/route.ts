import { NextResponse, connection } from "next/server";
import { OrderStatus, StockMutationType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { BASELINE_DAILY_USAGE_BY_INGREDIENT } from "@/lib/pos-baseline";
import {
  serializeIngredient,
  serializeMenu,
  serializeOpnameRecord,
  serializeOrder,
} from "@/lib/pos-serializers";

export async function GET() {
  await connection();

  try {
    const [
      ingredientsRaw,
      menusRaw,
      recentOrdersRaw,
      opnameLogsRaw,
      completedAgg,
      totalOrdersCount,
      dailyUsageRows,
    ] = await Promise.all([
      prisma.ingredient.findMany({ orderBy: { id: "asc" } }),
      prisma.menu.findMany({
        include: { recipes: { orderBy: { id: "asc" } } },
        orderBy: { id: "asc" },
      }),
      prisma.order.findMany({
        include: { items: true },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      prisma.inventoryLog.findMany({
        where: { mutationType: StockMutationType.OPNAME_DIFF },
        include: { ingredient: true },
        orderBy: { createdAt: "desc" },
        take: 120,
      }),
      prisma.order.aggregate({
        where: { status: OrderStatus.COMPLETED },
        _sum: { totalAmount: true, totalHpp: true },
        _count: { _all: true },
      }),
      prisma.order.count(),
      prisma.$queryRaw<Array<{ ingredient_id: string; avg_daily: unknown }>>`
        SELECT
          ingredient_id,
          ABS(SUM(qty_change)) / GREATEST(COUNT(DISTINCT DATE(timestamp AT TIME ZONE 'Asia/Jakarta')), 1) AS avg_daily
        FROM inventory_logs
        WHERE mutation_type IN ('DEDUCT', 'WASTE', 'OPNAME_DIFF')
        GROUP BY ingredient_id
      `,
    ]);

    const dailyUsageByIngredient: Record<string, number> = {
      ...BASELINE_DAILY_USAGE_BY_INGREDIENT,
    };
    for (const row of dailyUsageRows) {
      const parsed = Number(row.avg_daily);
      if (Number.isFinite(parsed) && parsed > 0) {
        dailyUsageByIngredient[row.ingredient_id] = Number(parsed.toFixed(1));
      }
    }

    return NextResponse.json({
      ingredients: ingredientsRaw.map(serializeIngredient),
      menuItems: menusRaw.map(serializeMenu),
      orders: recentOrdersRaw.map(serializeOrder),
      opnameRecords: opnameLogsRaw.map(serializeOpnameRecord),
      stats: {
        totalRevenue: Number(completedAgg._sum.totalAmount ?? 0),
        totalHPP: Number(completedAgg._sum.totalHpp ?? 0),
        completedOrdersCount: completedAgg._count._all,
        totalOrdersCount,
      },
      dailyUsageByIngredient,
    });
  } catch (error) {
    console.error("GET /api/pos/bootstrap error:", error);
    return NextResponse.json(
      { error: "Gagal memuat data POS dari PostgreSQL." },
      { status: 500 }
    );
  }
}
