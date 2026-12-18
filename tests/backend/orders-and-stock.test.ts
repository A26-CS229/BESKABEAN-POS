import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  IngredientCategory,
  IngredientUnit,
  OrderChannel,
  OrderStatus,
  PaymentMethod,
  StockMutationType,
} from "@/generated/prisma/enums";
import { AppError, mapUnknownError } from "@/lib/api/errors";
import { requireRole } from "@/lib/auth/guard";
import {
  buildCartLineKey,
  computeModifiedRecipe,
  computeModifierPriceDelta,
  formatOrderItemDisplayName,
  getAvailableModifierGroups,
  type ModifierIngredientMeta,
} from "@/lib/pos-modifiers";
import {
  buildReceiptHtml,
  extractCustomerNameFromNotes,
  formatReceiptWhatsApp,
} from "@/lib/pos-receipt";
import { createShortId10, serializeOrder } from "@/lib/pos-serializers";

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    connection: vi.fn(async () => undefined),
  };
});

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

// Hoisted mock state for Prisma transaction simulation
const mockState = vi.hoisted(() => ({
  ingredients: new Map<
    string,
    {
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
      createdAt: Date;
      updatedAt: Date;
    }
  >(),
  menus: new Map<
    string,
    {
      id: string;
      name: string;
      unitPrice: number;
      isActive: boolean;
      category: string;
      description: string | null;
      imageUrl: string | null;
      createdAt: Date;
      updatedAt: Date;
      recipes: Array<{
        id: string;
        menuId: string;
        ingredientId: string;
        qtyRequired: number;
        unit: IngredientUnit;
      }>;
    }
  >(),
  createdLogs: [] as Array<Record<string, unknown>>,
  createdOrders: [] as Array<Record<string, unknown>>,
  recipeCountByIng: new Map<string, number>(),
  logCountByIng: new Map<string, number>(),
}));

vi.mock("@/lib/prisma", () => {
  const tx = {
    menu: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] }; isActive?: boolean } }) =>
        Array.from(mockState.menus.values()).filter(
          (m) =>
            where.id.in.includes(m.id) &&
            (where.isActive === undefined || m.isActive === where.isActive)
        )
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        mockState.menus.get(where.id) ?? null
      ),
    },
    ingredient: {
      findMany: vi.fn(async (args?: { where?: { id?: { in: string[] } } }) => {
        const list = Array.from(mockState.ingredients.values());
        if (args?.where?.id?.in) {
          return list.filter((i) => args.where!.id!.in.includes(i.id));
        }
        return list;
      }),
      findUnique: vi.fn(
        async (args: {
          where: { id: string };
          include?: { _count?: { select?: { recipes?: boolean; inventoryLogs?: boolean } } };
        }) => {
          const ing = mockState.ingredients.get(args.where.id);
          if (!ing) return null;
          if (args.include?._count) {
            return {
              ...ing,
              _count: {
                recipes: mockState.recipeCountByIng.get(ing.id) ?? 0,
                inventoryLogs: mockState.logCountByIng.get(ing.id) ?? 0,
              },
            };
          }
          return ing;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: String(data.id),
          name: String(data.name),
          category: data.category as IngredientCategory,
          unit: data.unit as IngredientUnit,
          unitCost: Number(data.unitCost ?? 0),
          physicalStock: Number(data.physicalStock ?? 0),
          reservedStock: Number(data.reservedStock ?? 0),
          reorderPoint: Number(data.reorderPoint ?? 0),
          shelfLifeDays: Number(data.shelfLifeDays ?? 30),
          supplierLeadTimeDays: Number(data.supplierLeadTimeDays ?? 3),
          lastRestockDate: (data.lastRestockDate as Date | null) ?? now,
          createdAt: now,
          updatedAt: now,
        };
        mockState.ingredients.set(created.id, created);
        return created;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: {
            physicalStock?: number;
            reservedStock?: number;
            unitCost?: number;
            lastRestockDate?: Date;
          };
        }) => {
          const ing = mockState.ingredients.get(where.id)!;
          if (data.physicalStock !== undefined) ing.physicalStock = data.physicalStock;
          if (data.reservedStock !== undefined) ing.reservedStock = data.reservedStock;
          if (data.unitCost !== undefined) ing.unitCost = data.unitCost;
          if (data.lastRestockDate !== undefined) ing.lastRestockDate = data.lastRestockDate;
          return ing;
        }
      ),
    },
    order: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            idempotencyKey?: string;
            notes?: { contains?: string };
            OR?: Array<{ idempotencyKey?: string; notes?: { contains?: string } }>;
          };
        }) => {
          const clauses = where?.OR ?? [where];
          return (
            mockState.createdOrders.find((o) =>
              clauses.some((clause) => {
                if (clause?.idempotencyKey && o.idempotencyKey === clause.idempotencyKey) {
                  return true;
                }
                if (
                  clause?.notes?.contains &&
                  typeof o.notes === "string" &&
                  o.notes.includes(clause.notes.contains)
                ) {
                  return true;
                }
                return false;
              })
            ) ?? null
          );
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return mockState.createdOrders.find((o) => o.id === where.id) ?? null;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          const order = mockState.createdOrders.find((o) => o.id === where.id);
          if (!order) return null;
          Object.assign(order, data);
          return order;
        }
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const itemsCreate = (data.items as { create: Array<Record<string, unknown>> }).create;
        const created = {
          ...data,
          items: itemsCreate,
        };
        mockState.createdOrders.push(created);
        return created;
      }),
    },
    inventoryLog: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: {
            referenceOrderId?: string;
            mutationType?: StockMutationType;
          };
        }) => {
          return mockState.createdLogs.filter((log) => {
            if (
              where?.referenceOrderId !== undefined &&
              log.referenceOrderId !== where.referenceOrderId
            ) {
              return false;
            }
            if (
              where?.mutationType !== undefined &&
              log.mutationType !== where.mutationType
            ) {
              return false;
            }
            return true;
          });
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Record<string, unknown>;
        }) => {
          mockState.createdLogs.push(data);
          const ing = mockState.ingredients.get(String(data.ingredientId));
          return {
            ...data,
            ingredient: ing,
          };
        }
      ),
      createMany: vi.fn(
        async ({ data }: { data: Array<Record<string, unknown>> }) => {
          mockState.createdLogs.push(...data);
          return { count: data.length };
        }
      ),
    },
    $queryRaw: vi.fn(async () => [{ ingredient_id: "locked" }]),
  };

  return {
    prisma: {
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) =>
        fn(tx)
      ),
    },
  };
});

