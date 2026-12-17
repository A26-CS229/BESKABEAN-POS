import { connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireAuth } from "@/lib/auth/guard";
import { getActiveAlerts } from "@/lib/services/alertService";

export const GET = withErrorHandler("GET /api/alerts", async () => {
  await connection();
  await requireAuth();
  const payload = await getActiveAlerts();
  return ok(payload as unknown as Record<string, unknown>);
});
