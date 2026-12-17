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
    const forecast = forecastMap.get(ing.id);
    const isForecastCritical =
      forecast?.daysUntilDepleted !== null &&
      forecast?.daysUntilDepleted !== undefined &&
      forecast.daysUntilDepleted <= row.supplierLeadTimeDays;

    if (status === "HABIS" || status === "MENIPIS" || isForecastCritical) {
      const reasons: string[] = [];
      if (status === "HABIS") {
        reasons.push("Stok bahan baku habis.");
      } else if (isEmergency) {
        reasons.push("Stok menyentuh batas darurat (≤ 65% batas minimum).");
      } else if (status === "MENIPIS") {
        reasons.push("Stok berada di bawah atau sama dengan batas minimum.");
      }

      if (isForecastCritical && forecast) {
        reasons.push(
          `Estimasi habis ~${forecast.daysUntilDepleted} hari (≤ lead time pemasok ${row.supplierLeadTimeDays} hari).`
        );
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
