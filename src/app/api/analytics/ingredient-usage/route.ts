import { NextRequest, connection } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { ingredientUsageQuerySchema, parseQuery } from "@/lib/validation";

interface DailyUsageRawRow {
  usage_date: string;
  ingredient_id: string;
  ingredient_name: string;
  unit: string;
  deduct_qty: number;
  deduct_cost: number;
  waste_qty: number;
  waste_cost: number;
  opname_deficit_qty: number;
  opname_deficit_cost: number;
  opname_surplus_qty: number;
  opname_surplus_value: number;
}

const r2 = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

const r3 = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
};

export const GET = withErrorHandler(
  "GET /api/analytics/ingredient-usage",
  async (request: NextRequest) => {
    await connection();
    await requireRole(["owner", "developer"], "Analitik Pemakaian Bahan");

    const query = parseQuery(
      ingredientUsageQuerySchema,
      request.nextUrl.searchParams
    );

    if (query.ingredientId) {
      const exists = await prisma.ingredient.findUnique({
        where: { id: query.ingredientId },
        select: { id: true },
      });
      if (!exists) {
        throw new AppError("NOT_FOUND", "Bahan baku tidak ditemukan.", 404);
      }
    }

    const filters: Prisma.Sql[] = [
      Prisma.sql`il.mutation_type IN ('DEDUCT', 'WASTE', 'OPNAME_DIFF')`,
      Prisma.sql`(il.mutation_type <> 'DEDUCT' OR o.order_id IS NULL OR o.status <> 'CANCELLED')`,
    ];

    if (query.ingredientId) {
      filters.push(Prisma.sql`il.ingredient_id = ${query.ingredientId}`);
    }
    if (query.from) {
      const startTs = new Date(`${query.from}T00:00:00+07:00`);
      filters.push(Prisma.sql`il.timestamp >= ${startTs}`);
    }
    if (query.to) {
      const nextDay = new Date(new Date(`${query.to}T00:00:00+07:00`).getTime() + 86_400_000);
      filters.push(Prisma.sql`il.timestamp < ${nextDay}`);
    }

    const whereClause = Prisma.join(filters, " AND ");

    const rows = await prisma.$queryRaw<DailyUsageRawRow[]>`
      SELECT
        TO_CHAR(il.timestamp AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS usage_date,
        il.ingredient_id,
        i.ingredient_name,
        i.unit::TEXT AS unit,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'DEDUCT' THEN ABS(il.qty_change) ELSE 0 END), 0)::FLOAT AS deduct_qty,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'DEDUCT' THEN ABS(il.qty_change) * il.unit_cost_recorded ELSE 0 END), 0)::FLOAT AS deduct_cost,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'WASTE' THEN ABS(il.qty_change) ELSE 0 END), 0)::FLOAT AS waste_qty,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'WASTE' THEN ABS(il.qty_change) * il.unit_cost_recorded ELSE 0 END), 0)::FLOAT AS waste_cost,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'OPNAME_DIFF' AND il.qty_change < 0 THEN ABS(il.qty_change) ELSE 0 END), 0)::FLOAT AS opname_deficit_qty,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'OPNAME_DIFF' AND il.qty_change < 0 THEN ABS(il.qty_change) * il.unit_cost_recorded ELSE 0 END), 0)::FLOAT AS opname_deficit_cost,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'OPNAME_DIFF' AND il.qty_change > 0 THEN il.qty_change ELSE 0 END), 0)::FLOAT AS opname_surplus_qty,
        COALESCE(SUM(CASE WHEN il.mutation_type = 'OPNAME_DIFF' AND il.qty_change > 0 THEN il.qty_change * il.unit_cost_recorded ELSE 0 END), 0)::FLOAT AS opname_surplus_value
      FROM inventory_logs il
      INNER JOIN ingredients i ON i.ingredient_id = il.ingredient_id
      LEFT JOIN orders o ON o.order_id = il.reference_order_id
      WHERE ${whereClause}
      GROUP BY 1, il.ingredient_id, i.ingredient_name, i.unit
      ORDER BY usage_date ASC, il.ingredient_id ASC
    `;

    const normalizeUnitLabel = (raw: string): "gr" | "ml" | "pcs" => {
      const lowered = raw.trim().toLowerCase();
      if (lowered === "ml") return "ml";
      if (lowered === "pcs") return "pcs";
      return "gr";
    };

    const dailyUsage = rows.map((row) => ({
      date: row.usage_date,
      ingredientId: row.ingredient_id,
      ingredientName: row.ingredient_name,
      unit: normalizeUnitLabel(row.unit),
      deductQty: r3(row.deduct_qty),
      deductCost: r2(row.deduct_cost),
      wasteQty: r3(row.waste_qty),
      wasteCost: r2(row.waste_cost),
      opnameDeficitQty: r3(row.opname_deficit_qty),
      opnameDeficitCost: r2(row.opname_deficit_cost),
      opnameSurplusQty: r3(row.opname_surplus_qty),
      opnameSurplusValue: r2(row.opname_surplus_value),
    }));

    const totals = dailyUsage.reduce(
      (acc, item) => ({
        deductQty: r3(acc.deductQty + item.deductQty),
        deductCost: r2(acc.deductCost + item.deductCost),
        wasteQty: r3(acc.wasteQty + item.wasteQty),
        wasteCost: r2(acc.wasteCost + item.wasteCost),
        opnameDeficitQty: r3(acc.opnameDeficitQty + item.opnameDeficitQty),
        opnameDeficitCost: r2(acc.opnameDeficitCost + item.opnameDeficitCost),
        opnameSurplusQty: r3(acc.opnameSurplusQty + item.opnameSurplusQty),
        opnameSurplusValue: r2(acc.opnameSurplusValue + item.opnameSurplusValue),
      }),
      {
        deductQty: 0,
        deductCost: 0,
        wasteQty: 0,
        wasteCost: 0,
        opnameDeficitQty: 0,
        opnameDeficitCost: 0,
        opnameSurplusQty: 0,
        opnameSurplusValue: 0,
      }
    );

    return ok({
      filters: {
        ingredientId: query.ingredientId ?? null,
        from: query.from ?? null,
        to: query.to ?? null,
      },
      summary: totals,
      dailyUsage,
    });
  }
);
