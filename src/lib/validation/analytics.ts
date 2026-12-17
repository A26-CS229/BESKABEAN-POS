import { z } from "zod";
import { isoDateSchema } from "./common";

export const dashboardQuerySchema = z
  .object({
    period: z
      .string()
      .trim()
      .refine(
        (val) =>
          val === "all" ||
          val === "30d" ||
          val === "this_month" ||
          val === "this_year" ||
          /^year-\d{4}$/.test(val) ||
          /^month-\d{4}-(0[1-9]|1[0-2])$/.test(val),
        "Parameter period tidak valid. Gunakan all, 30d, this_month, this_year, year-YYYY, atau month-YYYY-MM."
      )
      .optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if ((data.from && !data.to) || (!data.from && data.to)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [data.from ? "to" : "from"],
        message: "Parameter from dan to harus diisi keduanya untuk rentang tanggal kustom.",
      });
    }
    if (data.from && data.to && data.from > data.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["from"],
        message: "Tanggal mulai (from) tidak boleh lebih besar dari tanggal akhir (to).",
      });
    }
    if (data.from && data.to) {
      const fromYear = Number.parseInt(data.from.slice(0, 4), 10);
      const toYear = Number.parseInt(data.to.slice(0, 4), 10);
      if (fromYear < 2000 || toYear > 2100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["from"],
          message: "Rentang tahun kustom harus antara 2000 dan 2100.",
        });
      } else {
        const spanDays =
          Math.round(
            (Date.parse(`${data.to}T00:00:00Z`) - Date.parse(`${data.from}T00:00:00Z`)) /
              86_400_000
          ) + 1;
        if (spanDays > 730) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["to"],
            message: "Rentang tanggal kustom maksimal 730 hari.",
          });
        }
      }
    }
  });

export const ingredientUsageQuerySchema = z
  .object({
    ingredientId: z
      .string()
      .trim()
      .min(1, "ingredientId tidak boleh kosong.")
      .max(20, "ingredientId maksimal 20 karakter.")
      .optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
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

export const menuProfitabilityQuerySchema = z.object({
  year: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Parameter year harus berupa tahun 4 digit (YYYY).")
    .transform((v) => Number.parseInt(v, 10))
    .optional(),
  semester: z
    .enum(["H1 (Jan-Jun)", "H2 (Jul-Des)", "H1", "H2"], {
      error: "Parameter semester harus H1, H2, H1 (Jan-Jun), atau H2 (Jul-Des).",
    })
    .optional(),
});

export const forecastQuerySchema = z.object({
  refresh: z
    .enum(["true", "false"], {
      error: "Parameter refresh harus bernilai true atau false.",
    })
    .optional()
    .transform((v) => v === "true"),
});
