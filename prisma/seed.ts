import fs from "node:fs";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  OrderChannel,
  OrderStatus,
  PaymentMethod,
  PrismaClient,
  StockMutationType,
} from "../src/generated/prisma/client";
import {
  BASELINE_INGREDIENTS,
  BASELINE_MENUS,
  BASELINE_RECIPES,
  toPrismaIngredientUnit,
} from "../src/lib/pos-baseline";

const DEFAULT_DATASET_DIR =
  "C:\\Users\\Asus\\Downloads\\drive-download-20261202T040630Z-1-001";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function readCsvRecords(filePath: string): Record<string, string>[] {
  const raw = fs.readFileSync(filePath, "utf-8");
  const lines = raw.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]);
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const record: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      record[headers[j]] = cols[j] ?? "";
    }
    rows.push(record);
  }
  return rows;
}

function parseWibTimestamp(value: string | undefined): Date | null {
  if (!value || !value.trim()) return null;
  const iso = value.trim().replace(" ", "T") + "+07:00";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function mapOrderStatus(status: string): OrderStatus {
  switch (status.trim().toUpperCase()) {
    case "PENDING":
      return OrderStatus.PENDING;
    case "PAID_RESERVED":
      return OrderStatus.PAID_RESERVED;
    case "PROCESSING":
      return OrderStatus.PROCESSING;
    case "CANCELLED":
      return OrderStatus.CANCELLED;
    default:
      return OrderStatus.COMPLETED;
  }
}

function mapOrderChannel(channel: string): OrderChannel {
  switch (channel.trim()) {
    case "Takeaway":
      return OrderChannel.TAKEAWAY;
    case "Online Delivery":
      return OrderChannel.ONLINE_DELIVERY;
    default:
      return OrderChannel.DINE_IN;
  }
}

function mapMutationType(mutationType: string): StockMutationType {
  switch (mutationType.trim().toUpperCase()) {
    case "WASTE":
      return StockMutationType.WASTE;
    case "RESERVE":
      return StockMutationType.RESERVE;
    case "DEDUCT":
      return StockMutationType.DEDUCT;
    case "RELEASE_RESERVE":
      return StockMutationType.RELEASE_RESERVE;
    case "RESTOCK":
      return StockMutationType.RESTOCK;
    default:
      return StockMutationType.OPNAME_DIFF;
  }
}

async function insertInBatches<T>(
  label: string,
  items: T[],
  batchSize: number,
  insertFn: (batch: T[]) => Promise<unknown>,
  maxRetries = 3
) {
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await insertFn(batch);
        break;
      } catch (err) {
        const code = (err as { code?: string })?.code;
        const isRetryable = code === "P2034" || code === "P1017";
        if (!isRetryable || attempt === maxRetries) {
          throw err;
        }
        const delayMs = attempt * 1000;
        console.warn(
          `  ${label}: retry batch at offset ${i} (attempt ${attempt}/${maxRetries}, code=${code}) after ${delayMs}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    const done = Math.min(i + batch.length, items.length);
    if (done === items.length || done % (batchSize * 10) === 0) {
      console.log(`  ${label}: ${done}/${items.length}`);
    }
  }
}

async function main() {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DIRECT_URL or DATABASE_URL must be set.");
  }

  const adapter = new PrismaPg({ connectionString, max: 3 });
  const prisma = new PrismaClient({ adapter });

  const datasetDir = process.env.BESKABEAN_DATASET_DIR ?? DEFAULT_DATASET_DIR;
  const hasDatasetDir = fs.existsSync(
    path.join(datasetDir, "ingredients_clean.csv")
  );

  try {
    console.log(
      hasDatasetDir
        ? `Seeding BESKABEAN-POS from CSV dataset at: ${datasetDir}`
        : "CSV dataset directory not found; seeding baseline ingredients, menus, and recipes only."
    );

    const baselineIngredientMap = new Map(
      BASELINE_INGREDIENTS.map((i) => [i.id, i])
    );
    const baselineMenuMap = new Map(BASELINE_MENUS.map((m) => [m.id, m]));

    // 1. Seed Ingredients
    const ingredientRows = hasDatasetDir
      ? readCsvRecords(path.join(datasetDir, "ingredients_clean.csv"))
      : [];

    for (const base of BASELINE_INGREDIENTS) {
      const csvRow = ingredientRows.find((r) => r.ingredient_id === base.id);
      await prisma.ingredient.upsert({
        where: { id: base.id },
        update: {
          name: csvRow?.ingredient_name || base.name,
          category: base.category,
          unit: csvRow ? toPrismaIngredientUnit(csvRow.unit) : base.unit,
          unitCost: csvRow ? Number(csvRow.unit_cost) : base.unitCost,
          physicalStock: csvRow
            ? Number(csvRow.physical_stock)
            : base.physicalStock,
          reservedStock: csvRow
            ? Number(csvRow.reserved_stock)
            : base.reservedStock,
          reorderPoint: csvRow ? Number(csvRow.reorder_point) : base.reorderPoint,
          shelfLifeDays: csvRow
            ? Number.parseInt(csvRow.shelf_life_days, 10)
            : base.shelfLifeDays,
          supplierLeadTimeDays: csvRow
            ? Number.parseInt(csvRow.supplier_lead_time_days, 10)
            : base.supplierLeadTimeDays,
          lastRestockDate: new Date(`${base.lastRestockDate}T08:00:00+07:00`),
        },
        create: {
          id: base.id,
          name: csvRow?.ingredient_name || base.name,
          category: base.category,
          unit: csvRow ? toPrismaIngredientUnit(csvRow.unit) : base.unit,
          unitCost: csvRow ? Number(csvRow.unit_cost) : base.unitCost,
          physicalStock: csvRow
            ? Number(csvRow.physical_stock)
            : base.physicalStock,
          reservedStock: csvRow
            ? Number(csvRow.reserved_stock)
            : base.reservedStock,
          reorderPoint: csvRow ? Number(csvRow.reorder_point) : base.reorderPoint,
          shelfLifeDays: csvRow
            ? Number.parseInt(csvRow.shelf_life_days, 10)
            : base.shelfLifeDays,
          supplierLeadTimeDays: csvRow
            ? Number.parseInt(csvRow.supplier_lead_time_days, 10)
            : base.supplierLeadTimeDays,
          lastRestockDate: new Date(`${base.lastRestockDate}T08:00:00+07:00`),
        },
      });
    }
    console.log(`Seeded ${BASELINE_INGREDIENTS.length} ingredients.`);

    // 2. Seed Menus
    for (const menu of BASELINE_MENUS) {
      await prisma.menu.upsert({
        where: { id: menu.id },
        update: {
          name: menu.name,
          category: menu.category,
          unitPrice: menu.unitPrice,
          description: menu.description,
          imageUrl: menu.imageUrl,
          isActive: menu.isActive,
        },
        create: {
          id: menu.id,
          name: menu.name,
          category: menu.category,
          unitPrice: menu.unitPrice,
          description: menu.description,
          imageUrl: menu.imageUrl,
          isActive: menu.isActive,
        },
      });
    }
    console.log(`Seeded ${BASELINE_MENUS.length} menus.`);

    // 3. Seed Recipes
    const recipeRows = hasDatasetDir
      ? readCsvRecords(path.join(datasetDir, "recipes_clean.csv"))
      : [];
    const recipesToSeed =
      recipeRows.length > 0
        ? recipeRows.map((r) => ({
            id: r.recipe_id,
            menuId: r.menu_id,
            ingredientId: r.ingredient_id,
            qtyRequired: Number(r.qty_required),
            unit: toPrismaIngredientUnit(r.unit),
          }))
        : BASELINE_RECIPES;

    for (const rcp of recipesToSeed) {
      await prisma.recipe.upsert({
        where: {
          menuId_ingredientId: {
            menuId: rcp.menuId,
            ingredientId: rcp.ingredientId,
          },
        },
        update: {
          qtyRequired: rcp.qtyRequired,
          unit: rcp.unit,
        },
        create: {
          id: rcp.id,
          menuId: rcp.menuId,
          ingredientId: rcp.ingredientId,
          qtyRequired: rcp.qtyRequired,
          unit: rcp.unit,
        },
      });
    }
    console.log(`Seeded ${recipesToSeed.length} recipes.`);

    if (!hasDatasetDir) {
      return;
    }

    const menuHppMap = new Map<string, number>();
    for (const rcp of recipesToSeed) {
      const ing = baselineIngredientMap.get(rcp.ingredientId);
      if (!ing) continue;
      menuHppMap.set(
        rcp.menuId,
        (menuHppMap.get(rcp.menuId) ?? 0) + rcp.qtyRequired * ing.unitCost
      );
    }

    const analyticalMap = new Map<
      string,
      { netRevenue: number; hppTeoritis: number }
    >();
    const analyticalFile = path.join(datasetDir, "orders_analytical.csv");
    if (fs.existsSync(analyticalFile)) {
      for (const row of readCsvRecords(analyticalFile)) {
        analyticalMap.set(row.order_id, {
          netRevenue: Number(row.net_revenue),
          hppTeoritis: Number(row.hpp_teoritis),
        });
      }
    }

    const orderItemsRaw = readCsvRecords(
      path.join(datasetDir, "order_items_clean.csv")
    );
    const orderTotalsMap = new Map<string, { gross: number; hpp: number }>();
    const orderItemsData = orderItemsRaw.map((row) => {
      const qty = Number.parseInt(row.qty, 10) || 1;
      const unitPrice = Number(row.unit_price) || 0;
      const subtotal = Number(row.subtotal) || qty * unitPrice;
      const hppPerUnit = Number((menuHppMap.get(row.menu_id) ?? 0).toFixed(2));

      const agg = orderTotalsMap.get(row.order_id) ?? { gross: 0, hpp: 0 };
      agg.gross += subtotal;
      agg.hpp += hppPerUnit * qty;
      orderTotalsMap.set(row.order_id, agg);

      return {
        id: row.item_id,
        orderId: row.order_id,
        menuId: row.menu_id,
        menuName:
          row.menu_name || baselineMenuMap.get(row.menu_id)?.name || row.menu_id,
        qty,
        unitPrice,
        subtotal,
        hppPerUnit,
      };
    });

    const ordersRaw = readCsvRecords(path.join(datasetDir, "orders_clean.csv"));
    const orderIdSet = new Set<string>();
    const ordersData = ordersRaw.map((row, idx) => {
      orderIdSet.add(row.order_id);
      const discountAmount = Number(row.discount_amount) || 0;
      const analytical = analyticalMap.get(row.order_id);
      const fallbackAgg = orderTotalsMap.get(row.order_id);

      const totalAmount = analytical
        ? analytical.netRevenue
        : Math.max(0, (fallbackAgg?.gross ?? 0) - discountAmount);
      const totalHpp = analytical
        ? analytical.hppTeoritis
        : Number((fallbackAgg?.hpp ?? 0).toFixed(2));

      const channel = mapOrderChannel(row.order_channel);
      const paymentMethod =
        channel === OrderChannel.ONLINE_DELIVERY
          ? PaymentMethod.QRIS
          : idx % 3 === 0
            ? PaymentMethod.CASH
            : idx % 3 === 1
              ? PaymentMethod.QRIS
              : PaymentMethod.TRANSFER;

      return {
        id: row.order_id,
        status: mapOrderStatus(row.status),
        orderChannel: channel,
        paymentMethod,
        cashierName:
          channel === OrderChannel.ONLINE_DELIVERY ? "Online System" : "Barista Anas",
        discountAmount,
        totalAmount,
        totalHpp,
        notes: null as string | null,
        createdAt: parseWibTimestamp(row.created_at) ?? new Date(),
        paidAt: parseWibTimestamp(row.paid_at),
        processedAt: parseWibTimestamp(row.processed_at),
        completedAt: parseWibTimestamp(row.completed_at),
      };
    });

    // Keep batchSize * columns well below PostgreSQL/Prisma 32,767 bind-parameter split limit
    // so Prisma does not split createMany into concurrent queries inside one PgTransaction.
    await insertInBatches("orders", ordersData, 1500, (batch) =>
      prisma.order.createMany({ data: batch, skipDuplicates: true })
    );
    await insertInBatches("order_items", orderItemsData, 2500, (batch) =>
      prisma.orderItem.createMany({ data: batch, skipDuplicates: true })
    );

    const logsRaw = readCsvRecords(
      path.join(datasetDir, "inventory_logs_clean.csv")
    );

    const netPhysicalSum = new Map<string, number>();
    const latestRestockByIng = new Map<string, Date>();

    for (const row of logsRaw) {
      const mType = mapMutationType(row.mutation_type);
      const qtyChange = Number(row.qty_change) || 0;
      if (
        mType === StockMutationType.RESTOCK ||
        mType === StockMutationType.DEDUCT ||
        mType === StockMutationType.WASTE ||
        mType === StockMutationType.OPNAME_DIFF
      ) {
        netPhysicalSum.set(
          row.ingredient_id,
          (netPhysicalSum.get(row.ingredient_id) ?? 0) + qtyChange
        );
      }
      if (mType === StockMutationType.RESTOCK) {
        const ts = parseWibTimestamp(row.timestamp);
        if (ts) {
          const prev = latestRestockByIng.get(row.ingredient_id);
          if (!prev || ts > prev) {
            latestRestockByIng.set(row.ingredient_id, ts);
          }
        }
      }
    }

    for (const [ingId, lastDate] of latestRestockByIng.entries()) {
      await prisma.ingredient.update({
        where: { id: ingId },
        data: { lastRestockDate: lastDate },
      });
    }

    const runningStock = new Map<string, number>();
    for (const row of ingredientRows) {
      const finalStock = Number(row.physical_stock) || 0;
      const net = netPhysicalSum.get(row.ingredient_id) ?? 0;
      runningStock.set(row.ingredient_id, finalStock - net);
    }

    const logsData = logsRaw.map((row) => {
      const mType = mapMutationType(row.mutation_type);
      const qtyChange = Number(row.qty_change) || 0;
      let systemStock: number | null = null;
      let physicalStock: number | null = null;

      if (
        mType === StockMutationType.RESTOCK ||
        mType === StockMutationType.DEDUCT ||
        mType === StockMutationType.WASTE ||
        mType === StockMutationType.OPNAME_DIFF
      ) {
        const current = runningStock.get(row.ingredient_id) ?? 0;
        const next = Number((current + qtyChange).toFixed(3));
        if (mType === StockMutationType.OPNAME_DIFF) {
          systemStock = Number(current.toFixed(3));
          physicalStock = next;
        }
        runningStock.set(row.ingredient_id, next);
      }

      const refOrderId =
        row.reference_order_id && orderIdSet.has(row.reference_order_id)
          ? row.reference_order_id
          : null;

      return {
        id: row.log_id,
        ingredientId: row.ingredient_id,
        mutationType: mType,
        qtyChange,
        unitCostRecorded: Number(row.unit_cost_recorded) || 0,
        systemStock,
        physicalStock,
        referenceOrderId: refOrderId,
        performedBy:
          mType === StockMutationType.OPNAME_DIFF
            ? "Barista Anas (PIC)"
            : mType === StockMutationType.RESTOCK
              ? "Roastery Palembang"
              : null,
        notes: row.notes?.trim() ? row.notes : null,
        createdAt: parseWibTimestamp(row.timestamp) ?? new Date(),
      };
    });

    await insertInBatches("inventory_logs", logsData, 1500, (batch) =>
      prisma.inventoryLog.createMany({ data: batch, skipDuplicates: true })
    );

    console.log("Seed completed successfully.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
