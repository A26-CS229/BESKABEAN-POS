import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { completeOrderInProgress } from "@/lib/services/orderService";

export const POST = withErrorHandler(
  "POST /api/orders/[id]/complete",
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireRole(
      ["kasir", "developer"],
      "Penyelesaian Transaksi",
    );
    const { id } = await context.params;
    const orderId = id?.trim();
    if (!orderId) {
      throw new AppError("VALIDATION_ERROR", "ID pesanan wajib diisi.", 400);
    }

    const result = await completeOrderInProgress({
      orderId,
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

    const message = result.alreadyDeducted
      ? `Pesanan ${result.order.id} ditandai selesai (stok bahan baku telah dipotong saat proses peracikan).`
      : result.deductedItems.length > 0
        ? `Pesanan ${result.order.id} berhasil diselesaikan dan stok ${result.deductedItems.length} bahan baku otomatis dipotong.`
        : `Pesanan ${result.order.id} berhasil diselesaikan.`;

    return ok({
      message,
      order: responseOrder,
      ingredients: responseIngredients,
      lowStockAlerts: result.lowStockAlerts,
      deductedItems: result.deductedItems,
      alreadyDeducted: result.alreadyDeducted,
    });
  },
);
