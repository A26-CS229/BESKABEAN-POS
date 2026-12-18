import type {
  Ingredient as PrismaIngredient,
  InventoryLog as PrismaInventoryLog,
  Menu as PrismaMenu,
  Order as PrismaOrder,
  OrderItem as PrismaOrderItem,
  Recipe as PrismaRecipe,
} from "@/generated/prisma/client";
import {
  IngredientCategory as PrismaIngredientCategory,
  OrderChannel as PrismaOrderChannel,
  PaymentMethod as PrismaPaymentMethod,
} from "@/generated/prisma/enums";
import { fromPrismaIngredientUnit } from "@/lib/pos-baseline";
import type {
  Ingredient,
  IngredientCategory,
  MenuItem,
  Order,
  OrderChannelLabel,
  OrderStatusValue,
  StockOpnameRecord,
} from "@/types";

function randomToken(len: number): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => (byte % 36).toString(36).toUpperCase()).join("");
}

let shortIdCounter = 0;

function nextShortIdCounter(): number {
  shortIdCounter = (shortIdCounter + 1) % 1296;
  return shortIdCounter;
}

/** Max 10 chars for varchar(10) columns (menu_id, ingredient_id, recipe_id). */
export function createShortId10(prefix: "MN" | "ING" | "RCP", seq = 0): string {
  const mixed = (((seq + nextShortIdCounter()) % 1296) + 1296) % 1296;
  const seqStr = mixed.toString(36).toUpperCase().padStart(2, "0");
  return `${prefix}${Date.now().toString(36).toUpperCase().slice(-3)}${seqStr}${randomToken(2)}`.slice(
    0,
    10
  );
}

/** Max 24 chars for varchar(24) columns (forecast_id, message_id). */
export function createShortId24(prefix: "FRC" | "MSG", seq = 0): string {
  const mixed = (((seq + nextShortIdCounter()) % 1296) + 1296) % 1296;
  const seqStr = mixed.toString(36).toUpperCase().padStart(2, "0");
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${seqStr}${randomToken(11)}`.slice(
    0,
    24
  );
}

/** Max 20 chars for varchar(20) columns (order_id, item_id, log_id). */
export function createShortId20(prefix: "ORD" | "ITM" | "LOG" | "OPN", seq = 0): string {
  const mixed = (((seq + nextShortIdCounter()) % 1296) + 1296) % 1296;
  const seqStr = mixed.toString(36).toUpperCase().padStart(2, "0");
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${seqStr}${randomToken(7)}`.slice(
    0,
    20
  );
}

