import { NextResponse, connection } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/api/errors";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import {
  readPolicyFile,
  readPolicyFileStrict,
  withPolicyWriteLock,
  writePolicyFile,
  type ReplenishmentPolicyFile,
} from "@/lib/replenishment-bridge";
import { parseBody } from "@/lib/validation";
import type { IngredientCategory } from "@/types";
import type { SupplierRecord } from "@/types/forecast";

const categoryEnum = z.enum([
  "coffee",
  "dairy",
  "sweetener",
  "flavor",
  "packaging",
  "other",
]);

const upsertSupplierSchema = z.object({
  supplier_id: z
    .string({ error: "Kode supplier wajib diisi." })
    .trim()
    .min(2, "Kode supplier minimal 2 karakter.")
    .max(20, "Kode supplier maksimal 20 karakter.")
    .transform((v) => v.toUpperCase()),
  supplier_name: z
    .string({ error: "Nama supplier wajib diisi." })
    .trim()
    .min(2, "Nama supplier minimal 2 karakter.")
    .max(120, "Nama supplier maksimal 120 karakter."),
  category_focus: z.array(categoryEnum).optional().default(["other"]),
  lead_time_days: z
    .number({ error: "Lead time harus berupa angka." })
    .finite()
    .int()
    .min(1)
    .max(30)
    .optional()
    .default(3),
  delivery_schedule: z.string().trim().max(120).optional().default("Senin & Kamis 07:15 WIB"),
  contact_pic: z.string().trim().max(100).optional().default("-"),
  contact_phone: z.string().trim().max(50).optional().default("-"),
  notes: z.string().trim().max(500).optional().default(""),
});

const patchProcurementSchema = z
  .object({
    ingredient_id: z
      .string({ error: "ingredient_id wajib diisi." })
      .trim()
      .min(1, "ingredient_id wajib diisi.")
      .max(20)
      .transform((v) => v.toUpperCase()),
    category: categoryEnum.optional(),
    supplier_id: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .transform((v) => v.toUpperCase())
      .optional(),
    moq: z
      .number()
      .finite()
      .min(1, "MOQ minimal 1.")
      .max(1_000_000)
      .optional(),
    order_step: z
      .number()
      .finite()
      .min(1, "Kelipatan order minimal 1.")
      .max(1_000_000)
      .optional(),
    review_period_days: z.number().finite().int().min(1).max(30).optional(),
    max_coverage_days: z.number().finite().int().min(1).max(180).optional(),
  })
  .superRefine((data, ctx) => {
    const hasUpdatableField =
      data.category !== undefined ||
      data.supplier_id !== undefined ||
      data.moq !== undefined ||
      data.order_step !== undefined ||
      data.review_period_days !== undefined ||
      data.max_coverage_days !== undefined;

    if (!hasUpdatableField) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message:
          "Minimal satu field konfigurasi pengadaan harus diisi untuk diperbarui.",
      });
    }
  });

async function loadPolicyForMutation() {
  try {
    return await readPolicyFileStrict();
  } catch {
    throw new AppError(
      "AI_SERVICE_UNAVAILABLE",
      "File konfigurasi pemasok tidak dapat dibaca atau sedang dalam mode read-only.",
      503
    );
  }
}

async function savePolicyForMutation(policy: ReplenishmentPolicyFile) {
  try {
    return await writePolicyFile(policy);
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "EROFS" || code === "EACCES" || code === "EPERM" || code === "ENOENT") {
      throw new AppError(
        "AI_SERVICE_UNAVAILABLE",
        "Konfigurasi pemasok tidak dapat disimpan karena filesystem server bersifat read-only.",
        503
      );
    }
    throw err;
  }
}

export const GET = withErrorHandler("GET /api/ai/suppliers", async () => {
  await connection();
  await requireRole(["owner", "developer"], "Pengelolaan Pemasok & MOQ");
  const policy = await readPolicyFile();
  return NextResponse.json({
    updatedAt: policy.updated_at,
    warehouseRules: policy.warehouse_rules,
    suppliers: policy.suppliers,
    ingredientProcurement: policy.ingredient_procurement,
  });
});