import {
  cancelOrderWithStockRestore,
  completeOrderInProgress,
  createOrderWithBomDeduction,
  normalizeOrderChannel,
} from "@/lib/services/orderService";
import { verifyDemoResetAccess } from "@/app/api/pos/reset/route";

function seedMockData() {
  const now = new Date();
  mockState.createdLogs = [];
  mockState.createdOrders = [];
  mockState.recipeCountByIng = new Map();
  mockState.logCountByIng = new Map();
  mockState.ingredients = new Map([
    [
      "ING01",
      {
        id: "ING01",
        name: "Espresso Blend Beska",
        category: IngredientCategory.COFFEE,
        unit: IngredientUnit.GRAM,
        unitCost: 233.2,
        physicalStock: 1000,
        reservedStock: 0,
        reorderPoint: 900,
        shelfLifeDays: 45,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      "ING02",
      {
        id: "ING02",
        name: "Susu UHT",
        category: IngredientCategory.DAIRY,
        unit: IngredientUnit.ML,
        unitCost: 19,
        physicalStock: 2000,
        reservedStock: 0,
        reorderPoint: 1000,
        shelfLifeDays: 14,
        supplierLeadTimeDays: 2,
        lastRestockDate: now,
        createdAt: now,
        updatedAt: now,
      },
    ],
    [
      "ING04",
      {
        id: "ING04",
        name: "Gula Aren Cair",
        category: IngredientCategory.SWEETENER,
        unit: IngredientUnit.ML,
        unitCost: 25,
        physicalStock: 500,
        reservedStock: 0,
        reorderPoint: 100,
        shelfLifeDays: 60,
        supplierLeadTimeDays: 3,
        lastRestockDate: now,
        createdAt: now,
        updatedAt: now,
      },
    ],
  ]);

  mockState.menus = new Map([
    [
      "MN01",
      {
        id: "MN01",
        name: "Kopi Susu Beska",
        unitPrice: 24000,
        isActive: true,
        category: "Signature Coffee",
        description: null,
        imageUrl: null,
        createdAt: now,
        updatedAt: now,
        recipes: [
          {
            id: "RCP001",
            menuId: "MN01",
            ingredientId: "ING01",
            qtyRequired: 18,
            unit: IngredientUnit.GRAM,
          },
          {
            id: "RCP002",
            menuId: "MN01",
            ingredientId: "ING02",
            qtyRequired: 120,
            unit: IngredientUnit.ML,
          },
          {
            id: "RCP003",
            menuId: "MN01",
            ingredientId: "ING04",
            qtyRequired: 20,
            unit: IngredientUnit.ML,
          },
        ],
      },
    ],
  ]);
}

describe("Order BOM Deduction Service (T2 / C10)", () => {
  beforeEach(() => {
    seedMockData();
  });

  it("T2: deducts exact 10x recipe quantities when selling 10 Kopi Susu and returns lowStockAlerts", async () => {
    const result = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 10 }],
      paymentMethod: "qris",
      cashierName: "Barista Anas",
      orderChannelInput: "Online Delivery",
      discountAmount: 10000,
    });

    // 1000 - 180 = 820 (now <= reorderPoint 900 -> triggers lowStockAlert!)
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(820);
    // 2000 - 1200 = 800 (now <= reorderPoint 1000 -> triggers lowStockAlert!)
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(800);
    // 500 - 200 = 300 (> reorderPoint 100 -> safe)
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(300);

    // 240,000 - 10,000 discount = 230,000
    expect(result.order.totalAmount).toBe(230000);
    expect(result.order.paymentMethod).toBe("qris");
    expect(mockState.createdLogs).toHaveLength(3);
    expect(result.lowStockAlerts.map((a) => a.ingredientId)).toEqual([
      "ING01",
      "ING02",
    ]);
  });

  it("T2: rejects checkout exceeding available stock without mutating any ingredient", async () => {
    // 20 cups needs 2400 ml Susu UHT, only 2000 available
    await expect(
      createOrderWithBomDeduction({
        items: [{ menuItemId: "MN01", quantity: 20 }],
        paymentMethod: "cash",
        discountAmount: 0,
      })
    ).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      status: 400,
    });

    // Stock untouched
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(2000);
    expect(mockState.createdLogs).toHaveLength(0);
  });

  it("normalizes all 3 order channels properly", () => {
    expect(normalizeOrderChannel("Dine In")).toBe(OrderChannel.DINE_IN);
    expect(normalizeOrderChannel("Take Away")).toBe(OrderChannel.TAKEAWAY);
    expect(normalizeOrderChannel("Online Delivery")).toBe(
      OrderChannel.ONLINE_DELIVERY
    );
    expect(PaymentMethod.CASH).toBe("CASH");
  });

  it("BH-003: replays existing order atomically on duplicate Idempotency-Key and strips injected [idem:...] from user notes", async () => {
    const first = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "qris",
      discountAmount: 0,
      notes: "Pelanggan Budi [idem:poison-key]",
      idempotencyKey: "pos-attempt-123",
    });
    expect(first.idempotentReplay).toBe(false);
    expect(first.order.notes).not.toContain("[idem:poison-key]");
    expect(first.order.notes).toContain("[idem:pos-attempt-123]");

    const stockAfterFirst = mockState.ingredients.get("ING01")?.physicalStock;
    const replay = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "qris",
      discountAmount: 0,
      idempotencyKey: "pos-attempt-123",
    });

    expect(replay.idempotentReplay).toBe(true);
    expect(replay.order.id).toBe(first.order.id);
    expect(mockState.createdOrders).toHaveLength(1);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(stockAfterFirst);
  });
});

describe("Demo Reset Protection (D3 / F1)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  it("blocks POST /api/pos/reset with 403 when disabled or token mismatches", () => {
    process.env.ENABLE_DEMO_RESET = "false";
    process.env.ADMIN_RESET_TOKEN = "secret-admin-token";

    const req = new Request("http://localhost/api/pos/reset", {
      method: "POST",
      headers: { "x-admin-token": "secret-admin-token" },
    });
    expect(() => verifyDemoResetAccess(req)).toThrow(AppError);

    process.env.ENABLE_DEMO_RESET = "true";
    const wrongReq = new Request("http://localhost/api/pos/reset", {
      method: "POST",
      headers: { "x-admin-token": "wrong-token" },
    });
    expect(() => verifyDemoResetAccess(wrongReq)).toThrow(AppError);

    const validReq = new Request("http://localhost/api/pos/reset", {
      method: "POST",
      headers: { "x-admin-token": "secret-admin-token" },
    });
    expect(() => verifyDemoResetAccess(validReq)).not.toThrow();
  });
});

