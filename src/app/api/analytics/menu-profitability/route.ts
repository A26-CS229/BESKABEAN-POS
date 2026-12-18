import { NextRequest, connection } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { menuProfitabilityQuerySchema, parseQuery } from "@/lib/validation";

interface MenuProfitabilityRow {
  year: number;
  menu_id: string;
  menu_name: string;
  category: string;
  semester: string;
  qty_sold: number;
  gross_revenue: number;
  total_hpp_teoritis: number;
  total_net_margin: number;
  avg_hpp_per_unit: number;
  gross_margin_pct: number;
  net_margin_pct: number;
}

const r2 = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
};

function normalizeSemester(raw?: string): string | null {
  if (!raw) return null;
  if (raw === "H1") return "H1 (Jan-Jun)";
  if (raw === "H2") return "H2 (Jul-Des)";
  return raw;
}

export const GET = withErrorHandler(
  "GET /api/analytics/menu-profitability",
  async (request: NextRequest) => {
    await connection();
    await requireRole(["owner", "developer"], "Analitik Profitabilitas Menu");

    const query = parseQuery(
      menuProfitabilityQuerySchema,
      request.nextUrl.searchParams
    );
    const semesterFilter = normalizeSemester(query.semester);

    const orderFilters: Prisma.Sql[] = [Prisma.sql`o.status = 'COMPLETED'`];
    if (query.year !== undefined) {
      if (query.year >= 2000 && query.year <= 2100) {
        const startMonth = semesterFilter === "H2 (Jul-Des)" ? "07" : "01";
        const endYear = semesterFilter === "H1 (Jan-Jun)" ? query.year : query.year + 1;
        const endMonth = semesterFilter === "H1 (Jan-Jun)" ? "07" : "01";
        const startTs = new Date(`${query.year}-${startMonth}-01T00:00:00+07:00`);
        const endExclusiveTs = new Date(`${endYear}-${endMonth}-01T00:00:00+07:00`);
        orderFilters.push(
          Prisma.sql`o.created_at >= ${startTs} AND o.created_at < ${endExclusiveTs}`
        );
      } else {
        orderFilters.push(
          Prisma.sql`EXTRACT(YEAR FROM (o.created_at AT TIME ZONE 'Asia/Jakarta'))::INT = ${query.year}`
        );
        if (semesterFilter === "H1 (Jan-Jun)") {
          orderFilters.push(
            Prisma.sql`EXTRACT(MONTH FROM (o.created_at AT TIME ZONE 'Asia/Jakarta')) <= 6`
          );
        } else if (semesterFilter === "H2 (Jul-Des)") {
          orderFilters.push(
            Prisma.sql`EXTRACT(MONTH FROM (o.created_at AT TIME ZONE 'Asia/Jakarta')) >= 7`
          );
        }
      }
    } else if (semesterFilter === "H1 (Jan-Jun)") {
      orderFilters.push(
        Prisma.sql`EXTRACT(MONTH FROM (o.created_at AT TIME ZONE 'Asia/Jakarta')) <= 6`
      );
    } else if (semesterFilter === "H2 (Jul-Des)") {
      orderFilters.push(
        Prisma.sql`EXTRACT(MONTH FROM (o.created_at AT TIME ZONE 'Asia/Jakarta')) >= 7`
      );
    }
    const orderWhereSql = Prisma.join(orderFilters, " AND ");

    // Always compute from immutable checkout snapshots (`order_items.hpp_per_unit`) so
    // subsequent recipe edits never rewrite historical HPP, and divide net margin by net revenue.
    const source = "live_query" as const;
    const rows = await prisma.$queryRaw<MenuProfitabilityRow[]>`
      WITH order_totals AS (
        SELECT
          o.order_id,
          o.order_channel::TEXT AS order_channel,
          o.discount_amount,
          CASE o.order_channel::TEXT
            WHEN 'Takeaway' THEN 1000.00
            WHEN 'Online Delivery' THEN 1500.00
            ELSE 0.00
          END AS packaging_extra_cost,
          CASE
            WHEN EXTRACT(MONTH FROM (o.created_at AT TIME ZONE 'Asia/Jakarta')) <= 6 THEN 'H1 (Jan-Jun)'
            ELSE 'H2 (Jul-Des)'
          END AS semester,
          EXTRACT(YEAR FROM (o.created_at AT TIME ZONE 'Asia/Jakarta'))::INT AS year,
          SUM(oi.subtotal) AS order_gross_revenue
        FROM orders o
        INNER JOIN order_items oi ON oi.order_id = o.order_id
        WHERE ${orderWhereSql}
        GROUP BY o.order_id, o.order_channel, o.discount_amount, o.created_at
      ),
      item_enriched AS (
        SELECT
          ot.year,
          ot.semester,
          oi.menu_id,
          COALESCE(m.menu_name, oi.menu_name) AS menu_name,
          COALESCE(m.category, 'Lainnya') AS category,
          oi.qty,
          oi.subtotal,
          GREATEST(
            0,
            oi.subtotal - COALESCE(ot.discount_amount * (oi.subtotal / NULLIF(ot.order_gross_revenue, 0)), 0)
          ) AS item_net_revenue,
          (oi.qty * oi.hpp_per_unit) AS item_hpp_teoritis,
          (
            GREATEST(
              0,
              oi.subtotal - COALESCE(ot.discount_amount * (oi.subtotal / NULLIF(ot.order_gross_revenue, 0)), 0)
            )
            - (oi.qty * oi.hpp_per_unit)
            - COALESCE(ot.packaging_extra_cost * (oi.subtotal / NULLIF(ot.order_gross_revenue, 0)), 0)
            - CASE WHEN ot.order_channel = 'Online Delivery' THEN oi.subtotal * 0.20 ELSE 0 END
          ) AS item_net_margin
        FROM order_items oi
        INNER JOIN order_totals ot ON ot.order_id = oi.order_id
        LEFT JOIN menus m ON m.menu_id = oi.menu_id
      )
      SELECT
        ie.year,
        ie.menu_id,
        MAX(ie.menu_name) AS menu_name,
        MAX(ie.category) AS category,
        ie.semester,
        SUM(ie.qty)::INT AS qty_sold,
        ROUND(SUM(ie.subtotal), 2)::FLOAT AS gross_revenue,
        ROUND(SUM(ie.item_hpp_teoritis), 2)::FLOAT AS total_hpp_teoritis,
        ROUND(SUM(ie.item_net_margin), 2)::FLOAT AS total_net_margin,
        ROUND(SUM(ie.item_hpp_teoritis) / NULLIF(SUM(ie.qty), 0), 2)::FLOAT AS avg_hpp_per_unit,
        ROUND((SUM(ie.item_net_revenue) - SUM(ie.item_hpp_teoritis)) / NULLIF(SUM(ie.item_net_revenue), 0) * 100, 2)::FLOAT AS gross_margin_pct,
        ROUND(SUM(ie.item_net_margin) / NULLIF(SUM(ie.item_net_revenue), 0) * 100, 2)::FLOAT AS net_margin_pct
      FROM item_enriched ie
      GROUP BY ie.year, ie.menu_id, ie.semester
      ORDER BY year DESC, semester ASC, gross_revenue DESC
    `;

    return ok({
      source,
      filters: {
        year: query.year ?? null,
        semester: semesterFilter,
      },
      items: rows.map((row) => ({
        year: Number(row.year),
        menuId: row.menu_id,
        menuName: row.menu_name,
        category: row.category,
        semester: row.semester,
        qtySold: Number(row.qty_sold),
        grossRevenue: r2(row.gross_revenue),
        totalHppTeoritis: r2(row.total_hpp_teoritis),
        totalNetMargin: r2(row.total_net_margin),
        avgHppPerUnit: r2(row.avg_hpp_per_unit),
        grossMarginPct: r2(row.gross_margin_pct),
        netMarginPct: r2(row.net_margin_pct),
      })),
    });
  }
);
