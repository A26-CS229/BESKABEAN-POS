import { connection } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireAuth, requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { serializeOrder, toPrismaPaymentMethod } from "@/lib/pos-serializers";
import {
  createOrderWithBomDeduction,
  normalizeOrderChannel,
} from "@/lib/services/orderService";
import {
  createOrderSchema,
  listOrdersQuerySchema,
  parseBody,
  parseQuery,
} from "@/lib/validation";

export const GET = withErrorHandler("GET /api/orders", async (req: Request) => {
  await connection();
  const user = await requireAuth();
  const url = new URL(req.url);
  const query = parseQuery(listOrdersQuerySchema, url.searchParams);

  const where: Prisma.OrderWhereInput = {
    ...(query.channel
      ? { orderChannel: normalizeOrderChannel(query.channel) }
      : {}),
    ...(query.paymentMethod
      ? { paymentMethod: toPrismaPaymentMethod(query.paymentMethod) }
      : {}),
    ...(query.from || query.to
      ? {
          createdAt: {
            ...(query.from
              ? { gte: new Date(`${query.from}T00:00:00+07:00`) }
              : {}),
            ...(query.to
              ? { lt: new Date(new Date(`${query.to}T00:00:00+07:00`).getTime() + 86_400_000) }
              : {}),
          },
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      include: { items: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: query.limit,
    }),
  ]);

  const hideHpp = user.role === "kasir";
  const orders = rows.map((row) => {
    const serialized = serializeOrder(row);
    if (!hideHpp) {
      return {
        ...serialized,
        totalHpp: Number(row.totalHpp),
        discountAmount: Number(row.discountAmount),
        notes: row.notes,
      };
    }
    return {
      ...serialized,
      totalHPP: 0,
      items: serialized.items.map((it) => ({ ...it, hppPerUnit: 0 })),
      discountAmount: Number(row.discountAmount),
      notes: row.notes,
    };
  });

  return ok({
    orders,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  });
});

export const POST = withErrorHandler("POST /api/orders", async (req: Request) => {
  const user = await requireRole(["kasir", "developer"], "Kasir POS");
  const body = await parseBody(createOrderSchema, req);
  const idempotencyKey = req.headers.get("idempotency-key")?.trim() || undefined;
  if (idempotencyKey && idempotencyKey.length > 128) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Header Idempotency-Key maksimal 128 karakter.",
      400
    );
  }

  const result = await createOrderWithBomDeduction({
    items: body.items,
    paymentMethod: body.paymentMethod,
    cashierName: body.cashierName ?? user.fullName,
    orderChannelInput: body.orderChannel ?? body.orderType,
    discountAmount: body.discountAmount,
    notes: body.notes,
    idempotencyKey,
  });

  const hideFinancials = user.role === "kasir";
  const responseOrder = hideFinancials
    ? {
        ...result.order,
        totalHPP: 0,
        items: result.order.items.map((it) => ({ ...it, hppPerUnit: 0 })),
      }
    : result.order;
  const responseIngredients = hideFinancials
    ? result.ingredients.map((ing) => ({ ...ing, costPerUnit: 0 }))
    : result.ingredients;

  return ok(
    {
      message: result.idempotentReplay
        ? "Transaksi dengan Idempotency-Key ini sudah pernah diproses sebelumnya."
        : "Transaksi berhasil disimpan ke PostgreSQL dan stok bahan baku otomatis dipotong!",
      order: responseOrder,
      ingredients: responseIngredients,
      lowStockAlerts: result.lowStockAlerts,
      idempotentReplay: result.idempotentReplay,
    },
    result.idempotentReplay ? 200 : 201
  );
});
