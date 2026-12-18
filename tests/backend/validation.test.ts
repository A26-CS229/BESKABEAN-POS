import { describe, expect, it } from "vitest";
import { IngredientUnit } from "@/generated/prisma/enums";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import { AppError } from "@/lib/api/errors";
import {
  cancelOrderSchema,
  chatRequestSchema,
  createIngredientSchema,
  createMenuSchema,
  createOrderSchema,
  dashboardQuerySchema,
  listOrdersQuerySchema,
  opnameSchema,
  orderItemModifiersSchema,
  parseBody,
  restockSchema,
  updateIngredientSchema,
} from "@/lib/validation";

function makeJsonRequest(payload: unknown): Request {
  return new Request("http://localhost/api/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

describe("Backend Zod Validation (Testing T1, T2, T3, T6)", () => {
  it("T1: accepts valid ingredient payload", async () => {
    const parsed = await parseBody(
      createIngredientSchema,
      makeJsonRequest({
        name: "Sirup Hazelnut",
        category: "flavor",
        unit: "ml",
        stock: 1000,
        minStock: 250,
        costPerUnit: 40,
      })
    );
    expect(parsed.name).toBe("Sirup Hazelnut");
    expect(parsed.stock).toBe(1000);
  });

  it("T1: rejects empty name, negative stock, and letter string in numeric stock", async () => {
    await expect(
      parseBody(
        createIngredientSchema,
        makeJsonRequest({ name: "   ", stock: 10 })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(
        createIngredientSchema,
        makeJsonRequest({ name: "Kopi", stock: -5 })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(
        createIngredientSchema,
        makeJsonRequest({ name: "Kopi", stock: "abc" })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("C2: rejects direct stock mutation via PATCH /ingredients/[id]", async () => {
    await expect(
      parseBody(
        updateIngredientSchema,
        makeJsonRequest({ name: "Susu UHT", stock: 5000 })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("T1/B3: rejects duplicate ingredientId or non-positive amount in menu recipe", async () => {
    await expect(
      parseBody(
        createMenuSchema,
        makeJsonRequest({
          name: "Kopi Susu Duplikat",
          price: 25000,
          recipe: [
            { ingredientId: "ING01", amount: 18 },
            { ingredientId: "ING01", amount: 10 },
          ],
        })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(
        createMenuSchema,
        makeJsonRequest({
          name: "Kopi Susu Minus",
          price: 25000,
          recipe: [{ ingredientId: "ING01", amount: 0 }],
        })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    // Below PostgreSQL DECIMAL(12,3) precision (< 0.001) would round to 0.000
    await expect(
      parseBody(
        createMenuSchema,
        makeJsonRequest({
          name: "Kopi Terlalu Kecil",
          price: 25000,
          recipe: [{ ingredientId: "ING01", amount: 0.0001 }],
        })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    const minPrecision = await parseBody(
      createMenuSchema,
      makeJsonRequest({
        name: "Kopi Presisi 0.001",
        price: 25000,
        recipe: [{ ingredientId: "ING01", amount: 0.001 }],
      })
    );
    expect(minPrecision.recipe[0].amount).toBe(0.001);
  });

  it("T2: rejects order with empty items or quantity 0", async () => {
    await expect(
      parseBody(createOrderSchema, makeJsonRequest({ items: [] }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(
        createOrderSchema,
        makeJsonRequest({ items: [{ menuItemId: "MN01", quantity: 0 }] })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("T3: rejects letters and negative values in restock and opname", async () => {
    await expect(
      parseBody(restockSchema, makeJsonRequest({ amount: 0 }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(restockSchema, makeJsonRequest({ amount: "seribu" }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(opnameSchema, makeJsonRequest({ physicalStock: -1 }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    await expect(
      parseBody(opnameSchema, makeJsonRequest({ physicalStock: "abc" }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("T6: rejects empty or whitespace-only chat messages", async () => {
    await expect(
      parseBody(chatRequestSchema, makeJsonRequest({ message: "   " }))
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("B7: returns 400 VALIDATION_ERROR on malformed JSON body", async () => {
    const brokenReq = new Request("http://localhost/api/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid-json",
    });

    await expect(parseBody(createIngredientSchema, brokenReq)).rejects.toBeInstanceOf(
      AppError
    );
    await expect(parseBody(createIngredientSchema, brokenReq)).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });
  });

  it("validates dashboard period query parameter", () => {
    expect(dashboardQuerySchema.safeParse({ period: "30d" }).success).toBe(true);
    expect(dashboardQuerySchema.safeParse({ period: "month-2025-12" }).success).toBe(
      true
    );
    expect(dashboardQuerySchema.safeParse({ period: "invalid-period" }).success).toBe(
      false
    );
  });

  it("BH-023 & PRB-002: rejects numeric overflow, trailing garbage in pagination, and extreme date ranges", async () => {
    await expect(
      parseBody(
        createIngredientSchema,
        makeJsonRequest({ name: "Kopi", costPerUnit: 1e15 })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    expect(listOrdersQuerySchema.safeParse({ page: "1abc" }).success).toBe(false);
    expect(listOrdersQuerySchema.safeParse({ limit: "10.5" }).success).toBe(false);
    expect(
      dashboardQuerySchema.safeParse({ from: "9999-12-01", to: "9999-12-31" }).success
    ).toBe(false);
    expect(
      dashboardQuerySchema.safeParse({ from: "2020-01-01", to: "2025-12-31" }).success
    ).toBe(false);
    expect(
      dashboardQuerySchema.safeParse({ from: "2025-01-01", to: "2025-12-31" }).success
    ).toBe(true);
  });

  it("validates orderItemModifiersSchema and createOrderSchema modifiers strictly", async () => {
    const valid = await parseBody(
      createOrderSchema,
      makeJsonRequest({
        items: [
          {
            menuItemId: "MN01",
            quantity: 2,
            modifiers: {
              sweetness: "less",
              coffee: "extra_shot",
              milk: "extra",
              ice: "no_ice",
            },
          },
        ],
        paymentMethod: "qris",
      })
    );
    expect(valid.items[0].modifiers).toEqual({
      sweetness: "less",
      coffee: "extra_shot",
      milk: "extra",
      ice: "no_ice",
    });

    await expect(
      parseBody(
        createOrderSchema,
        makeJsonRequest({
          items: [
            {
              menuItemId: "MN01",
              quantity: 1,
              modifiers: { sweetness: "super_sweet" },
            },
          ],
        })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });

    expect(
      orderItemModifiersSchema.safeParse({ unknownField: "extra" }).success
    ).toBe(false);
  });

  it("validates cancelOrderSchema allowing empty object and rejecting overly long reason", async () => {
    expect(cancelOrderSchema.safeParse({}).success).toBe(true);
    expect(
      cancelOrderSchema.safeParse({ reason: "Salah input transaksi" }).success
    ).toBe(true);
    expect(
      cancelOrderSchema.safeParse({ reason: "a".repeat(201) }).success
    ).toBe(false);
    expect(
      cancelOrderSchema.safeParse({ reason: 12345 }).success
    ).toBe(false);
  });

  it("enforces >=0.001 restock/waste floor, bounds page <= 100000, and maps 'piece' to PCS", async () => {
    const { restockSchema, wasteSchema, ingredientLogsQuerySchema } = await import(
      "@/lib/validation"
    );

    expect(restockSchema.safeParse({ amount: 0.0001 }).success).toBe(false);
    expect(restockSchema.safeParse({ amount: 0.001 }).success).toBe(true);
    expect(wasteSchema.safeParse({ amount: 0.0001, reason: "Tumpah" }).success).toBe(false);
    expect(wasteSchema.safeParse({ amount: 0.001, reason: "Tumpah" }).success).toBe(true);

    expect(ingredientLogsQuerySchema.safeParse({ page: "100000000" }).success).toBe(false);
    expect(listOrdersQuerySchema.safeParse({ page: "100000000" }).success).toBe(false);
    expect(toPrismaIngredientUnit("piece")).toBe(IngredientUnit.PCS);
  });
});
