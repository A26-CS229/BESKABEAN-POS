import { beforeEach, describe, expect, it, vi } from "vitest";
import { ForecastSource, ForecastUrgency, IngredientCategory, IngredientUnit } from "@/generated/prisma/enums";

const forecastMockState = vi.hoisted(() => ({
  ingredients: [] as Array<{
    id: string;
    name: string;
    category: IngredientCategory;
    unit: IngredientUnit;
    unitCost: number;
    physicalStock: number;
    reservedStock: number;
    reorderPoint: number;
    shelfLifeDays: number;
    supplierLeadTimeDays: number;
    lastRestockDate: Date | null;
  }>,
  cachedForecastRows: [] as Array<{
    id: string;
    ingredientId: string;
    generatedAt: Date;
    modelVersion: string;
    source: ForecastSource;
    predictedDailyUsage: number;
    daysUntilDepleted: number | null;
    stockoutDate: Date | null;
    recommendedRestockQty: number;
    urgency: ForecastUrgency;
    confidence: number | null;
  }>,
  lastFindManyArgs: null as Record<string, unknown> | null,
  lastCreateManyArgs: null as Record<string, unknown> | null,
  queryRawRows: [] as Array<Record<string, unknown>>,
  writeFileErrorCode: null as string | null,
}));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    writeFile: vi.fn(async (...args: Parameters<typeof actual.writeFile>) => {
      if (forecastMockState.writeFileErrorCode) {
        const err = new Error(`Simulated ${forecastMockState.writeFileErrorCode}`) as NodeJS.ErrnoException;
        err.code = forecastMockState.writeFileErrorCode;
        throw err;
      }
      return actual.writeFile(...args);
    }),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    ingredient: {
      findMany: vi.fn(async () => forecastMockState.ingredients),
    },
    forecastResult: {
      findMany: vi.fn(async (args: Record<string, unknown>) => {
        forecastMockState.lastFindManyArgs = args;
        return forecastMockState.cachedForecastRows;
      }),
      createMany: vi.fn(async (args: Record<string, unknown>) => {
        forecastMockState.lastCreateManyArgs = args;
        return { count: 0 };
      }),
    },
    $queryRaw: vi.fn(async () => forecastMockState.queryRawRows),
  },
}));

vi.mock("@/lib/auth/guard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guard")>();
  return {
    ...actual,
    requireRole: vi.fn(async () => ({
      id: "USR-OWNER-01",
      username: "owner",
      fullName: "Owner BeskaBean",
      role: "owner" as const,
    })),
  };
});

