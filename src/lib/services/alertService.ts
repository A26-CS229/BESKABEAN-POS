import { prisma } from "@/lib/prisma";
import { computeIngredientStatus, serializeIngredient } from "@/lib/pos-serializers";
import { getStockForecasts } from "@/lib/services/forecastService";
import type { LowStockAlertItem } from "@/types";

export interface ActiveAlertsResponse {
  alerts: LowStockAlertItem[];
  summary: {
    total: number;
    critical: number;
    warning: number;
  };
}

export async function getActiveAlerts(options?: {
  includeForecast?: boolean;
}): Promise<ActiveAlertsResponse> {
  const includeForecast = options?.includeForecast ?? true;
  const [ingredientsRaw, forecastPayload] = await Promise.all([
    prisma.ingredient.findMany({ orderBy: { id: "asc" } }),
    includeForecast ? getStockForecasts() : Promise.resolve(null),
  ]);

  const forecastMap = new Map(
    (forecastPayload?.forecasts ?? []).map((f) => [f.ingredientId, f])
  );

  const alerts: LowStockAlertItem[] = [];

  for (const row of ingredientsRaw) {
    const ing = serializeIngredient(row);
    const available = ing.availableStock ?? ing.stock;
    const status = computeIngredientStatus(available, ing.minStock);
    const isEmergency = ing.minStock > 0 && available <= ing.minStock * 0.65;
    const leadTime = Math.max(1, row.supplierLeadTimeDays);
    const forecast = forecastMap.get(ing.id);
    const hasDepletionEstimate =
      forecast?.daysUntilDepleted !== null &&
      forecast?.daysUntilDepleted !== undefined &&
      Number.isFinite(forecast.daysUntilDepleted);
    const isForecastCritical =
      (hasDepletionEstimate && forecast!.daysUntilDepleted! <= leadTime) ||
      (includeForecast && forecast?.urgency === "critical" && status === "AMAN");
    const isForecastWarning =
      includeForecast &&
      !isForecastCritical &&
      forecast?.urgency === "warning";

    if (
      status === "HABIS" ||
      status === "MENIPIS" ||
      isForecastCritical ||
      isForecastWarning
    ) {
      const reasons: string[] = [];
      if (status === "HABIS") {
        reasons.push("Stok bahan baku habis.");
      } else if (isEmergency) {
        reasons.push("Stok menyentuh batas darurat (≤ 65% batas minimum).");
      } else if (status === "MENIPIS") {
        reasons.push("Stok berada di bawah atau sama dengan batas minimum.");
      }

      if (isForecastCritical && forecast) {
        if (hasDepletionEstimate) {
          reasons.push(
            `Estimasi habis ~${forecast.daysUntilDepleted} hari (≤ lead time pemasok ${leadTime} hari).`
          );
        } else if (reasons.length === 0) {
          reasons.push("Prediksi stok menandai bahan baku dalam status kritis.");
        }
      } else if (isForecastWarning && forecast) {
        if (hasDepletionEstimate) {
          reasons.push(
            `Estimasi habis ~${forecast.daysUntilDepleted} hari (mendekati lead time pemasok ${leadTime} hari).`
          );
        } else {
          reasons.push("Prediksi stok menandai bahan baku perlu dijadwalkan ulang.");
        }
      }

      alerts.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        currentStock: ing.stock,
        availableStock: available,
        minStock: ing.minStock,
        status,
        severity:
          status === "HABIS" || isEmergency || isForecastCritical
            ? "critical"
            : "warning",
        ...(includeForecast
          ? {
              daysUntilDepleted: forecast?.daysUntilDepleted ?? null,
              recommendedRestockQty: forecast?.recommendedRestockQty ?? 0,
            }
          : {}),
        reason: reasons.join(" "),
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === "critical" ? -1 : 1;
    }
    const ratioA = a.minStock > 0 ? a.availableStock / a.minStock : Number.POSITIVE_INFINITY;
    const ratioB = b.minStock > 0 ? b.availableStock / b.minStock : Number.POSITIVE_INFINITY;
    if (ratioA !== ratioB) {
      return ratioA - ratioB;
    }
    const daysA = a.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    const daysB = b.daysUntilDepleted ?? Number.POSITIVE_INFINITY;
    if (daysA !== daysB) {
      return daysA - daysB;
    }
    return a.availableStock - b.availableStock;
  });

  const critical = alerts.filter((a) => a.severity === "critical").length;
  const warning = alerts.length - critical;

  return {
    alerts,
    summary: {
      total: alerts.length,
      critical,
      warning,
    },
  };
}
