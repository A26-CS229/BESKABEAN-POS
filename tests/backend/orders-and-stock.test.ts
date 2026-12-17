import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  IngredientCategory,
  IngredientUnit,
  OrderChannel,
  PaymentMethod,
  StockMutationType,
} from "@/generated/prisma/enums";
import { AppError, mapUnknownError } from "@/lib/api/errors";
import { createShortId10 } from "@/lib/pos-serializers";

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
            unitCost?: number;
            lastRestockDate?: Date;
          };
        }) => {
          const ing = mockState.ingredients.get(where.id)!;
          if (data.physicalStock !== undefined) ing.physicalStock = data.physicalStock;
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
