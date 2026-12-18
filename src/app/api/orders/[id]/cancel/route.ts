import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { cancelOrderWithStockRestore } from "@/lib/services/orderService";
import { cancelOrderSchema, formatZodIssues } from "@/lib/validation";

export const POST = withErrorHandler(
  "POST /api/orders/[id]/cancel",
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireRole(
      ["kasir", "developer"],
      "Pembatalan Transaksi",
    );
    const { id } = await context.params;
    const orderId = id?.trim();
    if (!orderId) {
      throw new AppError("VALIDATION_ERROR", "ID pesanan wajib diisi.", 400);
    }

    let rawBody: unknown = {};
    const bodyText = (await req.text()).trim();
    if (bodyText.length > 0) {
      try {
        rawBody = JSON.parse(bodyText);
      } catch {
        throw new AppError(
          "VALIDATION_ERROR",
          "Format JSON pada body permintaan tidak valid.",
          400,
        );
      }
    }

    const parsed = cancelOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      const details = formatZodIssues(parsed.error.issues);
      throw new AppError(
        "VALIDATION_ERROR",
        details[0]?.message ?? "Data pembatalan transaksi tidak valid.",
        400,
        details,
      );
    }

    const result = await cancelOrderWithStockRestore({
      orderId,
      reason: parsed.data.reason,
      performedBy: user.fullName,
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

    const message =
      result.stockAction === "restored_physical" && result.restoredItems.length > 0
        ? `Transaksi ${result.order.id} dibatalkan dan stok ${result.restoredItems.length} bahan baku berhasil dikembalikan.`
        : result.stockAction === "released_reserve" && result.restoredItems.length > 0
          ? `Transaksi ${result.order.id} dibatalkan dan reservasi stok ${result.restoredItems.length} bahan baku berhasil dilepas.`
          : `Transaksi ${result.order.id} berhasil dibatalkan.`;

    return ok({
      message,
      order: responseOrder,
      ingredients: responseIngredients,
      lowStockAlerts: result.lowStockAlerts,
      restoredItems: result.restoredItems,
      stockAction: result.stockAction,
    });
  },
);
