import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  IngredientCategory,
  IngredientUnit,
  OrderChannel,
  PaymentMethod,
} from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";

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
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { physicalStock: number };
        }) => {
          const ing = mockState.ingredients.get(where.id)!;
          ing.physicalStock = data.physicalStock;
          return ing;
        }
      ),
    },
    order: {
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
