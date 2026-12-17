import { z } from "zod";

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const chatRequestSchema = z
  .object({
    message: z
      .string({ error: "Pesan pertanyaan harus berupa teks." })
      .optional(),
    prompt: z
      .string({ error: "Pesan pertanyaan harus berupa teks." })
      .optional(),
    sessionId: z
      .string({ error: "sessionId harus berupa UUID yang valid." })
      .trim()
      .regex(uuidRegex, "sessionId harus berupa UUID yang valid.")
      .optional(),
  })
  .transform((data, ctx) => {
    const rawText = data.message ?? data.prompt ?? "";
    const trimmed = rawText.trim();
    if (trimmed.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["message"],
        message: "Pesan pertanyaan tidak boleh kosong.",
      });
      return z.NEVER;
    }
    if (trimmed.length > 1000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["message"],
        message: "Pesan pertanyaan maksimal 1000 karakter.",
      });
      return z.NEVER;
    }
    return {
      message: trimmed,
      sessionId: data.sessionId,
    };
  });

export const chatHistoryQuerySchema = z.object({
  sessionId: z
    .string({ error: "sessionId wajib diisi." })
    .trim()
    .regex(uuidRegex, "sessionId harus berupa UUID yang valid."),
  limit: z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined) return 50;
      return /^\d+$/.test(v.trim()) ? Number.parseInt(v.trim(), 10) : Number.NaN;
    })
    .refine(
      (n) => Number.isInteger(n) && n >= 1 && n <= 100,
      "Parameter limit harus bilangan bulat 1 sampai 100."
    ),
});
