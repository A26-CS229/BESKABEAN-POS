import {
  OrderChannel,
  OrderStatus,
  StockMutationType,
} from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";
import {
  computeIngredientStatus,
  createShortId20,
  serializeIngredient,
  serializeOrder,
  toPrismaPaymentMethod,
} from "@/lib/pos-serializers";
import { calculateMenuHpp } from "@/lib/services/hppService";
import type { Ingredient, LowStockAlertItem, Order } from "@/types";

export interface CheckoutItemInput {
  menuItemId: string;
  quantity: number;
}

export interface CreateOrderServiceInput {
  items: CheckoutItemInput[];
  paymentMethod: "cash" | "qris" | "transfer";
  cashierName?: string;
  orderChannelInput?: string;
  discountAmount: number;
  notes?: string;
  idempotencyKey?: string;
  createdAtOverride?: Date;
}

export interface CreateOrderServiceResult {
  order: Order;
  ingredients: Ingredient[];
  lowStockAlerts: LowStockAlertItem[];
  idempotentReplay?: boolean;
}

export function buildIdempotencyMarker(key: string): string {
  const sanitized = key.trim().replace(/[\[\]]/g, "").slice(0, 100);
  return `[idem:${sanitized}]`;
}

export function normalizeOrderChannel(input?: string): OrderChannel {
  if (!input) return OrderChannel.DINE_IN;
  const normalized = input.trim().toLowerCase();
  if (normalized === "take away" || normalized === "takeaway") {
    return OrderChannel.TAKEAWAY;
  }
  if (normalized === "online delivery") {
    return OrderChannel.ONLINE_DELIVERY;
  }
  return OrderChannel.DINE_IN;
}

