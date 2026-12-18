import { createHash } from "node:crypto";
import { AppError } from "@/lib/api/errors";
import { fail, ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { createOrderWithBomDeduction } from "@/lib/services/orderService";
import { isoDateSchema } from "@/lib/validation";

interface ParsedCsvRow {
  rowNumber: number;
  date: string;
  menuId: string;
  qtyRaw: string;
  channel: string;
  paymentMethod: string;
}

function normalizePaymentMethod(raw: string): "cash" | "qris" | "transfer" | null {
  const v = raw.trim().toLowerCase();
  if (v === "cash" || v === "tunai") return "cash";
  if (v === "qris") return "qris";
  if (v === "transfer" || v === "bank_transfer" || v === "debit") return "transfer";
  return null;
}

function parseCsvLines(csvText: string): ParsedCsvRow[] {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    throw new AppError("VALIDATION_ERROR", "File CSV kosong.", 400);
  }

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new AppError(
      "VALIDATION_ERROR",
      "CSV harus memiliki baris header dan minimal 1 baris data penjualan.",
      400
    );
  }

  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const headers = lines[0]
    .split(delimiter)
    .map((h) => h.trim().toLowerCase());

  const expected = ["date", "menu_id", "qty", "channel", "payment_method"];
  const missing = expected.filter((col) => !headers.includes(col));
  if (missing.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Header CSV tidak lengkap. Kolom wajib yang kurang: ${missing.join(", ")}. Format: date,menu_id,qty,channel,payment_method`,
      400
    );
  }

  const idxDate = headers.indexOf("date");
  const idxMenu = headers.indexOf("menu_id");
  const idxQty = headers.indexOf("qty");
  const idxChannel = headers.indexOf("channel");
  const idxPayment = headers.indexOf("payment_method");

  const rows: ParsedCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map((c) => c.trim());
    rows.push({
      rowNumber: i + 1,
      date: cols[idxDate] ?? "",
      menuId: cols[idxMenu] ?? "",
      qtyRaw: cols[idxQty] ?? "",
      channel: cols[idxChannel] ?? "Dine-in",
      paymentMethod: cols[idxPayment] ?? "cash",
    });
  }

  if (rows.length > 500) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Maksimal 500 baris penjualan per satu kali impor CSV.",
      400
    );
  }

  return rows;
}

const MAX_CSV_BYTES = 1_048_576;

function parseImportChannel(
  raw: string
): "Dine-in" | "Takeaway" | "Online Delivery" | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return "Dine-in";
  if (normalized === "dine in" || normalized === "dine-in" || normalized === "dine_in") {
    return "Dine-in";
  }
  if (normalized === "take away" || normalized === "takeaway" || normalized === "take_away") {
    return "Takeaway";
  }
  if (normalized === "online delivery" || normalized === "online_delivery") {
    return "Online Delivery";
  }
  return null;
}

async function extractCsvContent(req: Request): Promise<string> {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Field multipart 'file' berisi file CSV wajib dikirim.",
        400
      );
    }
    if (file.size > MAX_CSV_BYTES) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Ukuran file CSV maksimal 1 MB.",
        400
      );
    }
    return file.text();
  }

  if (contentType.includes("application/json")) {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new AppError("VALIDATION_ERROR", "Body JSON tidak valid.", 400);
    }
    const csv = (body as { csv?: unknown })?.csv;
    if (typeof csv !== "string" || !csv.trim()) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Field 'csv' berisi teks CSV wajib diisi.",
        400
      );
    }
    if (Buffer.byteLength(csv, "utf8") > MAX_CSV_BYTES) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Ukuran file CSV maksimal 1 MB.",
        400
      );
    }
    return csv;
  }

  const rawText = await req.text();
  if (Buffer.byteLength(rawText, "utf8") > MAX_CSV_BYTES) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Ukuran file CSV maksimal 1 MB.",
      400
    );
  }
  return rawText;
}

export const POST = withErrorHandler(
  "POST /api/orders/import",
  async (req: Request) => {
    const user = await requireRole(
      ["owner", "developer"],
      "Impor Penjualan CSV"
    );

    const csvText = await extractCsvContent(req);
    const rows = parseCsvLines(csvText);

    const callerIdempotencyKey = req.headers.get("idempotency-key")?.trim();
    const normalizedCsv = csvText
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .trim();
    const batchKey = callerIdempotencyKey
      ? callerIdempotencyKey.length <= 80
        ? callerIdempotencyKey
        : `hdr-${createHash("sha256").update(callerIdempotencyKey, "utf8").digest("hex").slice(0, 32)}`
      : `csv-${createHash("sha256").update(normalizedCsv, "utf8").digest("hex").slice(0, 32)}`;

    const results: Array<{
      rowNumber: number;
      status: "success" | "failed";
      orderId?: string;
      menuId?: string;
      qty?: number;
      idempotentReplay?: boolean;
      error?: string;
    }> = [];

    let succeeded = 0;
    let replayed = 0;
    let failed = 0;

    for (const row of rows) {
      const isStrictInt = /^\d+$/.test(row.qtyRaw);
      const qty = isStrictInt ? Number.parseInt(row.qtyRaw, 10) : Number.NaN;
      const payment = normalizePaymentMethod(row.paymentMethod);
      const parsedChannel = parseImportChannel(row.channel);

      if (!isoDateSchema.safeParse(row.date).success) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          menuId: row.menuId,
          error: `Format atau nilai tanggal '${row.date}' tidak valid pada kalender (gunakan YYYY-MM-DD).`,
        });
        continue;
      }
      if (!row.menuId) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          error: "Kolom menu_id wajib diisi.",
        });
        continue;
      }
      if (!isStrictInt || !Number.isInteger(qty) || qty < 1 || qty > 999) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          menuId: row.menuId,
          error: `Kolom qty '${row.qtyRaw}' harus bilangan bulat 1-999.`,
        });
        continue;
      }
      if (!payment) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          menuId: row.menuId,
          error: `Metode pembayaran '${row.paymentMethod}' tidak valid (cash/qris/transfer).`,
        });
        continue;
      }
      if (!parsedChannel) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          menuId: row.menuId,
          error: `Channel '${row.channel}' tidak dikenali. Gunakan Dine-in, Takeaway, atau Online Delivery.`,
        });
        continue;
      }

      try {
        const orderRes = await createOrderWithBomDeduction({
          items: [{ menuItemId: row.menuId, quantity: qty }],
          paymentMethod: payment,
          cashierName: `${user.fullName} (CSV Import)`,
          orderChannelInput: parsedChannel,
          discountAmount: 0,
          notes: `Imported CSV row #${row.rowNumber}`,
          idempotencyKey: `${batchKey}-r${row.rowNumber}`,
          createdAtOverride: new Date(`${row.date}T12:00:00+07:00`),
        });
        const isReplay = Boolean(orderRes.idempotentReplay);
        if (isReplay) {
          replayed++;
        }
        succeeded++;
        results.push({
          rowNumber: row.rowNumber,
          status: "success",
          orderId: orderRes.order.id,
          menuId: row.menuId,
          qty,
          idempotentReplay: isReplay,
        });
      } catch (err) {
        failed++;
        results.push({
          rowNumber: row.rowNumber,
          status: "failed",
          menuId: row.menuId,
          qty,
          error:
            err instanceof AppError
              ? err.message
              : "Gagal memproses baris pesanan.",
        });
      }
    }

    if (succeeded === 0) {
      return fail(
        "VALIDATION_ERROR",
        `Seluruh ${rows.length} baris CSV gagal diimpor. Periksa detail kesalahan pada setiap baris.`,
        400,
        results.slice(0, 20).map((r) => ({
          field: `row.${r.rowNumber}`,
          message: r.error ?? "Baris CSV tidak valid.",
        }))
      );
    }

    const status = replayed === succeeded ? 200 : 201;

    return ok(
      {
        summary: {
          totalRows: rows.length,
          succeeded,
          failed,
          replayed,
        },
        results,
      },
      status
    );
  }
);
