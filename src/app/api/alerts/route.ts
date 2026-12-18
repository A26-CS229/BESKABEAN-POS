import { connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/guard";
import { getActiveAlerts } from "@/lib/services/alertService";

export const GET = withErrorHandler("GET /api/alerts", async () => {
  await connection();
  const user = await requireAuth();
  const includeForecast = user.role !== "kasir";
  const payload = await getActiveAlerts({ includeForecast });
  return ok(payload as unknown as Record<string, unknown>);
});