export function formatWibDateTime(date: Date, withSeconds = true): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(wib.getUTCDate()).padStart(2, "0");
  const hh = String(wib.getUTCHours()).padStart(2, "0");
  const min = String(wib.getUTCMinutes()).padStart(2, "0");
  if (!withSeconds) {
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }
  const ss = String(wib.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

export function formatWibDate(date: Date | null): string {
  if (!date) return "-";
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const yyyy = wib.getUTCFullYear();
  const mm = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(wib.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function toPrismaIngredientCategory(
  category: IngredientCategory
): PrismaIngredientCategory {
  switch (category) {
    case "coffee":
      return PrismaIngredientCategory.COFFEE;
    case "dairy":
      return PrismaIngredientCategory.DAIRY;
    case "sweetener":
      return PrismaIngredientCategory.SWEETENER;
    case "flavor":
      return PrismaIngredientCategory.FLAVOR;
    case "packaging":
      return PrismaIngredientCategory.PACKAGING;
    default:
      return PrismaIngredientCategory.OTHER;
  }
}

export function fromPrismaIngredientCategory(
  category: PrismaIngredientCategory
): IngredientCategory {
  switch (category) {
    case PrismaIngredientCategory.COFFEE:
      return "coffee";
    case PrismaIngredientCategory.DAIRY:
      return "dairy";
    case PrismaIngredientCategory.SWEETENER:
      return "sweetener";
    case PrismaIngredientCategory.FLAVOR:
      return "flavor";
    case PrismaIngredientCategory.PACKAGING:
      return "packaging";
    default:
      return "other";
  }
}

export function toPrismaPaymentMethod(
  method: "cash" | "qris" | "transfer"
): PrismaPaymentMethod {
  switch (method) {
    case "qris":
      return PrismaPaymentMethod.QRIS;
    case "transfer":
      return PrismaPaymentMethod.TRANSFER;
    default:
      return PrismaPaymentMethod.CASH;
  }
}

export function fromPrismaPaymentMethod(
  method: PrismaPaymentMethod
): "cash" | "qris" | "transfer" {
  switch (method) {
    case PrismaPaymentMethod.QRIS:
      return "qris";
    case PrismaPaymentMethod.TRANSFER:
      return "transfer";
    default:
      return "cash";
  }
}

export function fromPrismaOrderChannel(
  channel: PrismaOrderChannel | null | undefined
): OrderChannelLabel {
  switch (channel) {
    case PrismaOrderChannel.TAKEAWAY:
      return "Takeaway";
    case PrismaOrderChannel.ONLINE_DELIVERY:
      return "Online Delivery";
    default:
      return "Dine-in";
  }
}

export type IngredientStockStatus = "AMAN" | "MENIPIS" | "HABIS";

export function computeIngredientStatus(
  availableStock: number,
  reorderPoint: number
): IngredientStockStatus {
  if (availableStock <= 0) return "HABIS";
  if (availableStock <= reorderPoint) return "MENIPIS";
  return "AMAN";
}

export function serializeIngredient(row: PrismaIngredient): Ingredient {
  const physicalStock = Number(row.physicalStock);
  const reservedStock = Number(row.reservedStock);
  const availableStock = Number(Math.max(0, physicalStock - reservedStock).toFixed(3));
  const minStock = Number(row.reorderPoint);

  return {
    id: row.id,
    name: row.name,
    category: fromPrismaIngredientCategory(row.category),
    stock: physicalStock,
    reservedStock,
    availableStock,
    status: computeIngredientStatus(availableStock, minStock),
    unit: fromPrismaIngredientUnit(row.unit),
    minStock,
    costPerUnit: Number(row.unitCost),
    supplierLeadTimeDays: row.supplierLeadTimeDays,
    lastRestockDate: formatWibDate(row.lastRestockDate),
  };
}

export function serializeMenu(
  row: PrismaMenu & { recipes: PrismaRecipe[] }
): MenuItem {
  const validCategories = [
    "Signature Coffee",
    "Classic Coffee",
    "Non-Coffee",
    "Snack",
  ] as const;
  const category = validCategories.includes(
    row.category as (typeof validCategories)[number]
  )
    ? (row.category as MenuItem["category"])
    : "Signature Coffee";

  return {
    id: row.id,
    name: row.name,
    category,
    price: Number(row.unitPrice),
    description: row.description ?? undefined,
    imageUrl: row.imageUrl ?? undefined,
    available: row.isActive,
    recipe: row.recipes.map((r) => ({
      ingredientId: r.ingredientId,
      amount: Number(r.qtyRequired),
    })),
  };
}

export function serializeOrder(
  row: PrismaOrder & { items: PrismaOrderItem[] }
): Order {
  return {
    id: row.id,
    timestamp: formatWibDateTime(row.createdAt, true),
    status: row.status as OrderStatusValue,
    orderChannel: fromPrismaOrderChannel(row.orderChannel),
    discountAmount: Number(row.discountAmount ?? 0),
    items: row.items.map((it) => ({
      menuItemId: it.menuId,
      menuItemName: it.menuName,
      quantity: it.qty,
      unitPrice: Number(it.unitPrice),
      subtotal: Number(it.subtotal),
      hppPerUnit: Number(it.hppPerUnit),
    })),
    totalAmount: Number(row.totalAmount),
    totalHPP: Number(row.totalHpp),
    paymentMethod: fromPrismaPaymentMethod(row.paymentMethod),
    cashierName: row.cashierName ?? "Staf Kasir Beska",
    notes: row.notes ?? undefined,
  };
}

export function serializeOpnameRecord(
  row: PrismaInventoryLog & { ingredient: PrismaIngredient }
): StockOpnameRecord {
  const diff = Number(row.qtyChange);
  const physical =
    row.physicalStock !== null
      ? Number(row.physicalStock)
      : Number(row.ingredient.physicalStock);
  const system =
    row.systemStock !== null
      ? Number(row.systemStock)
      : Number((physical - diff).toFixed(3));

  return {
    id: row.id,
    date: formatWibDateTime(row.createdAt, false),
    ingredientId: row.ingredientId,
    ingredientName: row.ingredient.name,
    unit: fromPrismaIngredientUnit(row.ingredient.unit),
    systemStock: system,
    physicalStock: physical,
    difference: diff,
    notes: row.notes ?? "",
    performedBy: row.performedBy ?? "Barista / PIC Cabang",
  };
}
