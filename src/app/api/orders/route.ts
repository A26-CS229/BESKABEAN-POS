import { NextResponse } from "next/server";
import { OrderChannel, OrderStatus, StockMutationType } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import {
  createShortId20,
  serializeIngredient,
  serializeOrder,
  toPrismaPaymentMethod,
} from "@/lib/pos-serializers";

interface CheckoutItemInput {
  menuItemId: string;
  quantity: number;
}

interface CreateOrderBody {
  items: CheckoutItemInput[];
  paymentMethod?: "cash" | "qris" | "transfer";
  cashierName?: string;
  orderType?: "Dine In" | "Take Away";
  notes?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as CreateOrderBody;

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { error: "Keranjang belanja masih kosong." },
        { status: 400 }
      );
    }

    const hasInvalidItem = body.items.some(
      (item) =>
        !item ||
        typeof item.menuItemId !== "string" ||
        item.menuItemId.trim() === "" ||
        !Number.isSafeInteger(item.quantity) ||
        item.quantity <= 0
    );
    if (hasInvalidItem) {
      return NextResponse.json(
        { error: "Item pesanan tidak valid." },
        { status: 400 }
      );
    }
    const sanitizedItems = body.items;

    const paymentMethod = toPrismaPaymentMethod(body.paymentMethod ?? "cash");
    const orderChannel =
      body.orderType === "Take Away" ? OrderChannel.TAKEAWAY : OrderChannel.DINE_IN;
    const cashierName = body.cashierName?.trim() || "Staf Kasir Beska";

    const result = await prisma.$transaction(async (tx) => {
      const menuIds = [...new Set(sanitizedItems.map((i) => i.menuItemId))];
      const menus = await tx.menu.findMany({
        where: { id: { in: menuIds }, isActive: true },
        include: { recipes: true },
      });
      const menuMap = new Map(menus.map((m) => [m.id, m]));

      const requiredUsage = new Map<string, number>();
      for (const item of sanitizedItems) {
        const menu = menuMap.get(item.menuItemId);
        if (!menu) {
          const exists = await tx.menu.findUnique({
            where: { id: item.menuItemId },
            select: { id: true },
          });
          throw new Error(
            exists
              ? `MENU_UNAVAILABLE:${item.menuItemId}`
              : `MENU_NOT_FOUND:${item.menuItemId}`
          );
        }
        for (const r of menu.recipes) {
          const needed = Number(r.qtyRequired) * item.quantity;
          requiredUsage.set(r.ingredientId, (requiredUsage.get(r.ingredientId) ?? 0) + needed);
        }
      }

      const ingredientIds = [...requiredUsage.keys()];
      const ingredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds } },
        orderBy: { id: "asc" },
      });
      const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

      // Lock stock rows in a stable order so simultaneous checkouts cannot oversell.
      for (const ingredient of ingredients) {
        await tx.$queryRaw`SELECT ingredient_id FROM ingredients WHERE ingredient_id = ${ingredient.id} FOR UPDATE`;
      }
      const lockedIngredients = await tx.ingredient.findMany({
        where: { id: { in: ingredientIds } },
      });
      for (const ingredient of lockedIngredients) {
        ingredientMap.set(ingredient.id, ingredient);
      }

      for (const [ingId, needed] of requiredUsage.entries()) {
        const ing = ingredientMap.get(ingId);
        if (!ing) {
          throw new Error(`ING_NOT_FOUND:${ingId}`);
        }
        const currentStock = Number(ing.physicalStock);
        if (currentStock < needed) {
          throw new Error(
            `INSUFFICIENT_STOCK:Stok tidak cukup! "${ing.name}" tersisa ${currentStock} ${ing.unit}, dibutuhkan ${needed} ${ing.unit}.`
          );
        }
      }

      let totalAmount = 0;
      let totalHpp = 0;

      const orderItemsCreate = sanitizedItems.map((item, idx) => {
        const menu = menuMap.get(item.menuItemId)!;
        const unitPrice = Number(menu.unitPrice);
        const subtotal = unitPrice * item.quantity;
        const hppPerUnit = menu.recipes.reduce((sum, r) => {
          const ing = ingredientMap.get(r.ingredientId);
          return sum + (ing ? Number(r.qtyRequired) * Number(ing.unitCost) : 0);
        }, 0);

        totalAmount += subtotal;
        totalHpp += hppPerUnit * item.quantity;

        return {
          id: createShortId20("ITM", idx),
          menuId: menu.id,
          menuName: menu.name,
          qty: item.quantity,
          unitPrice,
          subtotal,
          hppPerUnit: Number(hppPerUnit.toFixed(2)),
        };
      });

      const now = new Date();
      const orderId = createShortId20("ORD");

      const createdOrder = await tx.order.create({
        data: {
          id: orderId,
          status: OrderStatus.COMPLETED,
          orderChannel,
          paymentMethod,
          cashierName,
          discountAmount: 0,
          totalAmount,
          totalHpp: Number(totalHpp.toFixed(2)),
          notes: body.notes ?? null,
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

      let logSeq = 0;
      for (const [ingId, needed] of requiredUsage.entries()) {
        const ing = ingredientMap.get(ingId)!;
        const nextStock = Number((Number(ing.physicalStock) - needed).toFixed(3));
        await tx.ingredient.update({
          where: { id: ingId },
          data: { physicalStock: nextStock },
        });
        await tx.inventoryLog.create({
          data: {
            id: createShortId20("LOG", logSeq++),
            ingredientId: ingId,
            mutationType: StockMutationType.DEDUCT,
            qtyChange: -Number(needed.toFixed(3)),
            unitCostRecorded: ing.unitCost,
            referenceOrderId: createdOrder.id,
            performedBy: cashierName,
            notes: `Auto-BOM deduction from POS order ${createdOrder.id}`,
            createdAt: now,
          },
        });
      }

      const allIngredients = await tx.ingredient.findMany({ orderBy: { id: "asc" } });

      return {
        order: serializeOrder(createdOrder),
        ingredients: allIngredients.map(serializeIngredient),
      };
    });

    return NextResponse.json(
      {
        success: true,
        message: "Transaksi berhasil disimpan ke PostgreSQL dan stok bahan baku otomatis dipotong!",
        ...result,
      },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal memproses transaksi.";
    if (message.startsWith("INSUFFICIENT_STOCK:")) {
      return NextResponse.json(
        { success: false, error: message.replace("INSUFFICIENT_STOCK:", "") },
        { status: 400 }
      );
    }
    if (message.startsWith("MENU_UNAVAILABLE:")) {
      return NextResponse.json(
        { success: false, error: "Menu ini sedang tidak tersedia." },
        { status: 409 }
      );
    }
    if (message.startsWith("MENU_NOT_FOUND:") || message.startsWith("ING_NOT_FOUND:")) {
      return NextResponse.json(
        { success: false, error: message },
        { status: 404 }
      );
    }
    console.error("POST /api/orders error:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi kesalahan saat menyimpan transaksi." },
      { status: 500 }
    );
  }
}
