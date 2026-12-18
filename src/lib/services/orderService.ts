import {
  IngredientUnit,
  OrderChannel,
  OrderStatus,
  StockMutationType,
} from "@/generated/prisma/enums";
import { AppError } from "@/lib/api/errors";
import { prisma } from "@/lib/prisma";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  buildCartLineKey,
  computeModifiedRecipe,
  computeModifierPriceDelta,
  formatOrderItemDisplayName,
  normalizeModifiers,
  sanitizeModifiersForMenu,
  type ModifierIngredientMeta,
  type ModifierMenuInput,
} from "@/lib/pos-modifiers";
import {
  computeIngredientStatus,
  createShortId20,
  fromPrismaIngredientCategory,
  serializeIngredient,
  serializeOrder,
  toPrismaPaymentMethod,
} from "@/lib/pos-serializers";
import { calculateMenuHpp } from "@/lib/services/hppService";
import type {
  Ingredient,
  LowStockAlertItem,
  Order,
  OrderItemModifiers,
  RecipeItem,
  RestoredStockItem,
} from "@/types";

export interface CheckoutItemInput {
  menuItemId: string;
  quantity: number;
  modifiers?: OrderItemModifiers;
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

export interface CancelOrderServiceInput {
  orderId: string;
  reason?: string;
  performedBy: string;
}

export interface CancelOrderServiceResult {
  order: Order;
  ingredients: Ingredient[];
  lowStockAlerts: LowStockAlertItem[];
  restoredItems: RestoredStockItem[];
}

export function buildIdempotencyMarker(key: string): string {
  const sanitized = key
    .trim()
    .replace(/[\[\]]/g, "")
    .slice(0, 100);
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
  input: CreateOrderServiceInput,
): Promise<CreateOrderServiceResult> {
  const paymentMethod = toPrismaPaymentMethod(input.paymentMethod);
  const orderChannel = normalizeOrderChannel(input.orderChannelInput);
  const cashierName = input.cashierName?.trim() || "Staf Kasir Beska";
  const discountAmount = Number(input.discountAmount.toFixed(2));
  const normalizedIdempotencyKey = input.idempotencyKey?.trim()
    ? input.idempotencyKey.trim().slice(0, 128)
    : null;
  const idempotencyMarker = normalizedIdempotencyKey
    ? buildIdempotencyMarker(normalizedIdempotencyKey)
    : null;
  // Strip any user-supplied `[idem:...]` marker from notes to prevent key poisoning
  const sanitizedNotes = input.notes?.replace(/\[idem:[^\]]*\]/gi, "").trim();

  // Pre-merge identical (menuItemId + normalized modifier key) lines while preserving order
  const preMergedMap = new Map<
    string,
    { menuItemId: string; quantity: number; modifiers?: OrderItemModifiers }
  >();
  for (const item of input.items) {
    const normalizedMods = normalizeModifiers(item.modifiers);
    const key = buildCartLineKey(item.menuItemId, normalizedMods);
    const existing = preMergedMap.get(key);
    if (existing) {
      existing.quantity += item.quantity;
    } else {
      preMergedMap.set(key, {
        menuItemId: item.menuItemId,
        quantity: item.quantity,
        ...(normalizedMods ? { modifiers: normalizedMods } : {}),
      });
    }
  }
  const preMergedItems = Array.from(preMergedMap.values());

