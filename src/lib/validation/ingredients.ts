import { z } from "zod";
import { finiteNumber, isoDateSchema } from "./common";

export const ingredientCategorySchema = z.enum(
  ["coffee", "dairy", "sweetener", "flavor", "packaging", "other"],
  { error: "Kategori bahan baku tidak valid." }
);

export const ingredientUnitInputSchema = z
  .string({ error: "Satuan bahan baku wajib diisi." })
  .trim()
  .transform((val) => val.toLowerCase())
  .refine(
    (val) => ["gr", "gram", "g", "ml", "pcs", "piece", "buah"].includes(val),
    "Satuan bahan baku harus berupa gram (gr), ml, atau pcs."
  );

export const createIngredientSchema = z.object({
  name: z
    .string({ error: "Nama bahan baku wajib diisi." })
    .trim()
    .min(1, "Nama bahan baku wajib diisi.")
    .max(100, "Nama bahan baku maksimal 100 karakter."),
  category: ingredientCategorySchema.optional().default("other"),
  unit: ingredientUnitInputSchema.optional().default("gr"),
  stock: finiteNumber("Stok awal", { min: 0, max: 99_999_999_999 }).optional().default(0),
  minStock: finiteNumber("Batas minimum stok", { min: 0, max: 99_999_999_999 }).optional().default(0),
  costPerUnit: finiteNumber("Biaya per satuan", { min: 0, max: 999_999_999.99 }).optional().default(0),
  shelfLifeDays: finiteNumber("Umur simpan (hari)", {
    integer: true,
    positive: true,
    max: 3650,
  }).optional(),
  supplierLeadTimeDays: finiteNumber("Lead time pemasok (hari)", {
    integer: true,
    positive: true,
    max: 365,
  }).optional(),
  lastRestockDate: isoDateSchema.optional(),
});

export const updateIngredientSchema = z
  .object({
    name: z
      .string({ error: "Nama bahan baku harus berupa teks." })
      .trim()
      .min(1, "Nama bahan baku tidak boleh kosong.")
      .max(100, "Nama bahan baku maksimal 100 karakter.")
      .optional(),
    category: ingredientCategorySchema.optional(),
    unit: ingredientUnitInputSchema.optional(),
    minStock: finiteNumber("Batas minimum stok", { min: 0, max: 99_999_999_999 }).optional(),
    costPerUnit: finiteNumber("Biaya per satuan", { min: 0, max: 999_999_999.99 }).optional(),
    shelfLifeDays: finiteNumber("Umur simpan (hari)", {
      integer: true,
      positive: true,
      max: 3650,
    }).optional(),
    supplierLeadTimeDays: finiteNumber("Lead time pemasok (hari)", {
      integer: true,
      positive: true,
      max: 365,
    }).optional(),
    lastRestockDate: isoDateSchema.optional(),
    stock: z.unknown().optional(),
    physicalStock: z.unknown().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.stock !== undefined || data.physicalStock !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.stock !== undefined ? "stock" : "physicalStock"],
        message:
          "Stok tidak dapat diubah langsung melalui PATCH. Gunakan endpoint /restock atau /opname agar mutasi stok tercatat.",
      });
    }

    const hasUpdatableField =
      data.name !== undefined ||
      data.category !== undefined ||
      data.unit !== undefined ||
      data.minStock !== undefined ||
      data.costPerUnit !== undefined ||
      data.shelfLifeDays !== undefined ||
      data.supplierLeadTimeDays !== undefined ||
      data.lastRestockDate !== undefined;

    if (!hasUpdatableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: "Minimal satu field bahan baku harus diisi untuk diperbarui.",
      });
    }
  });

export const restockSchema = z.object({
  amount: finiteNumber("Jumlah restock", { min: 0.001, max: 99_999_999_999 }),
  unitCost: finiteNumber("Harga beli baru per satuan", { min: 0, max: 999_999_999.99 }).optional(),
  performedBy: z
    .string({ error: "Nama petugas harus berupa teks." })
    .trim()
    .min(1, "Nama petugas tidak boleh kosong.")
    .max(100, "Nama petugas maksimal 100 karakter.")
    .optional(),
  notes: z
    .string({ error: "Catatan restock harus berupa teks." })
    .trim()
    .max(500, "Catatan maksimal 500 karakter.")
    .optional(),
});

export const opnameSchema = z.object({
  physicalStock: finiteNumber("Kuantitas fisik", { min: 0, max: 99_999_999_999 }),
  notes: z
    .string({ error: "Catatan stock opname harus berupa teks." })
    .trim()
    .max(500, "Catatan maksimal 500 karakter.")
    .optional(),
  performedBy: z
    .string({ error: "Nama petugas harus berupa teks." })
    .trim()
    .min(1, "Nama petugas tidak boleh kosong.")
    .max(100, "Nama petugas maksimal 100 karakter.")
    .optional(),
});

export const wasteSchema = z.object({
  amount: finiteNumber("Jumlah waste", { min: 0.001, max: 99_999_999_999 }),
  reason: z
    .string({ error: "Alasan pencatatan waste wajib diisi." })
    .trim()
    .min(1, "Alasan pencatatan waste wajib diisi.")
    .max(500, "Alasan waste maksimal 500 karakter."),
  performedBy: z
    .string({ error: "Nama petugas harus berupa teks." })
    .trim()
    .min(1, "Nama petugas tidak boleh kosong.")
    .max(100, "Nama petugas maksimal 100 karakter.")
    .optional(),
});

export const ingredientLogsQuerySchema = z
  .object({
    type: z
      .enum(
        ["DEDUCT", "RESTOCK", "OPNAME_DIFF", "WASTE", "RESERVE", "RELEASE_RESERVE"],
        {
          error:
            "Tipe mutasi harus DEDUCT, RESTOCK, OPNAME_DIFF, WASTE, RESERVE, atau RELEASE_RESERVE.",
        }
      )
      .optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    page: z
      .string()
      .optional()
      .transform((v) => {
        if (v === undefined) return 1;
        return /^\d+$/.test(v.trim()) ? Number.parseInt(v.trim(), 10) : Number.NaN;
      })
      .refine(
        (n) => Number.isInteger(n) && n >= 1 && n <= 100_000,
        "Parameter page harus bilangan bulat 1 sampai 100000."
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

export const listIngredientsQuerySchema = z.object({
  status: z
    .enum(["AMAN", "MENIPIS", "HABIS"], {
      error: "Filter status harus AMAN, MENIPIS, atau HABIS.",
    })
    .optional(),
  category: ingredientCategorySchema.optional(),
});