describe("Stock Integrity, Error Mapping & ID Entropy Regression (BH-012 / BH-013 / BH-015 / BH-022 / FND-001..003)", () => {
  beforeEach(() => {
    seedMockData();
  });

  it("BH-012: PATCH /api/ingredients/[id] rejects unit change with 409 CONFLICT when recipes > 0", async () => {
    mockState.recipeCountByIng.set("ING01", 2);
    const { PATCH } = await import("@/app/api/ingredients/[id]/route");

    const res = await PATCH(
      new Request("http://localhost/api/ingredients/ING01", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ unit: "ml" }),
      }),
      { params: Promise.resolve({ id: "ING01" }) }
    );
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };

    expect(res.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    expect(mockState.ingredients.get("ING01")?.unit).toBe(IngredientUnit.GRAM);
  });

  it("BH-013: POST /api/ingredients/[id]/opname rejects physicalStock < reservedStock with 400 VALIDATION_ERROR", async () => {
    mockState.ingredients.get("ING01")!.reservedStock = 250;
    const { POST } = await import("@/app/api/ingredients/[id]/opname/route");

    const res = await POST(
      new Request("http://localhost/api/ingredients/ING01/opname", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ physicalStock: 200, notes: "Cek opname" }),
      }),
      { params: Promise.resolve({ id: "ING01" }) }
    );
    const body = (await res.json()) as {
      success: boolean;
      error: { code: string };
    };

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.createdLogs).toHaveLength(0);
  });

  it("BH-015: POST /api/ingredients/[id]/restock calculates Weighted Moving Average unitCost", async () => {
    // ING02 starts with physicalStock=2000, unitCost=19. Restocking 2000 @ 23 => WMA = (2000*19 + 2000*23)/4000 = 21
    const { POST } = await import("@/app/api/ingredients/[id]/restock/route");

    const res = await POST(
      new Request("http://localhost/api/ingredients/ING02/restock", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount: 2000, unitCost: 23 }),
      }),
      { params: Promise.resolve({ id: "ING02" }) }
    );
    const body = (await res.json()) as {
      success: boolean;
      ingredient: { stock: number; costPerUnit: number };
    };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.ingredient.stock).toBe(4000);
    expect(body.ingredient.costPerUnit).toBe(21);
    expect(mockState.createdLogs).toHaveLength(1);
    expect(mockState.createdLogs[0]).toMatchObject({
      ingredientId: "ING02",
      mutationType: StockMutationType.RESTOCK,
      qtyChange: 2000,
      unitCostRecorded: 23,
    });
  });

  it("BH-022: POST /api/ingredients with stock > 0 writes initial RESTOCK InventoryLog", async () => {
    const { POST } = await import("@/app/api/ingredients/route");

    const res = await POST(
      new Request("http://localhost/api/ingredients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Sirup Vanilla",
          category: "flavor",
          unit: "ml",
          stock: 750,
          minStock: 150,
          costPerUnit: 45,
        }),
      })
    );
    const body = (await res.json()) as {
      success: boolean;
      ingredient: { id: string; stock: number };
    };

    expect(res.status).toBe(201);
    expect(body.success).toBe(true);
    expect(body.ingredient.stock).toBe(750);
    expect(mockState.createdLogs).toHaveLength(1);
    expect(mockState.createdLogs[0]).toMatchObject({
      ingredientId: body.ingredient.id,
      mutationType: StockMutationType.RESTOCK,
      qtyChange: 750,
      unitCostRecorded: 45,
    });
  });

  it("FND-003: createOrderWithBomDeduction() rejects recipe/ingredient unit mismatch with 409 CONFLICT even across multiple menus", async () => {
    const now = new Date();
    mockState.menus.set("MN02", {
      id: "MN02",
      name: "Americano Salah Satuan",
      unitPrice: 18000,
      isActive: true,
      category: "Classic Coffee",
      description: null,
      imageUrl: null,
      createdAt: now,
      updatedAt: now,
      recipes: [
        {
          id: "RCP099",
          menuId: "MN02",
          ingredientId: "ING01",
          qtyRequired: 18,
          unit: IngredientUnit.ML, // mismatches ING01 (GRAM)
        },
      ],
    });

    await expect(
      createOrderWithBomDeduction({
        items: [
          { menuItemId: "MN02", quantity: 1 }, // mismatched menu first
          { menuItemId: "MN01", quantity: 1 }, // matching menu second
        ],
        paymentMethod: "cash",
        discountAmount: 0,
      })
    ).rejects.toMatchObject({
      code: "CONFLICT",
      status: 409,
    });

    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.createdLogs).toHaveLength(0);
  });

  it("FND-001 & FND-002: mapUnknownError maps P2020/22003 to 400 VALIDATION_ERROR and createShortId10 produces 100 unique IDs <= 10 chars", () => {
    for (const err of [
      { code: "P2020" },
      { code: "22003" },
      { cause: { code: "22003" } },
      { code: "UNKNOWN", cause: { code: "P2020" } },
    ]) {
      const mapped = mapUnknownError(err);
      expect(mapped.code).toBe("VALIDATION_ERROR");
      expect(mapped.status).toBe(400);
    }

    const ids: string[] = [];
    for (let i = 0; i < 100; i++) {
      ids.push(createShortId10("ING"));
    }
    expect(new Set(ids).size).toBe(100);
    for (const id of ids) {
      expect(id.length).toBeLessThanOrEqual(10);
      expect(id.startsWith("ING")).toBe(true);
    }
  });
});

