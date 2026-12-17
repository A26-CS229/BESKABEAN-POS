import { z } from "zod";
import { finiteNumber } from "./common";

export const menuCategorySchema = z.enum(
  ["Signature Coffee", "Classic Coffee", "Non-Coffee", "Snack"],
  {
    error:
      "Kategori menu harus Signature Coffee, Classic Coffee, Non-Coffee, atau Snack.",
  }
);

export const recipeItemSchema = z.object({
  ingredientId: z
    .string({ error: "ID bahan baku resep wajib diisi." })
    .trim()
    .min(1, "ID bahan baku resep wajib diisi.")
    .max(10, "ID bahan baku resep maksimal 10 karakter."),
  amount: finiteNumber("Takaran bahan resep", { positive: true, max: 999_999_999 }),
});

export const recipeArraySchema = z
  .array(recipeItemSchema, { error: "Resep harus berupa daftar bahan baku." })
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      if (seen.has(item.ingredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "ingredientId"],
          message: `Bahan baku '${item.ingredientId}' tidak boleh duplikat dalam satu resep.`,
        });
      }
      seen.add(item.ingredientId);
    });
  });

export const createMenuSchema = z.object({
  name: z
    .string({ error: "Nama menu wajib diisi." })
    .trim()
    .min(1, "Nama menu wajib diisi.")
    .max(100, "Nama menu maksimal 100 karakter."),
  category: menuCategorySchema.optional().default("Signature Coffee"),
  price: finiteNumber("Harga jual menu", { min: 0, max: 999_999_999.99 }),
  description: z
    .string({ error: "Deskripsi menu harus berupa teks." })
    .trim()
    .max(500, "Deskripsi menu maksimal 500 karakter.")
    .optional(),
  imageUrl: z
    .string({ error: "URL gambar harus berupa teks." })
    .trim()
    .max(1000, "URL gambar maksimal 1000 karakter.")
    .optional(),
  available: z
    .boolean({ error: "Status ketersediaan menu harus berupa boolean." })
    .optional()
    .default(true),
  recipe: recipeArraySchema.optional().default([]),
});

export const updateMenuSchema = z
  .object({
    name: z
      .string({ error: "Nama menu harus berupa teks." })
      .trim()
      .min(1, "Nama menu tidak boleh kosong.")
      .max(100, "Nama menu maksimal 100 karakter.")
      .optional(),
    category: menuCategorySchema.optional(),
    price: finiteNumber("Harga jual menu", { min: 0, max: 999_999_999.99 }).optional(),
    description: z
      .string({ error: "Deskripsi menu harus berupa teks." })
      .trim()
      .max(500, "Deskripsi menu maksimal 500 karakter.")
      .nullable()
      .optional(),
    imageUrl: z
      .string({ error: "URL gambar harus berupa teks." })
      .trim()
      .max(1000, "URL gambar maksimal 1000 karakter.")
      .nullable()
      .optional(),
    available: z
      .boolean({ error: "Status ketersediaan menu harus berupa boolean." })
      .optional(),
    recipe: recipeArraySchema.optional(),
  })
  .refine((data) => Object.values(data).some((v) => v !== undefined), {
    message: "Minimal satu field menu harus diisi untuk diperbarui.",
  });
