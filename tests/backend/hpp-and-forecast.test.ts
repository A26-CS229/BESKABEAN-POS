import { describe, expect, it } from "vitest";
import {
  calculateMenuHpp,
  calculateMenuHppWithMargin,
} from "@/lib/services/hppService";
import {
  computeFallbackForecast,
  roundUpToMoq,
  SUPPLIER_MOQ_BY_INGREDIENT,
} from "@/lib/services/forecastFallback";

describe("HPP Service (C7)", () => {
  it("calculates exact multi-ingredient HPP and gross margin", () => {
    const costMap = new Map([
      ["ING01", { id: "ING01", name: "Espresso Blend", unit: "gr", unitCost: 233.2 }],
      ["ING02", { id: "ING02", name: "Susu UHT", unit: "ml", unitCost: 19 }],
      ["ING09", { id: "ING09", name: "Cup 14oz", unit: "pcs", unitCost: 650 }],
    ]);

    const recipe = [
      { ingredientId: "ING01", qtyRequired: 18 },
      { ingredientId: "ING02", qtyRequired: 120 },
      { ingredientId: "ING09", qtyRequired: 1 },
    ];

    // 18 * 233.2 = 4197.6; 120 * 19 = 2280; 1 * 650 = 650 -> Total = 7127.6
    expect(calculateMenuHpp(recipe, costMap)).toBe(7127.6);

    const res = calculateMenuHppWithMargin(24000, recipe, costMap);
    expect(res.hppPerUnit).toBe(7127.6);
    expect(res.grossMargin).toBe(16872.4);
    expect(res.marginPct).toBe(70.3);
    expect(res.breakdown).toHaveLength(3);
  });
});

describe("Forecast Fallback Service (D4 / T5)", () => {
  it("handles zero daily usage without division by zero and returns null confidence", () => {
    const item = computeFallbackForecast({
      ingredientId: "ING08",
      ingredientName: "Bubuk Matcha",
      unit: "gr",
      availableStock: 500,
      reorderPoint: 340,
      supplierLeadTimeDays: 5,
      avgDailyUsage: 0,
      stdDevDailyUsage: 0,
    });

    expect(item.daysUntilDepleted).toBeNull();
    expect(item.stockoutDate).toBeNull();
    expect(item.recommendedRestockQty).toBe(0);
    expect(item.urgency).toBe("safe");
    expect(item.confidenceScore).toBeNull();
    expect(item.source).toBe("fallback");
  });

  it("marks zero stock as critical and rounds restock recommendation up to supplier MOQ", () => {
    const item = computeFallbackForecast({
      ingredientId: "ING01",
      ingredientName: "Espresso Blend Beska",
      unit: "gr",
      availableStock: 0,
      reorderPoint: 10820,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 2600,
      stdDevDailyUsage: 300,
    });

    expect(item.urgency).toBe("critical");
    expect(item.daysUntilDepleted).toBe(0);
    expect(item.recommendedRestockQty % SUPPLIER_MOQ_BY_INGREDIENT.ING01).toBe(0);
    expect(item.recommendedRestockQty).toBeGreaterThanOrEqual(26000);
    expect(item.confidenceScore).toBeNull();
  });

  it("rounds raw quantities accurately to MOQ multiples", () => {
    expect(roundUpToMoq(0, 5000)).toBe(0);
    expect(roundUpToMoq(1, 5000)).toBe(5000);
    expect(roundUpToMoq(5000, 5000)).toBe(5000);
    expect(roundUpToMoq(5001, 5000)).toBe(10000);
  });
});
