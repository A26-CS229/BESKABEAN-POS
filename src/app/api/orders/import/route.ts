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

function splitCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"' && current.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function parseCsvLines(csvText: string): ParsedCsvRow[] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  if (!cleaned.trim()) {
    throw new AppError("VALIDATION_ERROR", "File CSV kosong.", 400);
  }

  const indexedLines = cleaned
    .split(/\r?\n/)
    .map((raw, idx) => ({ lineNumber: idx + 1, text: raw.trim() }))
    .filter((entry) => entry.text.length > 0);

  if (indexedLines.length < 2) {
    throw new AppError(
      "VALIDATION_ERROR",
      "CSV harus memiliki baris header dan minimal 1 baris data penjualan.",
      400
    );
  }

  const headerLine = indexedLines[0].text;
  const delimiter = headerLine.includes(";") && !headerLine.includes(",") ? ";" : ",";
  const headers = splitCsvLine(headerLine, delimiter).map((h) => h.toLowerCase());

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
  for (let i = 1; i < indexedLines.length; i++) {
    const cols = splitCsvLine(indexedLines[i].text, delimiter);
    rows.push({
      rowNumber: indexedLines[i].lineNumber,
      date: cols[idxDate] ?? "",
      menuId: cols[idxMenu] ?? "",
      qtyRaw: cols[idxQty] ?? "",
      channel: cols[idxChannel] ?? "",
      paymentMethod: cols[idxPayment] ?? "",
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
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      throw new AppError(
        "VALIDATION_ERROR",
        "Payload multipart/form-data tidak valid atau rusak.",
        400
      );
    }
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