import {
  buildHybridForecastResponse,
  writePolicyFile,
  type ReplenishmentPolicyFile,
} from "@/lib/replenishment-bridge";
import { getActiveAlerts } from "@/lib/services/alertService";
import { getStockForecasts } from "@/lib/services/forecastService";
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

  it("BH-021: matches HPP rounding between calculateMenuHpp and calculateMenuHppWithMargin on fractional costs", () => {
    const costMap = new Map([
      ["A", { id: "A", unitCost: 1.004 }],
      ["B", { id: "B", unitCost: 1.004 }],
      ["C", { id: "C", unitCost: 1.004 }],
    ]);
    const recipe = [
      { ingredientId: "A", qtyRequired: 1 },
      { ingredientId: "B", qtyRequired: 1 },
      { ingredientId: "C", qtyRequired: 1 },
    ];
    const hppDirect = calculateMenuHpp(recipe, costMap);
    const hppDetailed = calculateMenuHppWithMargin(10000, recipe, costMap);
    expect(hppDetailed.hppPerUnit).toBe(hppDirect);
  });

  it("PRB-005: returns null stockoutDate without throwing RangeError on near-zero daily usage", () => {
    const item = computeFallbackForecast({
      ingredientId: "ING08",
      ingredientName: "Bubuk Matcha",
      unit: "gr",
      availableStock: 10_000_000,
      reorderPoint: 100,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 1e-6,
      stdDevDailyUsage: 0,
    });
    expect(item.stockoutDate).toBeNull();
  });

  it("FND-006: computeFallbackForecast() returns recommendedRestockQty === 0 when urgency === 'safe'", () => {
    const item = computeFallbackForecast({
      ingredientId: "ING01",
      ingredientName: "Espresso Blend Beska",
      unit: "gr",
      availableStock: 50_000,
      reorderPoint: 1000,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 1000,
      stdDevDailyUsage: 15_000, // high safety stock makes raw target > stock while daysUntilDepleted = 50 (safe)
    });

    expect(item.urgency).toBe("safe");
    expect(item.recommendedRestockQty).toBe(0);
  });

  it("BH-007 & FND-006: buildHybridForecastResponse() guards recommendedRestockQty === 0 when rawOrderQty === 0 on perishable over-arrival and uses WIB reference date", () => {
    vi.useFakeTimers();
    try {
      // 2026-12-17T18:00:00Z is 2026-12-18 01:00:00 WIB (+07:00)
      vi.setSystemTime(new Date("2026-12-17T18:00:00.000Z"));

      const policy: ReplenishmentPolicyFile = {
        version: "1.0.0",
        updated_at: "2026-12-17T00:00:00.000Z",
        warehouse_rules: {
          routine_po_days: ["Monday", "Thursday"],
          routine_po_time_wib: "07:15",
          emergency_rop_ratio_threshold: 0.65,
          shrinkage_tolerance_pct: 2.5,
          shrinkage_high_alert_pct: 3.5,
          default_review_period_days: 5,
          dry_goods_review_period_days: 7,
          perishable_shelf_life_threshold_days: 30,
          max_shelf_life_coverage_ratio: 0.7,
          default_valuation_method: "moving_average",
          quantile_safety_alpha: 0.9,
        },
        suppliers: [
          {
            supplier_id: "SUP01",
            supplier_name: "Supplier Susu",
            category_focus: ["dairy"],
            lead_time_days: 1,
            delivery_schedule: "Senin & Kamis",
            contact_pic: "PIC",
            contact_phone: "0812",
            notes: "",
          },
        ],
        ingredient_procurement: {
          ING02: {
            category: "dairy",
            supplier_id: "SUP01",
            moq: 200,
            order_step: 50,
            review_period_days: 5,
            max_coverage_days: 9,
          },
        },
      };

      const res = buildHybridForecastResponse(
        [
          {
            id: "ING02",
            name: "Susu Segar",
            category: "dairy",
            unit: "ml",
            physicalStock: 580,
            reservedStock: 0,
            reorderPoint: 200,
            unitCost: 19,
            shelfLifeDays: 7, // perishable <= 30 -> maxSafeDays = 4.9 -> shelfLifeCapQty = 490
            supplierLeadTimeDays: 1,
          },
        ],
        {
          schema_version: "1.0.0",
          generated_at: "2026-12-17T00:00:00.000Z",
          forecast_reference_date: undefined as unknown as string,
          model_architecture: "test",
          summary: {},
          items: [
            {
              ingredient_id: "ING02",
              ingredient_name: "Susu Segar",
              category: "dairy",
              unit: "ml",
              supplier_id: "SUP01",
              supplier_name: "Supplier Susu",
              delivery_schedule: "Senin & Kamis",
              moq: 200,
              order_step: 50,
              shelf_life_days: 7,
              supplier_lead_time_days: 1,
              unit_cost: 19,
              physical_stock: 580,
              reserved_stock: 0,
              available_stock: 580,
              static_rop: 200,
              dynamic_rop: 100,
              dynamic_safety_stock: 50,
              shelf_life_cap_qty: 490,
              pred_next_1d_p50: 100,
              pred_next_1d_p90: 120,
              pred_lead_time_p50: 50, // expectedOnArrival = 580 - 50 = 530 > shelfLifeCapQty (490)
              pred_lead_time_p90: 80,
              avg_daily_demand: 100,
              days_until_depleted: 5.8,
              urgency: "warning",
              po_schedule_action: "Jadwalkan",
              recommended_order_qty: 0,
              estimated_po_cost_rp: 0,
              estimated_overstock_savings_rp: 0,
              shelf_life_capped: false,
              confidence_score: 0.9,
            },
          ],
        },
        policy,
        "hybrid_artifact_live_db"
      );

      expect(res.forecastReferenceDate).toBe("2026-12-18");
      expect(res.items[0].urgency).toBe("warning");
      expect(res.items[0].rawOrderQty).toBe(0);
      expect(res.items[0].recommendedRestockQty).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Live Stock ML Cache Recalculation & Suppliers Validation Regression (BH-006 / FND-006 / FND-007)", () => {
  beforeEach(() => {
    forecastMockState.ingredients = [];
    forecastMockState.cachedForecastRows = [];
    forecastMockState.lastFindManyArgs = null;
    forecastMockState.lastCreateManyArgs = null;
    forecastMockState.queryRawRows = [];
    forecastMockState.writeFileErrorCode = null;
  });

  it("BH-006 & FND-006: getStockForecasts() queries distinct cached rows without take truncation and recalculates urgency/days/restock against live availableStock", async () => {
    const now = new Date();
    const recent = new Date(now.getTime() - 30 * 60 * 1000);
    forecastMockState.ingredients = [
      {
        id: "ING01",
        name: "Espresso Blend Beska",
        category: IngredientCategory.COFFEE,
        unit: IngredientUnit.GRAM,
        unitCost: 233.2,
        physicalStock: 1000,
        reservedStock: 200, // availableStock = 800 (<= reorderPoint 900)
        reorderPoint: 900,
        shelfLifeDays: 45,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
      },
    ];
    forecastMockState.cachedForecastRows = [
      {
        id: "FRC-OLD-CACHE",
        ingredientId: "ING01",
        generatedAt: recent,
        modelVersion: "hybrid-v1",
        source: ForecastSource.ML,
        predictedDailyUsage: 500,
        daysUntilDepleted: 20, // stale cached days
        stockoutDate: null,
        recommendedRestockQty: 0, // stale cached 0
        urgency: ForecastUrgency.SAFE, // stale cached SAFE
        confidence: 0.92,
      },
    ];

    const payload = await getStockForecasts();

    expect(forecastMockState.lastFindManyArgs).toMatchObject({
      distinct: ["ingredientId"],
    });
    expect(forecastMockState.lastFindManyArgs).not.toHaveProperty("take");
    expect(payload.meta.cached).toBe(true);
    expect(payload.meta.source).toBe("ml");
    expect(payload.forecasts[0].currentStock).toBe(800);
    expect(payload.forecasts[0].daysUntilDepleted).toBe(1.6);
    expect(payload.forecasts[0].urgency).toBe("critical");
    expect(payload.forecasts[0].recommendedRestockQty).toBeGreaterThan(0);

    // After restocking live stock high above ROP, cached ML result recalculates back to safe / 0
    forecastMockState.ingredients[0].physicalStock = 50_000;
    forecastMockState.ingredients[0].reservedStock = 0;
    const afterRestock = await getStockForecasts();
    expect(afterRestock.forecasts[0].urgency).toBe("safe");
    expect(afterRestock.forecasts[0].recommendedRestockQty).toBe(0);
  });

  it("FND-007: PATCH /api/ai/suppliers rejects moq: 0.5, moq: 'abc', Infinity, and empty PATCH body with 400 VALIDATION_ERROR", async () => {
    const { PATCH } = await import("@/app/api/ai/suppliers/route");

    const invalidPayloads: Array<Record<string, unknown>> = [
      { ingredient_id: "ING01", moq: 0.5 },
      { ingredient_id: "ING01", moq: "abc" },
      { ingredient_id: "ING01", moq: Number.POSITIVE_INFINITY },
      { ingredient_id: "ING01" },
    ];

    for (const payload of invalidPayloads) {
      const req = new Request("http://localhost/api/ai/suppliers", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      req.json = async () => payload;

      const res = await PATCH(req);
      const body = (await res.json()) as {
        success: boolean;
        error: { code: string };
      };
      expect(res.status).toBe(400);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("Dashboard Restock & Alert Regression (ROP Floor, Empty Usage, Hybrid Zero-Demand)", () => {
  beforeEach(() => {
    forecastMockState.ingredients = [];
    forecastMockState.cachedForecastRows = [];
    forecastMockState.lastFindManyArgs = null;
    forecastMockState.lastCreateManyArgs = null;
    forecastMockState.queryRawRows = [];
    forecastMockState.writeFileErrorCode = null;
  });

  it("computeFallbackForecast() never returns 0 restock for critical items below ROP when avgDailyUsage is 0", () => {
    const item = computeFallbackForecast({
      ingredientId: "ING01",
      ingredientName: "Espresso Blend Beska",
      unit: "gr",
      availableStock: 8880,
      reorderPoint: 10820,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 0,
      stdDevDailyUsage: 0,
      moq: 5000,
      orderStep: 1000,
    });

    expect(item.urgency).toBe("critical");
    expect(item.daysUntilDepleted).toBeNull();
    expect(item.recommendedRestockQty).toBeGreaterThan(0);
    expect(item.recommendedRestockQty).toBe(8000);
    expect(item.currentStock + item.recommendedRestockQty).toBeGreaterThan(10820);
  });

  it("computeFallbackForecast() returns positive restock at exact ROP boundary, zero-ROP stockout, and low-usage below ROP", () => {
    const atBoundaryNoMoq = computeFallbackForecast({
      ingredientId: "ING99",
      ingredientName: "Bahan Custom",
      unit: "gr",
      availableStock: 500,
      reorderPoint: 500,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 0,
      stdDevDailyUsage: 0,
    });
    expect(atBoundaryNoMoq.urgency).toBe("critical");
    expect(atBoundaryNoMoq.recommendedRestockQty).toBe(250);

    const zeroStockZeroRop = computeFallbackForecast({
      ingredientId: "ING09",
      ingredientName: "Cup 14oz",
      unit: "pcs",
      availableStock: 0,
      reorderPoint: 0,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 0,
      stdDevDailyUsage: 0,
    });
    expect(zeroStockZeroRop.urgency).toBe("critical");
    expect(zeroStockZeroRop.recommendedRestockQty).toBe(SUPPLIER_MOQ_BY_INGREDIENT.ING09);

    const lowUsageBelowRop = computeFallbackForecast({
      ingredientId: "ING01",
      ingredientName: "Espresso Blend Beska",
      unit: "gr",
      availableStock: 8880,
      reorderPoint: 10820,
      supplierLeadTimeDays: 3,
      avgDailyUsage: 50,
      stdDevDailyUsage: 5,
      moq: 5000,
      orderStep: 1000,
    });
    expect(lowUsageBelowRop.urgency).toBe("critical");
    expect(lowUsageBelowRop.recommendedRestockQty).toBe(8000);
  });

  it("getStockForecasts() produces non-zero restock for below-ROP items when 28-day usage is empty and keeps safe items at 0", async () => {
    const now = new Date();
    forecastMockState.ingredients = [
      {
        id: "ING01",
        name: "Espresso Blend Beska",
        category: IngredientCategory.COFFEE,
        unit: IngredientUnit.GRAM,
        unitCost: 233.2,
        physicalStock: 9117,
        reservedStock: 237, // available = 8880 <= 10820
        reorderPoint: 10820,
        shelfLifeDays: 45,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
      },
      {
        id: "ING10",
        name: "Botol 500ml",
        category: IngredientCategory.PACKAGING,
        unit: IngredientUnit.PCS,
        unitCost: 1500,
        physicalStock: 61,
        reservedStock: 1, // available = 60 > 50
        reorderPoint: 50,
        shelfLifeDays: 365,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
      },
    ];

    const payload = await getStockForecasts();
    expect(payload.meta.source).toBe("fallback");
    const ing01 = payload.forecasts.find((f) => f.ingredientId === "ING01")!;
    const ing10 = payload.forecasts.find((f) => f.ingredientId === "ING10")!;

    expect(ing01.urgency).toBe("critical");
    expect(ing01.recommendedRestockQty).toBeGreaterThan(0);
    expect(ing10.urgency).toBe("safe");
    expect(ing10.recommendedRestockQty).toBe(0);
  });

  it("getStockForecasts() handles empty ingredient list and zero-usage cached ML row below ROP", async () => {
    const emptyPayload = await getStockForecasts();
    expect(emptyPayload.forecasts).toEqual([]);

    const now = new Date();
    forecastMockState.ingredients = [
      {
        id: "ING08",
        name: "Bubuk Matcha",
        category: IngredientCategory.OTHER,
        unit: IngredientUnit.GRAM,
        unitCost: 350,
        physicalStock: 238,
        reservedStock: 20, // available = 218 <= 340
        reorderPoint: 340,
        shelfLifeDays: 90,
        supplierLeadTimeDays: 5,
        lastRestockDate: now,
      },
    ];
    forecastMockState.cachedForecastRows = [
      {
        id: "FRC-ZERO-ML",
        ingredientId: "ING08",
        generatedAt: new Date(now.getTime() - 10 * 60 * 1000),
        modelVersion: "hybrid-v1",
        source: ForecastSource.ML,
        predictedDailyUsage: 0,
        daysUntilDepleted: null,
        stockoutDate: null,
        recommendedRestockQty: 0,
        urgency: ForecastUrgency.CRITICAL,
        confidence: 0.85,
      },
    ];

    const payload = await getStockForecasts();
    expect(payload.meta.source).toBe("ml");
    expect(payload.forecasts[0].urgency).toBe("critical");
    expect(payload.forecasts[0].recommendedRestockQty).toBeGreaterThan(0);
  });

  it("getActiveAlerts() includes forecast warnings when includeForecast is true, omits them for kasir, and sorts by ROP ratio", async () => {
    const now = new Date();
    forecastMockState.ingredients = [
      {
        id: "ING02",
        name: "Susu UHT",
        category: IngredientCategory.DAIRY,
        unit: IngredientUnit.ML,
        unitCost: 19,
        physicalStock: 10_000, // 31.8% of ROP 31400 (more urgent by ratio)
        reservedStock: 0,
        reorderPoint: 31400,
        shelfLifeDays: 14,
        supplierLeadTimeDays: 2,
        lastRestockDate: now,
      },
      {
        id: "ING09",
        name: "Cup 14oz",
        category: IngredientCategory.PACKAGING,
        unit: IngredientUnit.PCS,
        unitCost: 650,
        physicalStock: 300, // 54.9% of ROP 546 (smaller raw number, higher ratio)
        reservedStock: 0,
        reorderPoint: 546,
        shelfLifeDays: 365,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
      },
      {
        id: "ING10",
        name: "Botol 500ml",
        category: IngredientCategory.PACKAGING,
        unit: IngredientUnit.PCS,
        unitCost: 1500,
        physicalStock: 55, // > ROP 50 (AMAN physically), but 5.5 days <= leadTime(3)+3 => forecast warning
        reservedStock: 0,
        reorderPoint: 50,
        shelfLifeDays: 365,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
      },
    ];
    forecastMockState.queryRawRows = [
      {
        ingredient_id: "ING02",
        avg_daily: 8000,
        stddev_daily: 500,
        total_usage: 224000,
        window_days: 28,
        active_days: 28,
      },
      {
        ingredient_id: "ING09",
        avg_daily: 120,
        stddev_daily: 10,
        total_usage: 3360,
        window_days: 28,
        active_days: 28,
      },
      {
        ingredient_id: "ING10",
        avg_daily: 10,
        stddev_daily: 1,
        total_usage: 280,
        window_days: 28,
        active_days: 28,
      },
    ];

    const ownerAlerts = await getActiveAlerts({ includeForecast: true });
    expect(ownerAlerts.summary.critical).toBe(2);
    expect(ownerAlerts.summary.warning).toBe(1);
    expect(ownerAlerts.alerts[0].ingredientId).toBe("ING02"); // lower ROP ratio (31.8% vs 54.9%)
    expect(ownerAlerts.alerts[1].ingredientId).toBe("ING09");
    expect(ownerAlerts.alerts[2].ingredientId).toBe("ING10");
    expect(ownerAlerts.alerts[2].severity).toBe("warning");
    expect(ownerAlerts.alerts[2].recommendedRestockQty).toBeGreaterThan(0);

    const kasirAlerts = await getActiveAlerts({ includeForecast: false });
    expect(kasirAlerts.summary.total).toBe(2);
    expect(kasirAlerts.alerts.find((a) => a.ingredientId === "ING10")).toBeUndefined();
  });

  it("buildHybridForecastResponse() handles zero-demand critical SKU below staticRop and malformed forecast_reference_date", () => {
    const policy: ReplenishmentPolicyFile = {
      version: "1.0.0",
      updated_at: "2026-12-18T00:00:00.000Z",
      warehouse_rules: {
        routine_po_days: ["Monday", "Thursday"],
        routine_po_time_wib: "07:15",
        emergency_rop_ratio_threshold: 0.65,
        shrinkage_tolerance_pct: 2.5,
        shrinkage_high_alert_pct: 3.5,
        default_review_period_days: 4,
        dry_goods_review_period_days: 7,
        perishable_shelf_life_threshold_days: 30,
        max_shelf_life_coverage_ratio: 0.7,
        default_valuation_method: "moving_average",
        quantile_safety_alpha: 0.9,
      },
      suppliers: [],
      ingredient_procurement: {
        ING01: {
          category: "coffee",
          supplier_id: "SUP01",
          moq: 5000,
          order_step: 1000,
          review_period_days: 7,
          max_coverage_days: 21,
        },
      },
    };

    const res = buildHybridForecastResponse(
      [
        {
          id: "ING01",
          name: "Espresso Blend Beska",
          category: "coffee",
          unit: "gr",
          physicalStock: 8880,
          reservedStock: 0,
          reorderPoint: 10820,
          unitCost: 233.2,
          shelfLifeDays: 45,
          supplierLeadTimeDays: 3,
        },
      ],
      {
        schema_version: "1.0.0",
        generated_at: "2026-12-18T00:00:00.000Z",
        forecast_reference_date: "",
        model_architecture: "test",
        summary: {},
        items: [
          {
            ingredient_id: "ING01",
            ingredient_name: "Espresso Blend Beska",
            category: "coffee",
            unit: "gr",
            supplier_id: "SUP01",
            supplier_name: "Roaster",
            delivery_schedule: "Senin & Kamis",
            moq: 5000,
            order_step: 1000,
            shelf_life_days: 45,
            supplier_lead_time_days: 3,
            unit_cost: 233.2,
            physical_stock: 8880,
            reserved_stock: 0,
            available_stock: 8880,
            static_rop: 10820,
            dynamic_rop: 0,
            dynamic_safety_stock: 0,
            shelf_life_cap_qty: 0,
            pred_next_1d_p50: 0,
            pred_next_1d_p90: 0,
            pred_lead_time_p50: 0,
            pred_lead_time_p90: 0,
            avg_daily_demand: 0,
            days_until_depleted: 0,
            urgency: "critical",
            po_schedule_action: "Order",
            recommended_order_qty: 0,
            estimated_po_cost_rp: 0,
            estimated_overstock_savings_rp: 0,
            shelf_life_capped: false,
            confidence_score: 0.5,
          },
        ],
      },
      policy,
      "hybrid_artifact_live_db"
    );

    expect(res.forecastReferenceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.items[0].urgency).toBe("critical");
    expect(res.items[0].recommendedRestockQty).toBeGreaterThan(0);
    expect(res.summary.totalEstimatedPoCostRp).toBeGreaterThan(0);
  });

  it("maps read-only filesystem errors (EROFS / EACCES) in writePolicyFile and POST /api/ai/suppliers to 503 AI_SERVICE_UNAVAILABLE", async () => {
    const policy: ReplenishmentPolicyFile = {
      version: "1.0.0",
      updated_at: "2026-12-18T00:00:00.000Z",
      warehouse_rules: {
        routine_po_days: ["Monday", "Thursday"],
        routine_po_time_wib: "07:15",
        emergency_rop_ratio_threshold: 0.65,
        shrinkage_tolerance_pct: 2.5,
        shrinkage_high_alert_pct: 3.5,
        default_review_period_days: 4,
        dry_goods_review_period_days: 7,
        perishable_shelf_life_threshold_days: 30,
        max_shelf_life_coverage_ratio: 0.7,
        default_valuation_method: "moving_average",
        quantile_safety_alpha: 0.9,
      },
      suppliers: [],
      ingredient_procurement: {},
    };

    try {
      forecastMockState.writeFileErrorCode = "EROFS";
      await expect(writePolicyFile(policy)).rejects.toMatchObject({
        code: "AI_SERVICE_UNAVAILABLE",
        status: 503,
      });

      const { POST } = await import("@/app/api/ai/suppliers/route");
      const req = new Request("http://localhost/api/ai/suppliers", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          supplier_id: "SUP99",
          supplier_name: "Supplier Serverless Test",
        }),
      });
      const res = await POST(req);
      const body = (await res.json()) as {
        success: boolean;
        error: { code: string };
      };
      expect(res.status).toBe(503);
      expect(body.success).toBe(false);
      expect(body.error.code).toBe("AI_SERVICE_UNAVAILABLE");
    } finally {
      forecastMockState.writeFileErrorCode = null;
    }
  });
});
