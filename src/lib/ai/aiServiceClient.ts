import { z } from "zod";

const mlPredictionItemSchema = z.object({
  ingredient_id: z.string().min(1),
  predicted_daily_usage: z.number().nonnegative(),
  days_until_depleted: z.number().nonnegative().nullable(),
  stockout_date: z.string().nullable().optional(),
  recommended_restock_qty: z.number().nonnegative(),
  urgency: z.enum(["safe", "warning", "critical"]),
  confidence: z.number().min(0).max(1).nullable().optional(),
});

export const mlStockForecastResponseSchema = z.object({
  model_version: z.string().min(1),
  generated_at: z.string().optional(),
  predictions: z.array(mlPredictionItemSchema),
});

export type MlStockForecastResponse = z.infer<
  typeof mlStockForecastResponseSchema
>;

export interface MlStockForecastRequestPayload {
  as_of_date: string;
  horizon_days: number;
  ingredients: Array<{
    ingredient_id: string;
    physical_stock: number;
    available_stock: number;
    reorder_point: number;
    lead_time_days: number;
    avg_daily_usage_28d: number;
    stddev_daily_usage_28d: number;
  }>;
}

export interface AiServiceCallResult {
  ok: boolean;
  data?: MlStockForecastResponse;
  reason?: string;
}

function getTimeoutMs(): number {
  const parsed = Number(process.env.AI_SERVICE_TIMEOUT_MS ?? 10000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10000;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves a relative endpoint path against the bound `AI_SERVICE_URL` base URL
 * while preserving any path prefix injected by Vercel service bindings or `vercel dev`.
 */
export function buildAiServiceUrl(baseUrl: string, path: string): URL {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(path.replace(/^\/+/, ""), normalizedBase);
}

/**
 * Calls the FastAPI ML forecasting service (`ai-service`) via the bound `AI_SERVICE_URL`.
 * Retries once on network/5xx errors and validates the response with Zod.
 */
export async function requestMlStockForecast(
  payload: MlStockForecastRequestPayload
): Promise<AiServiceCallResult> {
  const baseUrl = process.env.AI_SERVICE_URL?.trim();
  if (!baseUrl) {
    return {
      ok: false,
      reason: "AI_SERVICE_URL belum dikonfigurasi.",
    };
  }

  let endpoint: string;
  try {
    endpoint = buildAiServiceUrl(baseUrl, "predict/stock").toString();
  } catch {
    return {
      ok: false,
      reason: "Format AI_SERVICE_URL tidak valid.",
    };
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const apiKey = process.env.AI_SERVICE_API_KEY?.trim();
  if (apiKey) {
    headers["X-API-Key"] = apiKey;
  }

  const timeoutMs = getTimeoutMs();

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
        },
        timeoutMs
      );

      if (!res.ok) {
        if (res.status >= 500 && attempt === 0) {
          continue;
        }
        return {
          ok: false,
          reason: `Layanan AI mengembalikan status HTTP ${res.status}.`,
        };
      }

      const json: unknown = await res.json();
      const parsed = mlStockForecastResponseSchema.safeParse(json);
      if (!parsed.success) {
        return {
          ok: false,
          reason: "Format respons layanan AI tidak sesuai kontrak API.",
        };
      }

      return { ok: true, data: parsed.data };
    } catch (err) {
      if (attempt === 0) {
        continue;
      }
      const isTimeout = err instanceof Error && err.name === "AbortError";
      return {
        ok: false,
        reason: isTimeout
          ? "Koneksi ke layanan prediksi AI melebihi batas waktu (timeout)."
          : "Layanan prediksi AI tidak dapat dijangkau.",
      };
    }
  }

  return { ok: false, reason: "Layanan prediksi AI tidak tersedia." };
}
