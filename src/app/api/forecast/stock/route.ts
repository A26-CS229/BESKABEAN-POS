import { type NextRequest, connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { getStockForecasts } from "@/lib/services/forecastService";
import { forecastQuerySchema, parseQuery } from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/forecast/stock",
  async (request: NextRequest) => {
    await connection();
    await requireRole(["owner", "developer"], "Prediksi Restock AI");
    const query = parseQuery(forecastQuerySchema, request.nextUrl.searchParams);
    const payload = await getStockForecasts({ refresh: query.refresh });
    return ok({
      forecasts: payload.forecasts,
      meta: payload.meta,
    });
  }
);
