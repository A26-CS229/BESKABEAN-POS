import { z } from "zod";
import { finiteNumber, isoDateSchema } from "./common";

const orderItemInputSchema = z.object({
  menuItemId: z
    .string({ error: "ID menu pesanan wajib diisi." })
    .trim()
    .min(1, "ID menu pesanan wajib diisi.")
    .max(10, "ID menu pesanan maksimal 10 karakter."),
  quantity: finiteNumber("Jumlah pesanan", {
    integer: true,
    positive: true,
    max: 999,
  }),
});

export const orderChannelInputSchema = z.enum(
  ["Dine In", "Dine-in", "Take Away", "Takeaway", "Online Delivery"],
  {
    error:
      "Kanal pesanan harus Dine In / Dine-in, Take Away / Takeaway, atau Online Delivery.",
  }
);

export const createOrderSchema = z.object({
  items: z
    .array(orderItemInputSchema, {
      error: "Daftar item pesanan harus berupa array.",
    })
    .min(1, "Keranjang belanja masih kosong."),
  paymentMethod: z
    .enum(["cash", "qris", "transfer"], {
      error: "Metode pembayaran harus cash, qris, atau transfer.",
    })
    .optional()
    .default("cash"),
  cashierName: z
    .string({ error: "Nama kasir harus berupa teks." })
    .trim()
    .min(1, "Nama kasir tidak boleh kosong.")
    .max(100, "Nama kasir maksimal 100 karakter.")
    .optional(),
  orderType: orderChannelInputSchema.optional(),
  orderChannel: orderChannelInputSchema.optional(),
  discountAmount: finiteNumber("Nominal diskon", { min: 0, max: 999_999_999.99 })
    .optional()
    .default(0),
  notes: z
    .string({ error: "Catatan pesanan harus berupa teks." })
    .trim()
    .max(500, "Catatan pesanan maksimal 500 karakter.")
    .optional(),
});

export const listOrdersQuerySchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    channel: orderChannelInputSchema.optional(),
    paymentMethod: z
      .enum(["cash", "qris", "transfer"], {
        error: "Metode pembayaran harus cash, qris, atau transfer.",
      })
      .optional(),
    page: z
      .string()
      .optional()
      .transform((v) => {
        if (v === undefined) return 1;
        return /^\d+$/.test(v.trim()) ? Number.parseInt(v.trim(), 10) : Number.NaN;
      })
      .refine(
        (n) => Number.isInteger(n) && n >= 1,
        "Parameter page harus bilangan bulat minimal 1."
      ),
    limit: z
      .string()
      .optional()
      .transform((v) => {
        if (v === undefined) return 50;
        return /^\d+$/.test(v.trim()) ? Number.parseInt(v.trim(), 10) : Number.NaN;
      })
      .refine(
        (n) => Number.isInteger(n) && n >= 1 && n <= 200,
        "Parameter limit harus bilangan bulat 1 sampai 200."
      ),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["from"],
        message: "Tanggal mulai (from) tidak boleh lebih besar dari tanggal akhir (to).",
      });
    }
  });