export const POST = withErrorHandler("POST /api/ai/suppliers", async (req: Request) => {
  await requireRole(["owner", "developer"], "Pengelolaan Pemasok & MOQ");
  const body = await parseBody(upsertSupplierSchema, req);

  const categoryFocus: IngredientCategory[] =
    body.category_focus.length > 0 ? body.category_focus : ["other"];

  const entry: SupplierRecord = {
    supplier_id: body.supplier_id,
    supplier_name: body.supplier_name,
    category_focus: categoryFocus,
    lead_time_days: body.lead_time_days,
    delivery_schedule: body.delivery_schedule || "Senin & Kamis 07:15 WIB",
    contact_pic: body.contact_pic || "-",
    contact_phone: body.contact_phone || "-",
    notes: body.notes || "",
  };

  const { saved, existed } = await withPolicyWriteLock(async () => {
    const policy = await loadPolicyForMutation();
    const idx = policy.suppliers.findIndex((s) => s.supplier_id === body.supplier_id);
    if (idx >= 0) {
      policy.suppliers[idx] = entry;
    } else {
      policy.suppliers.push(entry);
    }

    const nextPolicy = await savePolicyForMutation(policy);
    return { saved: nextPolicy, existed: idx >= 0 };
  });

  return ok(
    { supplier: entry, suppliers: saved.suppliers },
    existed ? 200 : 201
  );
});

export const PATCH = withErrorHandler("PATCH /api/ai/suppliers", async (req: Request) => {
  await requireRole(["owner", "developer"], "Pengelolaan Pemasok & MOQ");
  const body = await parseBody(patchProcurementSchema, req);

  const { ingId, updated, saved } = await withPolicyWriteLock(async () => {
    const policy = await loadPolicyForMutation();

    const targetIngId = body.ingredient_id;
    const existingProcurement = policy.ingredient_procurement[targetIngId];
    if (!existingProcurement) {
      const dbIngredient = await prisma.ingredient?.findUnique?.({
        where: { id: targetIngId },
        select: { id: true },
      });
      if (!dbIngredient) {
        throw new AppError(
          "NOT_FOUND",
          `Bahan baku ${targetIngId} tidak ditemukan.`,
          404
        );
      }
    }

    const fallbackSupplierId = policy.suppliers[0]?.supplier_id;
    if (!existingProcurement && !body.supplier_id && !fallbackSupplierId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Tambahkan minimal satu supplier terlebih dahulu sebelum mengatur pengadaan bahan.",
        400
      );
    }

    const current = existingProcurement ?? {
      category: "other" as IngredientCategory,
      supplier_id: fallbackSupplierId!,
      moq: 100,
      order_step: 50,
      review_period_days: 7,
      max_coverage_days: 21,
    };

    if (
      body.supplier_id &&
      !policy.suppliers.some((s) => s.supplier_id === body.supplier_id)
    ) {
      throw new AppError(
        "NOT_FOUND",
        `Supplier ${body.supplier_id} tidak ditemukan.`,
        404
      );
    }

    const nextRule = {
      category: body.category ?? current.category,
      supplier_id: body.supplier_id ?? current.supplier_id,
      moq: body.moq ?? current.moq,
      order_step: body.order_step ?? current.order_step,
      review_period_days: body.review_period_days ?? current.review_period_days,
      max_coverage_days: body.max_coverage_days ?? current.max_coverage_days,
    };

    policy.ingredient_procurement[targetIngId] = nextRule;
    const nextPolicy = await savePolicyForMutation(policy);
    return { ingId: targetIngId, updated: nextRule, saved: nextPolicy };
  });

  return ok({
    ingredientId: ingId,
    procurement: updated,
    ingredientProcurement: saved.ingredient_procurement,
  });
});

export const DELETE = withErrorHandler("DELETE /api/ai/suppliers", async (req: Request) => {
  await requireRole(["owner", "developer"], "Pengelolaan Pemasok & MOQ");
  const url = new URL(req.url);
  const supplierId = url.searchParams.get("supplier_id")?.trim().toUpperCase();
  if (!supplierId) {
    throw new AppError("VALIDATION_ERROR", "Parameter supplier_id wajib diisi.", 400);
  }

  const saved = await withPolicyWriteLock(async () => {
    const policy = await loadPolicyForMutation();
    const usedBy = Object.entries(policy.ingredient_procurement)
      .filter(([, cfg]) => cfg.supplier_id === supplierId)
      .map(([ingId]) => ingId);
    if (usedBy.length > 0) {
      throw new AppError(
        "CONFLICT",
        `Supplier ${supplierId} masih dipakai oleh bahan: ${usedBy.join(", ")}.`,
        409
      );
    }

    const before = policy.suppliers.length;
    policy.suppliers = policy.suppliers.filter((s) => s.supplier_id !== supplierId);
    if (policy.suppliers.length === before) {
      throw new AppError("NOT_FOUND", "Supplier tidak ditemukan.", 404);
    }

    return savePolicyForMutation(policy);
  });

  return ok({ deleted: true, suppliers: saved.suppliers });
});
