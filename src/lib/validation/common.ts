import { z } from "zod";
import { AppError, type ValidationIssue } from "@/lib/api/errors";

export function formatZodIssues(issues: z.ZodIssue[]): ValidationIssue[] {
  return issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "body",
    message: issue.message,
  }));
}

export async function parseBody<T>(
  schema: z.ZodType<T>,
  req: Request
): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Format JSON pada body permintaan tidak valid.",
      400
    );
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = formatZodIssues(parsed.error.issues);
    throw new AppError(
      "VALIDATION_ERROR",
      details[0]?.message ?? "Data permintaan tidak valid.",
      400,
      details
    );
  }

  return parsed.data;
}

export function parseQuery<T>(
  schema: z.ZodType<T>,
  searchParams: URLSearchParams
): T {
  const raw: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    raw[key] = value;
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const details = formatZodIssues(parsed.error.issues);
    throw new AppError(
      "VALIDATION_ERROR",
      details[0]?.message ?? "Parameter query tidak valid.",
      400,
      details
    );
  }

  return parsed.data;
}

export function finiteNumber(
  label: string,
  options: { min?: number; max?: number; positive?: boolean; integer?: boolean } = {}
) {
  let schema = z.number({
    error: (issue) =>
      issue.input === undefined
        ? `${label} wajib diisi.`
        : `${label} harus berupa angka yang valid.`,
  });

  schema = schema.refine((v) => Number.isFinite(v), {
    message: `${label} harus berupa angka yang valid.`,
  });

  if (options.integer) {
    schema = schema.int({ message: `${label} harus berupa bilangan bulat.` });
  }
  if (options.positive) {
    schema = schema.gt(0, { message: `${label} harus lebih dari 0.` });
  } else if (options.min !== undefined) {
    schema = schema.min(options.min, {
      message:
        options.min === 0
          ? `${label} tidak boleh bernilai negatif.`
          : `${label} minimal ${options.min}.`,
    });
  }
  if (options.max !== undefined) {
    schema = schema.max(options.max, {
      message: `${label} maksimal ${options.max}.`,
    });
  }

  return schema;
}

export const isoDateSchema = z
  .string({ error: "Tanggal harus berupa teks dengan format YYYY-MM-DD." })
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
  .refine((val) => {
    const [y, m, d] = val.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    );
  }, "Tanggal tidak valid pada kalender.");