describe("Order Cancel / Void with Atomic Stock Restore", () => {
  beforeEach(() => {
    seedMockData();
  });

  it("restores exact stock, sets status=CANCELLED with null processedAt/completedAt, and writes RESTOCK audit logs with referenceOrderId=null", async () => {
    const created = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 2 }],
      paymentMethod: "qris",
      cashierName: "Barista Anas",
      discountAmount: 0,
      notes: "Pelanggan: Citra",
    });

    // After 2 cups: ING01 = 1000 - 36 = 964, ING02 = 2000 - 240 = 1760, ING04 = 500 - 40 = 460
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(964);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(1760);
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(460);
    expect(created.order.status).toBe("COMPLETED");

    const cancelled = await cancelOrderWithStockRestore({
      orderId: created.order.id,
      reason: "Salah input menu",
      performedBy: "Owner BeskaBean",
    });

    // Exact stock restored back to initial values
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(2000);
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(500);

    expect(cancelled.order.status).toBe("CANCELLED");
    expect(cancelled.order.notes).toContain("[VOID:Owner BeskaBean] Salah input menu");

    // Verify DB order row satisfies chk_orders_status_ts_consistency
    const storedOrder = mockState.createdOrders.find((o) => o.id === created.order.id);
    expect(storedOrder?.status).toBe(OrderStatus.CANCELLED);
    expect(storedOrder?.processedAt).toBeNull();
    expect(storedOrder?.completedAt).toBeNull();

    // Verify RESTOCK audit logs satisfy chk_inventory_logs_mutation_rules
    const restockLogs = mockState.createdLogs.filter(
      (l) => l.mutationType === StockMutationType.RESTOCK
    );
    expect(restockLogs).toHaveLength(3);
    for (const log of restockLogs) {
      expect(log.referenceOrderId).toBeNull();
      expect(Number(log.qtyChange)).toBeGreaterThan(0);
      expect(String(log.notes)).toContain(`[VOID:${created.order.id}]`);
      expect(String(log.notes)).toContain("Salah input menu");
    }

    expect(cancelled.restoredItems).toEqual([
      {
        ingredientId: "ING01",
        ingredientName: "Espresso Blend Beska",
        restoredQty: 36,
        unit: "gr",
      },
      {
        ingredientId: "ING02",
        ingredientName: "Susu UHT",
        restoredQty: 240,
        unit: "ml",
      },
      {
        ingredientId: "ING04",
        ingredientName: "Gula Aren Cair",
        restoredQty: 40,
        unit: "ml",
      },
    ]);

    // Verify receipt void banners & customer name extraction on cancelled order
    expect(extractCustomerNameFromNotes(cancelled.order.notes)).toBe("Citra");
    const html = buildReceiptHtml({ order: cancelled.order });
    const waText = formatReceiptWhatsApp({ order: cancelled.order });
    expect(html).toContain("*** DIBATALKAN (VOID) ***");
    expect(waText).toContain("_(TRANSAKSI DIBATALKAN / VOID)_");
  });

  it("rejects double cancellation with 409 CONFLICT and missing order with 404 NOT_FOUND", async () => {
    const created = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "cash",
      discountAmount: 0,
    });

    await cancelOrderWithStockRestore({
      orderId: created.order.id,
      performedBy: "Owner BeskaBean",
    });

    const logCountAfterFirstVoid = mockState.createdLogs.length;

    await expect(
      cancelOrderWithStockRestore({
        orderId: created.order.id,
        performedBy: "Owner BeskaBean",
      })
    ).rejects.toMatchObject({
      code: "CONFLICT",
      status: 409,
    });

    // No extra stock added or logs written on double cancel
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.createdLogs).toHaveLength(logCountAfterFirstVoid);

    await expect(
      cancelOrderWithStockRestore({
        orderId: "ORD-DOES-NOT-EXIST",
        performedBy: "Owner BeskaBean",
      })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("POST /api/orders/[id]/cancel allows empty body {} and redacts HPP & costPerUnit for kasir role", async () => {
    const created = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "cash",
      discountAmount: 0,
    });

    vi.mocked(requireRole).mockResolvedValueOnce({
      id: "USR-KASIR-01",
      username: "kasir",
      fullName: "Kasir BeskaBean",
      role: "kasir",
    });

    const { POST } = await import("@/app/api/orders/[id]/cancel/route");
    const res = await POST(
      new Request(`http://localhost/api/orders/${created.order.id}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: created.order.id }) }
    );
    const body = (await res.json()) as {
      success: boolean;
      order: { status: string; totalHPP: number; items: Array<{ hppPerUnit: number }> };
      ingredients: Array<{ costPerUnit: number }>;
      restoredItems: Array<{ ingredientId: string; restoredQty: number }>;
    };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.order.status).toBe("CANCELLED");
    expect(body.order.totalHPP).toBe(0);
    expect(body.order.items.every((it) => it.hppPerUnit === 0)).toBe(true);
    expect(body.ingredients.every((ing) => ing.costPerUnit === 0)).toBe(true);
    expect(body.restoredItems).toHaveLength(3);
  });
});

describe("Measurable Drink Modifiers (BOM-Accurate Checkout & Void)", () => {
  beforeEach(() => {
    seedMockData();
  });

  it("deducts exact 25% sweetener for less sugar with lower HPP, and 0% with NO 0-qty DEDUCT log for none sugar", async () => {
    // Baseline MN01 HPP = 18*233.2 + 120*19 + 20*25 = 4197.6 + 2280 + 500 = 6977.6
    const lessRes = await createOrderWithBomDeduction({
      items: [
        {
          menuItemId: "MN01",
          quantity: 1,
          modifiers: { sweetness: "less" },
        },
      ],
      paymentMethod: "cash",
      discountAmount: 0,
    });

    // 25% of 20ml = 5ml Gula Aren -> stock 500 - 5 = 495
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(495);
    expect(lessRes.order.totalAmount).toBe(24000);
    // HPP = 4197.6 + 2280 + 5*25 (125) = 6602.6
    expect(lessRes.order.totalHPP).toBe(6602.6);
    expect(lessRes.order.items[0].menuItemName).toBe("Kopi Susu Beska (Less Sugar 25%)");

    // Reset and test No Sugar (0%)
    seedMockData();
    const noneRes = await createOrderWithBomDeduction({
      items: [
        {
          menuItemId: "MN01",
          quantity: 1,
          modifiers: { sweetness: "none" },
        },
      ],
      paymentMethod: "qris",
      discountAmount: 0,
    });

    // 0% sweetener -> stock untouched (500), NO 0-qty DEDUCT log for ING04!
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(500);
    expect(mockState.createdLogs).toHaveLength(2);
    expect(mockState.createdLogs.map((l) => l.ingredientId)).toEqual(["ING01", "ING02"]);
    // HPP = 4197.6 + 2280 = 6477.6
    expect(noneRes.order.totalHPP).toBe(6477.6);
    expect(noneRes.order.items[0].menuItemName).toBe("Kopi Susu Beska (No Sugar 0%)");
  });

  it("applies extra_shot 150% coffee deduction + Rp 5.000 price delta + higher HPP, keeps distinct modified lines separate, and restores exact modified stock on cancel", async () => {
    const res = await createOrderWithBomDeduction({
      items: [
        // Line 1: Less Sugar + Extra Shot (qty 1)
        {
          menuItemId: "MN01",
          quantity: 1,
          modifiers: { sweetness: "less", coffee: "extra_shot" },
        },
        // Line 2: Normal (qty 1) -> stays separate from Line 1!
        {
          menuItemId: "MN01",
          quantity: 1,
        },
        // Duplicate of Line 1 -> merges into Line 1 (qty becomes 2)!
        {
          menuItemId: "MN01",
          quantity: 1,
          modifiers: { sweetness: "less", coffee: "extra_shot", ice: "normal" },
        },
      ],
      paymentMethod: "qris",
      discountAmount: 0,
    });

    // 2 separate order items (modified qty 2, normal qty 1)
    expect(res.order.items).toHaveLength(2);
    expect(res.order.items[0]).toMatchObject({
      menuItemId: "MN01",
      menuItemName: "Kopi Susu Beska (Less Sugar 25%, Extra Shot +50%)",
      quantity: 2,
      unitPrice: 29000, // 24000 + 5000
      subtotal: 58000,
    });
    expect(res.order.items[1]).toMatchObject({
      menuItemId: "MN01",
      menuItemName: "Kopi Susu Beska",
      quantity: 1,
      unitPrice: 24000,
      subtotal: 24000,
    });
    expect(res.order.totalAmount).toBe(82000);

    // Expected total deductions:
    // ING01 (coffee): 2 * (18 * 1.5 = 27) + 1 * 18 = 72gr -> 1000 - 72 = 928
    // ING02 (milk):   2 * 120 + 1 * 120 = 360ml -> 2000 - 360 = 1640
    // ING04 (sugar):  2 * (20 * 0.25 = 5) + 1 * 20 = 30ml -> 500 - 30 = 470
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(928);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(1640);
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(470);

    // Modified HPP per unit = 27*233.2 + 120*19 + 5*25 = 6296.4 + 2280 + 125 = 8701.4
    // Normal HPP per unit = 18*233.2 + 120*19 + 20*25 = 6977.6
    expect(res.order.items[0].hppPerUnit).toBe(8701.4);
    expect(res.order.items[1].hppPerUnit).toBe(6977.6);
    expect(res.order.totalHPP).toBe(Number((8701.4 * 2 + 6977.6).toFixed(2)));

    // Cancelling this modified order restores the EXACT modified deducted quantities!
    const cancelled = await cancelOrderWithStockRestore({
      orderId: res.order.id,
      reason: "Pelanggan batal",
      performedBy: "Owner BeskaBean",
    });

    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(1000);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(2000);
    expect(mockState.ingredients.get("ING04")?.physicalStock).toBe(500);
    expect(cancelled.restoredItems).toEqual([
      {
        ingredientId: "ING01",
        ingredientName: "Espresso Blend Beska",
        restoredQty: 72,
        unit: "gr",
      },
      {
        ingredientId: "ING02",
        ingredientName: "Susu UHT",
        restoredQty: 360,
        unit: "ml",
      },
      {
        ingredientId: "ING04",
        ingredientName: "Gula Aren Cair",
        restoredQty: 30,
        unit: "ml",
      },
    ]);
  });

  it("pos-modifiers helpers classify BeskaBean roles accurately, exclude ice on 500ml bottles and all groups on Snacks, and cap display names at 100 chars", () => {
    const ingMap = new Map<string, ModifierIngredientMeta>([
      ["ING01", { id: "ING01", name: "Espresso Blend Beska", category: "coffee", unit: "gr" }],
      ["ING02", { id: "ING02", name: "Susu UHT", category: "dairy", unit: "ml" }],
      ["ING05", { id: "ING05", name: "SKM", category: "dairy", unit: "ml" }],
      ["ING07", { id: "ING07", name: "Bubuk Keju", category: "dairy", unit: "gr" }],
      ["ING10", { id: "ING10", name: "Botol 500ml", category: "packaging", unit: "pcs" }],
    ]);

    const bottleMenu = {
      name: "Kopi Susu Beska 500ml",
      category: "Signature Coffee",
      recipe: [
        { ingredientId: "ING01", amount: 45 },
        { ingredientId: "ING02", amount: 300 },
        { ingredientId: "ING05", amount: 40 },
        { ingredientId: "ING10", amount: 1 },
      ],
    };
    const bottleGroups = getAvailableModifierGroups(bottleMenu, ingMap);
    expect(bottleGroups.map((g) => g.key)).toEqual(["sweetness", "coffee", "milk"]);

    // Cheese drink has no sweetener (Bubuk Keju is dairy+gr -> other)
    const cheeseMenu = {
      name: "Kopi Beska Keju",
      category: "Signature Coffee",
      recipe: [
        { ingredientId: "ING01", amount: 18 },
        { ingredientId: "ING02", amount: 120 },
        { ingredientId: "ING07", amount: 15 },
      ],
    };
    expect(getAvailableModifierGroups(cheeseMenu, ingMap).map((g) => g.key)).toEqual([
      "coffee",
      "milk",
      "ice",
    ]);
    // Extra sweetness should NOT add price delta on a menu without sweetener
    expect(computeModifierPriceDelta(cheeseMenu, ingMap, { sweetness: "extra" })).toBe(0);
    expect(computeModifiedRecipe(cheeseMenu, ingMap, { milk: "extra" })).toEqual([
      { ingredientId: "ING01", amount: 18 },
      { ingredientId: "ING02", amount: 150 },
      { ingredientId: "ING07", amount: 15 },
    ]);

    const snackMenu = {
      name: "Croissant Butter",
      category: "Snack",
      recipe: [{ ingredientId: "ING07", amount: 10 }],
    };
    expect(getAvailableModifierGroups(snackMenu, ingMap)).toEqual([]);
    expect(buildCartLineKey("MN01", { sweetness: "normal" })).toBe("MN01");
    expect(buildCartLineKey("MN01", { sweetness: "less" })).not.toBe("MN01");

    const longName = formatOrderItemDisplayName(
      "Kopi Signature BeskaBean Special Roast Single Origin Arabica Gayo Premium Edition",
      { sweetness: "extra", coffee: "extra_shot", milk: "extra", ice: "no_ice" }
    );
    expect(longName.length).toBeLessThanOrEqual(100);
    expect(longName.endsWith("...)")).toBe(true);

    // Very long menu name (>=97 chars) must not leave an unmatched closing parenthesis
    const ultraLongName = formatOrderItemDisplayName("A".repeat(98), {
      sweetness: "less",
    });
    expect(ultraLongName.length).toBe(100);
    expect(ultraLongName.endsWith("...")).toBe(true);
    expect(ultraLongName.endsWith("...)")).toBe(false);

    // Mixed-unit sweetener group (gr + ml) must set baseAmount/unit to null while scaling each item accurately
    const mixedIngMap = new Map<string, ModifierIngredientMeta>([
      ["ING04", { id: "ING04", name: "Gula Aren Cair", category: "sweetener", unit: "ml" }],
      ["ING99", { id: "ING99", name: "Gula Pasir", category: "sweetener", unit: "gr" }],
    ]);
    const mixedMenu = {
      name: "Kopi Gula Campur",
      category: "Signature Coffee",
      recipe: [
        { ingredientId: "ING04", amount: 12.5 },
        { ingredientId: "ING99", amount: 5.5 },
      ],
    };
    const mixedGroups = getAvailableModifierGroups(mixedMenu, mixedIngMap);
    const mixedSweetGroup = mixedGroups.find((g) => g.key === "sweetness");
    expect(mixedSweetGroup?.baseAmount).toBeNull();
    expect(mixedSweetGroup?.unit).toBeNull();
    expect(mixedSweetGroup?.options.every((o) => o.targetAmount === null && o.unit === null)).toBe(true);
    expect(computeModifiedRecipe(mixedMenu, mixedIngMap, { sweetness: "less" })).toEqual([
      { ingredientId: "ING04", amount: 3.125 },
      { ingredientId: "ING99", amount: 1.375 },
    ]);
  });

  it("handles IEEE-754 decimal stock boundaries (0.3 - 0.1 = 0.2) accurately and supports completing/cancelling PAID_RESERVED, PROCESSING, and PENDING orders", async () => {
    const now = new Date();
    // 0.3 - 0.1 in IEEE-754 is 0.19999999999999998; rounded availableStock must equal 0.2
    mockState.ingredients.get("ING01")!.physicalStock = 0.3;
    mockState.ingredients.get("ING01")!.reservedStock = 0.1;
    mockState.menus.set("MN99", {
      id: "MN99",
      name: "Espresso Mikro Presisi",
      unitPrice: 15000,
      isActive: true,
      category: "Classic Coffee",
      description: null,
      imageUrl: null,
      createdAt: now,
      updatedAt: now,
      recipes: [
        {
          id: "RCP999",
          menuId: "MN99",
          ingredientId: "ING01",
          qtyRequired: 0.2,
          unit: IngredientUnit.GRAM,
        },
      ],
    });

    const precisionOrder = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN99", quantity: 1 }],
      paymentMethod: "cash",
      discountAmount: 0,
    });
    expect(precisionOrder.order.totalAmount).toBe(15000);
    expect(precisionOrder.order.orderChannel).toBe("Dine-in");
    expect(precisionOrder.order.discountAmount).toBe(0);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(0.1);
    expect(mockState.createdLogs[0]).toMatchObject({
      ingredientId: "ING01",
      mutationType: StockMutationType.DEDUCT,
      qtyChange: -0.2,
    });

    // Reset stock to clean values for active-queue lifecycle tests
    mockState.ingredients.get("ING01")!.physicalStock = 500;
    mockState.ingredients.get("ING01")!.reservedStock = 36;
    mockState.ingredients.get("ING02")!.physicalStock = 1000;
    mockState.ingredients.get("ING02")!.reservedStock = 240;

    // 1. PAID_RESERVED cancel -> releases reservedStock WITHOUT changing physicalStock and logs RELEASE_RESERVE
    const paidAt = new Date(now.getTime() - 60_000);
    mockState.createdOrders.push({
      id: "ORD-RESERVED-CANCEL",
      status: OrderStatus.PAID_RESERVED,
      orderChannel: OrderChannel.TAKEAWAY,
      paymentMethod: PaymentMethod.QRIS,
      cashierName: "Staf Kasir",
      discountAmount: 2000,
      totalAmount: 22000,
      totalHpp: 6477.6,
      notes: null,
      createdAt: new Date(now.getTime() - 120_000),
      paidAt,
      processedAt: null,
      completedAt: null,
      items: [
        {
          id: "ITM-RES-1",
          menuId: "MN01",
          menuName: "Kopi Susu Beska",
          qty: 1,
          unitPrice: 24000,
          subtotal: 24000,
          hppPerUnit: 6477.6,
        },
      ],
    });
    mockState.createdLogs.push(
      {
        id: "LOG-RES-1",
        ingredientId: "ING01",
        mutationType: StockMutationType.RESERVE,
        qtyChange: 18,
        unitCostRecorded: 233.2,
        referenceOrderId: "ORD-RESERVED-CANCEL",
        createdAt: paidAt,
      },
      {
        id: "LOG-RES-2",
        ingredientId: "ING02",
        mutationType: StockMutationType.RESERVE,
        qtyChange: 120,
        unitCostRecorded: 19,
        referenceOrderId: "ORD-RESERVED-CANCEL",
        createdAt: paidAt,
      }
    );

    const cancelReserved = await cancelOrderWithStockRestore({
      orderId: "ORD-RESERVED-CANCEL",
      reason: "Pelanggan batal antre",
      performedBy: "Kasir BeskaBean",
    });
    expect(cancelReserved.order.status).toBe("CANCELLED");
    expect(cancelReserved.order.orderChannel).toBe("Takeaway");
    expect(cancelReserved.order.discountAmount).toBe(2000);
    expect(cancelReserved.stockAction).toBe("released_reserve");
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(500);
    expect(mockState.ingredients.get("ING01")?.reservedStock).toBe(18);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(1000);
    expect(mockState.ingredients.get("ING02")?.reservedStock).toBe(120);
    const releaseLogs = mockState.createdLogs.filter(
      (l) =>
        l.referenceOrderId === "ORD-RESERVED-CANCEL" &&
        l.mutationType === StockMutationType.RELEASE_RESERVE
    );
    expect(releaseLogs).toHaveLength(2);
    expect(releaseLogs.every((l) => Number(l.qtyChange) < 0)).toBe(true);

    // 2. PAID_RESERVED complete -> deducts physicalStock, releases reservedStock, logs DEDUCT, sets timestamps
    mockState.createdOrders.push({
      id: "ORD-RESERVED-DONE",
      status: OrderStatus.PAID_RESERVED,
      orderChannel: OrderChannel.ONLINE_DELIVERY,
      paymentMethod: PaymentMethod.QRIS,
      cashierName: "Online System",
      discountAmount: 0,
      totalAmount: 24000,
      totalHpp: 6477.6,
      notes: null,
      createdAt: new Date(now.getTime() - 120_000),
      paidAt,
      processedAt: null,
      completedAt: null,
      items: [
        {
          id: "ITM-RES-2",
          menuId: "MN01",
          menuName: "Kopi Susu Beska",
          qty: 1,
          unitPrice: 24000,
          subtotal: 24000,
          hppPerUnit: 6477.6,
        },
      ],
    });
    mockState.createdLogs.push(
      {
        id: "LOG-RES-3",
        ingredientId: "ING01",
        mutationType: StockMutationType.RESERVE,
        qtyChange: 18,
        unitCostRecorded: 233.2,
        referenceOrderId: "ORD-RESERVED-DONE",
        createdAt: paidAt,
      },
      {
        id: "LOG-RES-4",
        ingredientId: "ING02",
        mutationType: StockMutationType.RESERVE,
        qtyChange: 120,
        unitCostRecorded: 19,
        referenceOrderId: "ORD-RESERVED-DONE",
        createdAt: paidAt,
      }
    );

    const completeReserved = await completeOrderInProgress({
      orderId: "ORD-RESERVED-DONE",
      performedBy: "Kasir BeskaBean",
    });
    expect(completeReserved.order.status).toBe("COMPLETED");
    expect(completeReserved.order.orderChannel).toBe("Online Delivery");
    expect(completeReserved.alreadyDeducted).toBe(false);
    expect(completeReserved.deductedItems).toHaveLength(2);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(482);
    expect(mockState.ingredients.get("ING01")?.reservedStock).toBe(0);
    expect(mockState.ingredients.get("ING02")?.physicalStock).toBe(880);
    expect(mockState.ingredients.get("ING02")?.reservedStock).toBe(0);
    const doneRow = mockState.createdOrders.find((o) => o.id === "ORD-RESERVED-DONE")!;
    expect(doneRow.processedAt).toBeInstanceOf(Date);
    expect(doneRow.completedAt).toBeInstanceOf(Date);
    expect((doneRow.processedAt as Date).getTime()).toBeGreaterThanOrEqual(paidAt.getTime());
    expect((doneRow.completedAt as Date).getTime()).toBeGreaterThanOrEqual(
      (doneRow.processedAt as Date).getTime()
    );

    // Double-completing COMPLETED throws 409 CONFLICT
    await expect(
      completeOrderInProgress({
        orderId: "ORD-RESERVED-DONE",
        performedBy: "Kasir BeskaBean",
      })
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });

    // 3. PROCESSING complete -> does NOT double-deduct when DEDUCT logs already exist
    const processedAt = new Date(now.getTime() - 30_000);
    mockState.createdOrders.push({
      id: "ORD-PROC-DONE",
      status: OrderStatus.PROCESSING,
      orderChannel: OrderChannel.DINE_IN,
      paymentMethod: PaymentMethod.CASH,
      cashierName: "Barista Anas",
      discountAmount: 0,
      totalAmount: 24000,
      totalHpp: 6477.6,
      notes: null,
      createdAt: new Date(now.getTime() - 120_000),
      paidAt,
      processedAt,
      completedAt: null,
      items: [],
    });
    mockState.createdLogs.push({
      id: "LOG-PROC-DEDUCT-1",
      ingredientId: "ING01",
      mutationType: StockMutationType.DEDUCT,
      qtyChange: -18,
      unitCostRecorded: 233.2,
      referenceOrderId: "ORD-PROC-DONE",
      createdAt: processedAt,
    });
    const logsCountBeforeProcComplete = mockState.createdLogs.length;

    const completeProc = await completeOrderInProgress({
      orderId: "ORD-PROC-DONE",
      performedBy: "Kasir BeskaBean",
    });
    expect(completeProc.order.status).toBe("COMPLETED");
    expect(completeProc.alreadyDeducted).toBe(true);
    expect(completeProc.deductedItems).toEqual([]);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(482);
    expect(mockState.createdLogs.length).toBe(logsCountBeforeProcComplete);

    // 4. PROCESSING cancel -> restores physicalStock and clears processedAt/completedAt
    mockState.createdOrders.push({
      id: "ORD-PROC-CANCEL",
      status: OrderStatus.PROCESSING,
      orderChannel: OrderChannel.DINE_IN,
      paymentMethod: PaymentMethod.CASH,
      cashierName: "Barista Anas",
      discountAmount: 0,
      totalAmount: 24000,
      totalHpp: 6477.6,
      notes: null,
      createdAt: new Date(now.getTime() - 120_000),
      paidAt,
      processedAt,
      completedAt: null,
      items: [],
    });
    mockState.createdLogs.push({
      id: "LOG-PROC-DEDUCT-2",
      ingredientId: "ING01",
      mutationType: StockMutationType.DEDUCT,
      qtyChange: -18,
      unitCostRecorded: 233.2,
      referenceOrderId: "ORD-PROC-CANCEL",
      createdAt: processedAt,
    });

    const cancelProc = await cancelOrderWithStockRestore({
      orderId: "ORD-PROC-CANCEL",
      reason: "Mesin rusak",
      performedBy: "Kasir BeskaBean",
    });
    expect(cancelProc.order.status).toBe("CANCELLED");
    expect(cancelProc.stockAction).toBe("restored_physical");
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(500);
    const procCancelRow = mockState.createdOrders.find((o) => o.id === "ORD-PROC-CANCEL")!;
    expect(procCancelRow.processedAt).toBeNull();
    expect(procCancelRow.completedAt).toBeNull();

    // 5. PENDING complete respects availableStock (physical - reserved), deducts BOM, sets paidAt/processedAt/completedAt
    mockState.ingredients.get("ING01")!.physicalStock = 25;
    mockState.ingredients.get("ING01")!.reservedStock = 10; // available = 15 < 18 needed by MN01
    mockState.createdOrders.push({
      id: "ORD-PEND-DONE",
      status: OrderStatus.PENDING,
      orderChannel: OrderChannel.TAKEAWAY,
      paymentMethod: PaymentMethod.QRIS,
      cashierName: "Barista Anas",
      discountAmount: 0,
      totalAmount: 24000,
      totalHpp: 0,
      notes: null,
      createdAt: new Date(now.getTime() - 120_000),
      paidAt: null,
      processedAt: null,
      completedAt: null,
      items: [
        {
          id: "ITM-PEND-1",
          menuId: "MN01",
          menuName: "Kopi Susu Beska",
          qty: 1,
          unitPrice: 24000,
          subtotal: 24000,
          hppPerUnit: 0,
        },
      ],
    });

    await expect(
      completeOrderInProgress({
        orderId: "ORD-PEND-DONE",
        performedBy: "Kasir BeskaBean",
      })
    ).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", status: 400 });

    // Once physicalStock = 100 (available = 90 >= 18), PENDING completes cleanly without touching reservedStock (10)
    mockState.ingredients.get("ING01")!.physicalStock = 100;
    const completePending = await completeOrderInProgress({
      orderId: "ORD-PEND-DONE",
      performedBy: "Kasir BeskaBean",
    });
    expect(completePending.order.status).toBe("COMPLETED");
    expect(completePending.alreadyDeducted).toBe(false);
    expect(completePending.order.totalHPP).toBeGreaterThan(0);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(82);
    expect(mockState.ingredients.get("ING01")?.reservedStock).toBe(10);
    const pendDoneRow = mockState.createdOrders.find((o) => o.id === "ORD-PEND-DONE")!;
    expect(pendDoneRow.paidAt).toBeInstanceOf(Date);
    expect(pendDoneRow.processedAt).toBeInstanceOf(Date);
    expect(pendDoneRow.completedAt).toBeInstanceOf(Date);

    // 6. PENDING cancel -> transitions to CANCELLED with zero stock changes and zero new logs
    mockState.createdOrders.push({
      id: "ORD-PEND-CANCEL",
      status: OrderStatus.PENDING,
      orderChannel: OrderChannel.DINE_IN,
      paymentMethod: PaymentMethod.CASH,
      cashierName: "Barista Anas",
      discountAmount: 0,
      totalAmount: 24000,
      totalHpp: 0,
      notes: null,
      createdAt: new Date(now.getTime() - 60_000),
      paidAt: null,
      processedAt: null,
      completedAt: null,
      items: [],
    });
    const logsBeforePendingCancel = mockState.createdLogs.length;

    const cancelPending = await cancelOrderWithStockRestore({
      orderId: "ORD-PEND-CANCEL",
      reason: "Belum dibayar",
      performedBy: "Kasir BeskaBean",
    });
    expect(cancelPending.order.status).toBe("CANCELLED");
    expect(cancelPending.stockAction).toBe("none");
    expect(cancelPending.restoredItems).toEqual([]);
    expect(mockState.createdLogs.length).toBe(logsBeforePendingCancel);
    expect(mockState.ingredients.get("ING01")?.physicalStock).toBe(82);
    expect(mockState.ingredients.get("ING01")?.reservedStock).toBe(10);

    // Double-cancelling CANCELLED throws 409 CONFLICT
    await expect(
      cancelOrderWithStockRestore({
        orderId: "ORD-PEND-CANCEL",
        performedBy: "Kasir BeskaBean",
      })
    ).rejects.toMatchObject({ code: "CONFLICT", status: 409 });

    // serializeOrder channel mapping sanity check
    const serialized = serializeOrder(doneRow as never);
    expect(serialized.orderChannel).toBe("Online Delivery");
    expect(serialized.discountAmount).toBe(0);
  });

  it("scales bottled 500ml extra_shot surcharge to +Rp 10.000 (positive incremental margin) and avoids treating non-sweet flavor as sweetener", () => {
    const ingMap = new Map<string, ModifierIngredientMeta>([
      ["ING01", { id: "ING01", name: "Espresso Blend Beska", category: "coffee", unit: "gr" }],
      ["ING02", { id: "ING02", name: "Susu UHT", category: "dairy", unit: "ml" }],
      ["ING05", { id: "ING05", name: "SKM", category: "dairy", unit: "ml" }],
      ["ING06", { id: "ING06", name: "Sirup Bolu Kojo", category: "flavor", unit: "ml" }],
      ["ING10", { id: "ING10", name: "Botol 500ml", category: "packaging", unit: "pcs" }],
      ["ING90", { id: "ING90", name: "Bubuk Kayu Manis", category: "flavor", unit: "gr" }],
    ]);

    const bottleMenu = {
      name: "Kopi Susu Beska 500ml",
      category: "Signature Coffee",
      recipe: [
        { ingredientId: "ING01", amount: 45 },
        { ingredientId: "ING02", amount: 300 },
        { ingredientId: "ING05", amount: 40 },
        { ingredientId: "ING10", amount: 1 },
      ],
    };

    const extraShotDelta = computeModifierPriceDelta(bottleMenu, ingMap, {
      coffee: "extra_shot",
    });
    expect(extraShotDelta).toBe(10000);
    // Incremental HPP = 22.5gr * 233.2 = 5247 -> gross profit delta = +4753, Online Delivery net delta = +2753
    expect(extraShotDelta - 5247).toBeGreaterThan(0);
    expect(extraShotDelta * 0.8 - 5247).toBeGreaterThan(0);

    // Sirup Bolu Kojo (flavor + "Sirup" in name) still scales with sweetness, while non-sweet flavor powder does not
    const spicedLatte = {
      name: "Cinnamon Latte",
      category: "Signature Coffee",
      recipe: [
        { ingredientId: "ING01", amount: 18 },
        { ingredientId: "ING06", amount: 15 },
        { ingredientId: "ING90", amount: 3 },
      ],
    };
    expect(computeModifiedRecipe(spicedLatte, ingMap, { sweetness: "none" })).toEqual([
      { ingredientId: "ING01", amount: 18 },
      { ingredientId: "ING90", amount: 3 },
    ]);
  });

  it("maps transient Supabase/Prisma connection and pool timeout errors to 503 DATABASE_UNAVAILABLE", () => {
    for (const code of ["P1001", "P2024", "P2028"]) {
      const mapped = mapUnknownError({ code });
      expect(mapped.code).toBe("DATABASE_UNAVAILABLE");
      expect(mapped.status).toBe(503);
    }

    const poolTimeout = mapUnknownError(
      new Error("timeout exceeded when trying to connect")
    );
    expect(poolTimeout.code).toBe("DATABASE_UNAVAILABLE");
    expect(poolTimeout.status).toBe(503);
  });

  it("does not collide two distinct 128-char Idempotency-Key values sharing a 100-char prefix", async () => {
    const prefix = "k".repeat(105);
    const keyA = `${prefix}-A`;
    const keyB = `${prefix}-B`;

    const first = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "qris",
      discountAmount: 0,
      idempotencyKey: keyA,
    });
    const second = await createOrderWithBomDeduction({
      items: [{ menuItemId: "MN01", quantity: 1 }],
      paymentMethod: "qris",
      discountAmount: 0,
      idempotencyKey: keyB,
    });

    expect(first.idempotentReplay).toBe(false);
    expect(second.idempotentReplay).toBe(false);
    expect(second.order.id).not.toBe(first.order.id);
  });
});