  return prisma.$transaction(async (tx) => {
    // Atomic idempotency replay guard inside the transaction with advisory lock.
    // Cast void -> text so Prisma 7 (@prisma/adapter-pg) can deserialize the row cleanly.
    if (normalizedIdempotencyKey && idempotencyMarker) {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${idempotencyMarker}))::text`;
      const existingOrder = await tx.order.findFirst({
        where: {
          OR: [
            { idempotencyKey: normalizedIdempotencyKey },
            {
              AND: [
                { idempotencyKey: null },
                { notes: { contains: idempotencyMarker } },
              ],
            },
          ],
        },
        include: { items: true },
        orderBy: { createdAt: "desc" },
      });
      if (existingOrder) {
        const allIngredients = await tx.ingredient.findMany({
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
    const menuIds = Array.from(new Set(preMergedItems.map((i) => i.menuItemId)));
    const menus = await tx.menu.findMany({
      where: { id: { in: menuIds }, isActive: true },
      include: { recipes: true },
    });
    const menuMap = new Map(menus.map((m) => [m.id, m]));

    // Validate all requested menus exist and are active
    for (const item of preMergedItems) {
      const menu = menuMap.get(item.menuItemId);
      if (!menu) {
        const exists = await tx.menu.findUnique({
          where: { id: item.menuItemId },
          select: { id: true },
        });
        if (exists) {
          throw new AppError(
            "CONFLICT",
            "Menu ini sedang tidak tersedia.",
            409,
          );
        }
        throw new AppError(
          "NOT_FOUND",
          `Menu dengan ID '${item.menuItemId}' tidak ditemukan.`,
          404,
        );
      }
    }

    // Fetch ingredient metadata needed to classify modifier roles before locking/calculating
    const recipeIngredientIds = Array.from(
      new Set(
        menus.flatMap((m) => m.recipes.map((r) => r.ingredientId)),
      ),
    ).sort();
    const metaIngredients =
      recipeIngredientIds.length > 0
        ? await tx.ingredient.findMany({
            where: { id: { in: recipeIngredientIds } },
            orderBy: { id: "asc" },
          })
        : [];
    const ingredientMetaMap = new Map<string, ModifierIngredientMeta>(
      metaIngredients.map((ing) => [
        ing.id,
        {
          id: ing.id,
          name: ing.name,
          category: fromPrismaIngredientCategory(ing.category),
          unit: fromPrismaIngredientUnit(ing.unit),
        },
      ]),
    );

    // Sanitize modifiers against each menu's applicable groups and merge equivalent lines
    const mergedLinesMap = new Map<
      string,
      {
        menuItemId: string;
        quantity: number;
        modifiers?: OrderItemModifiers;
        menuInput: ModifierMenuInput;
      }
    >();
    for (const item of preMergedItems) {
      const menu = menuMap.get(item.menuItemId)!;
      const menuInput: ModifierMenuInput = {
        id: menu.id,
        name: menu.name,
        category: menu.category,
        recipe: menu.recipes.map((r) => ({
          ingredientId: r.ingredientId,
          amount: Number(r.qtyRequired),
        })),
      };
      const sanitizedMods = sanitizeModifiersForMenu(
        menuInput,
        ingredientMetaMap,
        item.modifiers,
      );
      const lineKey = buildCartLineKey(menu.id, sanitizedMods);
      const existing = mergedLinesMap.get(lineKey);
      if (existing) {
        existing.quantity += item.quantity;
      } else {
        mergedLinesMap.set(lineKey, {
          menuItemId: menu.id,
          quantity: item.quantity,
          ...(sanitizedMods ? { modifiers: sanitizedMods } : {}),
          menuInput,
        });
      }
    }

    const preparedLines: Array<{
      menuItemId: string;
      quantity: number;
      modifiers?: OrderItemModifiers;
      effectiveRecipe: RecipeItem[];
      unitPrice: number;
      subtotal: number;
      displayName: string;
    }> = [];

    const requiredUsage = new Map<string, number>();
    const requiredUnits = new Map<string, Set<IngredientUnit>>();
    let grossTotal = 0;

    for (const line of mergedLinesMap.values()) {
      const menu = menuMap.get(line.menuItemId)!;
      const recipeUnitByIng = new Map(
        menu.recipes.map((r) => [r.ingredientId, r.unit]),
      );

      const effectiveRecipe = computeModifiedRecipe(
        line.menuInput,
        ingredientMetaMap,
        line.modifiers,
      );
      const priceDelta = computeModifierPriceDelta(
        line.menuInput,
        ingredientMetaMap,
        line.modifiers,
      );
      const unitPrice = Number((Number(menu.unitPrice) + priceDelta).toFixed(2));
      const subtotal = Number((unitPrice * line.quantity).toFixed(2));
      const displayName = formatOrderItemDisplayName(menu.name, line.modifiers, 100);

      grossTotal = Number((grossTotal + subtotal).toFixed(2));
      preparedLines.push({
        menuItemId: menu.id,
        quantity: line.quantity,
        modifiers: line.modifiers,
        effectiveRecipe,
        unitPrice,
        subtotal,
        displayName,
      });

      for (const r of effectiveRecipe) {
        const needed = Number((r.amount * line.quantity).toFixed(3));
        if (needed <= 0) continue;
        requiredUsage.set(
          r.ingredientId,
          Number(
            ((requiredUsage.get(r.ingredientId) ?? 0) + needed).toFixed(3),
          ),
        );
        const recipeUnit = recipeUnitByIng.get(r.ingredientId);
        if (recipeUnit) {
          const unitSet = requiredUnits.get(r.ingredientId) ?? new Set<IngredientUnit>();
          unitSet.add(recipeUnit);
          requiredUnits.set(r.ingredientId, unitSet);
        }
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
        ],
      );
    }

    const ingredientIds = [...requiredUsage.keys()].sort();
    // Lock stock rows in a deterministic sorted order in a single round-trip to prevent deadlocks & overselling
    if (ingredientIds.length > 0) {
      await tx.$queryRaw`
        SELECT ingredient_id
        FROM ingredients
        WHERE ingredient_id = ANY(${ingredientIds}::text[])
        ORDER BY ingredient_id ASC
        FOR UPDATE
      `;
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
          404,
        );
      }
      const recipeUnits = requiredUnits.get(ingId);
      if (recipeUnits) {
        for (const recipeUnit of recipeUnits) {
          if (recipeUnit && recipeUnit !== ing.unit) {
            throw new AppError(
              "CONFLICT",
              `Satuan resep untuk "${ing.name}" (${recipeUnit}) tidak sesuai dengan satuan master bahan (${ing.unit}).`,
              409,
            );
          }
        }
      }
      const physicalStock = Number(ing.physicalStock);
      const reservedStock = Number(ing.reservedStock);
      const availableStock = Number(
        Math.max(0, physicalStock - reservedStock).toFixed(3),
      );
      if (availableStock < needed) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          `Stok tidak cukup! "${ing.name}" tersedia ${availableStock} ${ing.unit}, dibutuhkan ${needed} ${ing.unit}.`,
          400,
        );
      }
    }

    const costMap = new Map(
      lockedIngredients.map((ing) => [
        ing.id,
        { id: ing.id, name: ing.name, unitCost: Number(ing.unitCost) },
      ]),
    );

    let totalHpp = 0;
    const orderItemsCreate = preparedLines.map((line, idx) => {
      const hppPerUnit = calculateMenuHpp(
        line.effectiveRecipe.map((r) => ({
          ingredientId: r.ingredientId,
          qtyRequired: r.amount,
        })),
        costMap,
      );
      totalHpp += hppPerUnit * line.quantity;

      return {
        id: createShortId20("ITM", idx),
        menuId: line.menuItemId,
        menuName: line.displayName,
        qty: line.quantity,
        unitPrice: line.unitPrice,
        subtotal: line.subtotal,
        hppPerUnit,
      };
    });

    const totalAmount = Number((grossTotal - discountAmount).toFixed(2));
    const now = input.createdAtOverride ?? new Date();
    const orderId = createShortId20("ORD");
    const combinedNotes = idempotencyMarker
      ? sanitizedNotes
        ? `${sanitizedNotes} ${idempotencyMarker}`
        : idempotencyMarker
      : sanitizedNotes || null;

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
        ...(normalizedIdempotencyKey ? { idempotencyKey: normalizedIdempotencyKey } : {}),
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
      const deductQty = Number(needed.toFixed(3));
      if (deductQty <= 0) continue;

      const ing = ingredientMap.get(ingId)!;
      const nextStock = Number(
        Math.max(0, Number(ing.physicalStock) - deductQty).toFixed(3),
      );
      await tx.ingredient.update({
        where: { id: ingId },
        data: { physicalStock: nextStock },
      });

      logRows.push({
        id: createShortId20("LOG", logSeq++),
        ingredientId: ingId,
        mutationType: StockMutationType.DEDUCT,
        qtyChange: -deductQty,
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
  }, { maxWait: 10_000, timeout: 15_000 });
}

export async function cancelOrderWithStockRestore(
  input: CancelOrderServiceInput,
): Promise<CancelOrderServiceResult> {
  const orderId = input.orderId.trim();
  const cleanReason = input.reason?.trim() ?? "";
  const cleanPerformer = input.performedBy.trim() || "Staf BeskaBean";

  return prisma.$transaction(async (tx) => {
    // 1. Lock order row exclusively to prevent concurrent double-void
    await tx.$queryRaw`
      SELECT order_id
      FROM orders
      WHERE order_id = ${orderId}
      FOR UPDATE
    `;

    // 2. Load order and check existence + status
    const existingOrder = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!existingOrder) {
      throw new AppError(
        "NOT_FOUND",
        `Pesanan '${orderId}' tidak ditemukan.`,
        404,
      );
    }
    if (existingOrder.status === OrderStatus.CANCELLED) {
      throw new AppError(
        "CONFLICT",
        `Pesanan '${orderId}' sudah dibatalkan sebelumnya.`,
        409,
      );
    }
    if (existingOrder.status !== OrderStatus.COMPLETED) {
      throw new AppError(
        "CONFLICT",
        `Pembatalan otomatis hanya mendukung pesanan berstatus Selesai (COMPLETED); pembatalan pesanan berstatus ${existingOrder.status} belum didukung.`,
        409,
      );
    }

    // 3. Load all DEDUCT logs linked to this order and aggregate exact deducted qty per ingredient
    const deductLogs = await tx.inventoryLog.findMany({
      where: {
        referenceOrderId: orderId,
        mutationType: StockMutationType.DEDUCT,
      },
      orderBy: { ingredientId: "asc" },
    });

    const restoreMap = new Map<
      string,
      { qty: number; unitCostRecorded: number }
    >();
    for (const log of deductLogs) {
      const absQty = Math.abs(Number(log.qtyChange));
      if (!Number.isFinite(absQty) || absQty <= 0) continue;
      const recordedCost = Math.max(0, Number(log.unitCostRecorded));
      const existing = restoreMap.get(log.ingredientId);
      if (existing) {
        existing.qty = Number((existing.qty + absQty).toFixed(3));
      } else {
        restoreMap.set(log.ingredientId, {
          qty: Number(absQty.toFixed(3)),
          unitCostRecorded: recordedCost,
        });
      }
    }

    // 4. Lock affected ingredients in ascending ID order to prevent deadlocks
    const ingredientIds = [...restoreMap.keys()].sort();
    if (ingredientIds.length > 0) {
      await tx.$queryRaw`
        SELECT ingredient_id
        FROM ingredients
        WHERE ingredient_id = ANY(${ingredientIds}::text[])
        ORDER BY ingredient_id ASC
        FOR UPDATE
      `;
    }

    const lockedIngredients =
      ingredientIds.length > 0
        ? await tx.ingredient.findMany({
            where: { id: { in: ingredientIds } },
            orderBy: { id: "asc" },
          })
        : [];
    const ingredientMap = new Map(lockedIngredients.map((i) => [i.id, i]));

    // 5. Update order status to CANCELLED and clear processedAt & completedAt
    //    (required by PostgreSQL CHECK constraint chk_orders_status_ts_consistency)
    const voidMarker = cleanReason
      ? `[VOID:${cleanPerformer}] ${cleanReason}`
      : `[VOID:${cleanPerformer}]`;
    const nextNotes = existingOrder.notes?.trim()
      ? `${existingOrder.notes.trim()} | ${voidMarker}`
      : voidMarker;

    const updatedOrder = await tx.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.CANCELLED,
        processedAt: null,
        completedAt: null,
        notes: nextNotes,
      },
      include: { items: true },
    });

    // 6. Restore exact physicalStock and write RESTOCK audit logs (referenceOrderId: null per CHECK constraint)
    const now = new Date();
    const restoredItems: RestoredStockItem[] = [];
    const logRows: Array<{
      id: string;
      ingredientId: string;
      mutationType: StockMutationType;
      qtyChange: number;
      unitCostRecorded: number;
      referenceOrderId: null;
      performedBy: string;
      notes: string;
      createdAt: Date;
    }> = [];

    let logSeq = 0;
    for (const ingId of ingredientIds) {
      const ing = ingredientMap.get(ingId);
      const restoreEntry = restoreMap.get(ingId);
      if (!ing || !restoreEntry) continue;

      const restoreQty = Number(restoreEntry.qty.toFixed(3));
      if (restoreQty <= 0) continue;

      const nextStock = Number(
        (Number(ing.physicalStock) + restoreQty).toFixed(3),
      );
      await tx.ingredient.update({
        where: { id: ingId },
        data: { physicalStock: nextStock },
      });

      logRows.push({
        id: createShortId20("LOG", logSeq++),
        ingredientId: ingId,
        mutationType: StockMutationType.RESTOCK,
        qtyChange: restoreQty,
        unitCostRecorded: restoreEntry.unitCostRecorded,
        referenceOrderId: null,
        performedBy: cleanPerformer,
        notes: `[VOID:${orderId}] Pengembalian stok pembatalan pesanan ${orderId}${cleanReason ? ` (${cleanReason})` : ""}`,
        createdAt: now,
      });

      restoredItems.push({
        ingredientId: ing.id,
        ingredientName: ing.name,
        restoredQty: restoreQty,
        unit: fromPrismaIngredientUnit(ing.unit),
      });
    }

    if (logRows.length > 0) {
      await tx.inventoryLog.createMany({ data: logRows });
    }

    // 7. Return updated order, full ingredient list, alerts, and restored items summary
    const allIngredients = await tx.ingredient.findMany({
      orderBy: { id: "asc" },
    });
    const serializedIngredients = allIngredients.map(serializeIngredient);

    return {
      order: serializeOrder(updatedOrder),
      ingredients: serializedIngredients,
      lowStockAlerts: buildLowStockAlerts(serializedIngredients),
      restoredItems,
    };
  }, { maxWait: 10_000, timeout: 15_000 });
}

function buildLowStockAlerts(
  serializedIngredients: Ingredient[],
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