export async function createOrderWithBomDeduction(
  input: CreateOrderServiceInput
): Promise<CreateOrderServiceResult> {
  const paymentMethod = toPrismaPaymentMethod(input.paymentMethod);
  const orderChannel = normalizeOrderChannel(input.orderChannelInput);
  const cashierName = input.cashierName?.trim() || "Staf Kasir Beska";
  const discountAmount = Number(input.discountAmount.toFixed(2));
  const idempotencyMarker = input.idempotencyKey?.trim()
    ? buildIdempotencyMarker(input.idempotencyKey)
    : null;

  // Idempotency replay guard: prevent duplicate orders on double-click/retry
  if (idempotencyMarker) {
    const existingOrder = await prisma.order.findFirst({
      where: { notes: { contains: idempotencyMarker } },
      include: { items: true },
      orderBy: { createdAt: "desc" },
    });
    if (existingOrder) {
      const allIngredients = await prisma.ingredient.findMany({
        orderBy: { id: "asc" },
      });
      const serializedIngredients = allIngredients.map(serializeIngredient);
      return {
        order: serializeOrder(existingOrder),
        ingredients: serializedIngredients,
        lowStockAlerts: buildLowStockAlerts(serializedIngredients),
        idempotentReplay: true,
      };
    }
  }

  // Merge duplicate menuItemId lines safely while preserving order
  const mergedItemsMap = new Map<string, number>();
  for (const item of input.items) {
    mergedItemsMap.set(
      item.menuItemId,
      (mergedItemsMap.get(item.menuItemId) ?? 0) + item.quantity
    );
  }
  const mergedItems = Array.from(mergedItemsMap.entries()).map(
    ([menuItemId, quantity]) => ({ menuItemId, quantity })
  );

  return prisma.$transaction(async (tx) => {
    const menuIds = mergedItems.map((i) => i.menuItemId);
    const menus = await tx.menu.findMany({
      where: { id: { in: menuIds }, isActive: true },
      include: { recipes: true },
    });
    const menuMap = new Map(menus.map((m) => [m.id, m]));

    const requiredUsage = new Map<string, number>();
    let grossTotal = 0;

    for (const item of mergedItems) {
      const menu = menuMap.get(item.menuItemId);
      if (!menu) {
        const exists = await tx.menu.findUnique({
          where: { id: item.menuItemId },
          select: { id: true },
        });
        if (exists) {
          throw new AppError("CONFLICT", "Menu ini sedang tidak tersedia.", 409);
        }
        throw new AppError(
          "NOT_FOUND",
          `Menu dengan ID '${item.menuItemId}' tidak ditemukan.`,
          404
        );
      }

      grossTotal += Number(menu.unitPrice) * item.quantity;
      for (const r of menu.recipes) {
        const needed = Number(r.qtyRequired) * item.quantity;
        requiredUsage.set(
          r.ingredientId,
          Number(((requiredUsage.get(r.ingredientId) ?? 0) + needed).toFixed(3))
        );
      }
    }

    if (discountAmount > grossTotal) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Nominal diskon (Rp ${discountAmount.toLocaleString("id-ID")}) tidak boleh melebihi subtotal pesanan (Rp ${grossTotal.toLocaleString("id-ID")}).`,
        400,
        [
          {
            field: "discountAmount",
            message: "Nominal diskon tidak boleh melebihi subtotal pesanan.",
          },
        ]
      );
    }

    const ingredientIds = [...requiredUsage.keys()].sort();
    // Lock stock rows in a deterministic sorted order to prevent deadlocks & overselling
    for (const ingredientId of ingredientIds) {
      await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${ingredientId} FOR UPDATE`;
    }

    const lockedIngredients =
      ingredientIds.length > 0
        ? await tx.ingredient.findMany({
            where: { id: { in: ingredientIds } },
            orderBy: { id: "asc" },
          })
        : [];
    const ingredientMap = new Map(lockedIngredients.map((i) => [i.id, i]));

    for (const [ingId, needed] of requiredUsage.entries()) {
      const ing = ingredientMap.get(ingId);
      if (!ing) {
        throw new AppError(
          "NOT_FOUND",
          `Bahan baku '${ingId}' pada resep tidak ditemukan.`,
          404
        );
      }
      const physicalStock = Number(ing.physicalStock);
      const reservedStock = Number(ing.reservedStock);
      const availableStock = Math.max(0, physicalStock - reservedStock);
      if (availableStock < needed) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          `Stok tidak cukup! "${ing.name}" tersedia ${availableStock} ${ing.unit}, dibutuhkan ${needed} ${ing.unit}.`,
          400
        );
      }
    }

    const costMap = new Map(
      lockedIngredients.map((ing) => [
        ing.id,
        { id: ing.id, name: ing.name, unitCost: Number(ing.unitCost) },
      ])
    );

    let totalHpp = 0;
    const orderItemsCreate = mergedItems.map((item, idx) => {
      const menu = menuMap.get(item.menuItemId)!;
      const unitPrice = Number(menu.unitPrice);
      const subtotal = Number((unitPrice * item.quantity).toFixed(2));
      const hppPerUnit = calculateMenuHpp(
        menu.recipes.map((r) => ({
          ingredientId: r.ingredientId,
          qtyRequired: Number(r.qtyRequired),
        })),
        costMap
      );
      totalHpp += hppPerUnit * item.quantity;

      return {
        id: createShortId20("ITM", idx),
        menuId: menu.id,
        menuName: menu.name,
        qty: item.quantity,
        unitPrice,
        subtotal,
        hppPerUnit,
      };
    });

    const totalAmount = Number((grossTotal - discountAmount).toFixed(2));
    const now = input.createdAtOverride ?? new Date();
    const orderId = createShortId20("ORD");
    const combinedNotes = idempotencyMarker
      ? input.notes
        ? `${input.notes} ${idempotencyMarker}`
        : idempotencyMarker
      : input.notes ?? null;

    const createdOrder = await tx.order.create({
      data: {
        id: orderId,
        status: OrderStatus.COMPLETED,
        orderChannel,
        paymentMethod,
        cashierName,
        discountAmount,
        totalAmount,
        totalHpp: Number(totalHpp.toFixed(2)),
        notes: combinedNotes,
        createdAt: now,
        paidAt: now,
        processedAt: now,
        completedAt: now,
        items: {
          create: orderItemsCreate,
        },
      },
      include: { items: true },
    });

    const logRows: Array<{
      id: string;
      ingredientId: string;
      mutationType: StockMutationType;
      qtyChange: number;
      unitCostRecorded: number;
      referenceOrderId: string;
      performedBy: string;
      notes: string;
      createdAt: Date;
    }> = [];

    let logSeq = 0;
    for (const [ingId, needed] of requiredUsage.entries()) {
      const ing = ingredientMap.get(ingId)!;
      const nextStock = Number(
        Math.max(0, Number(ing.physicalStock) - needed).toFixed(3)
      );
      await tx.ingredient.update({
        where: { id: ingId },
        data: { physicalStock: nextStock },
      });

      logRows.push({
        id: createShortId20("LOG", logSeq++),
        ingredientId: ingId,
        mutationType: StockMutationType.DEDUCT,
        qtyChange: -Number(needed.toFixed(3)),
        unitCostRecorded: Number(ing.unitCost),
        referenceOrderId: createdOrder.id,
        performedBy: cashierName,
        notes: `Auto-BOM deduction from POS order ${createdOrder.id}`,
        createdAt: now,
      });
    }

    if (logRows.length > 0) {
      await tx.inventoryLog.createMany({ data: logRows });
    }

    const allIngredients = await tx.ingredient.findMany({
      orderBy: { id: "asc" },
    });
    const serializedIngredients = allIngredients.map(serializeIngredient);

    return {
      order: serializeOrder(createdOrder),
      ingredients: serializedIngredients,
      lowStockAlerts: buildLowStockAlerts(serializedIngredients),
      idempotentReplay: false,
    };
  });
}

function buildLowStockAlerts(
  serializedIngredients: Ingredient[]
): LowStockAlertItem[] {
  return serializedIngredients
    .filter((ing) => {
      const available = ing.availableStock ?? ing.stock;
      return available <= ing.minStock;
    })
    .map((ing) => {
      const available = ing.availableStock ?? ing.stock;
      const status = computeIngredientStatus(available, ing.minStock);
      const isEmergency = ing.minStock > 0 && available <= ing.minStock * 0.65;
      return {
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: ing.unit,
        currentStock: ing.stock,
        availableStock: available,
        minStock: ing.minStock,
        status,
        severity: status === "HABIS" || isEmergency ? "critical" : "warning",
        reason:
          status === "HABIS"
            ? "Stok bahan baku habis (0)."
            : isEmergency
            ? "Stok menyentuh batas darurat (≤ 65% batas minimum)."
            : "Stok berada di bawah atau sama dengan batas minimum.",
      };
    });
}
