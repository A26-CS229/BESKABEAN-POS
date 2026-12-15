import { NextResponse, connection } from "next/server";
import { readPolicyFile, writePolicyFile } from "@/lib/replenishment-bridge";
import type { IngredientCategory } from "@/types";
import type { SupplierRecord } from "@/types/forecast";

const VALID_CATEGORIES: IngredientCategory[] = [
  "coffee",
  "dairy",
  "sweetener",
  "flavor",
  "packaging",
  "other",
];

export async function GET() {
  await connection();
  const policy = await readPolicyFile();
  return NextResponse.json({
    updatedAt: policy.updated_at,
    warehouseRules: policy.warehouse_rules,
    suppliers: policy.suppliers,
    ingredientProcurement: policy.ingredient_procurement,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<SupplierRecord>;
    const supplierId = body.supplier_id?.trim().toUpperCase();
    const supplierName = body.supplier_name?.trim();
    if (!supplierId || !supplierName) {
      return NextResponse.json(
        { error: "Kode supplier dan nama supplier wajib diisi." },
        { status: 400 }
      );
    }

    const policy = await readPolicyFile();
    const categoryFocus = Array.isArray(body.category_focus)
      ? body.category_focus.filter((c): c is IngredientCategory =>
          VALID_CATEGORIES.includes(c as IngredientCategory)
        )
      : ["other" as IngredientCategory];

    const entry: SupplierRecord = {
      supplier_id: supplierId,
      supplier_name: supplierName,
      category_focus: categoryFocus.length > 0 ? categoryFocus : ["other"],
      lead_time_days: Math.max(1, Number(body.lead_time_days) || 3),
      delivery_schedule: body.delivery_schedule?.trim() || "Senin & Kamis 07:15 WIB",
      contact_pic: body.contact_pic?.trim() || "-",
      contact_phone: body.contact_phone?.trim() || "-",
      notes: body.notes?.trim() || "",
    };

    const idx = policy.suppliers.findIndex((s) => s.supplier_id === supplierId);
    if (idx >= 0) {
      policy.suppliers[idx] = entry;
    } else {
      policy.suppliers.push(entry);
    }

    const saved = await writePolicyFile(policy);
    return NextResponse.json(
      { supplier: entry, suppliers: saved.suppliers },
      { status: idx >= 0 ? 200 : 201 }
    );
  } catch (error) {
    console.error("POST /api/ai/suppliers error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan data supplier." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      ingredient_id?: string;
      category?: IngredientCategory;
      supplier_id?: string;
      moq?: number;
      order_step?: number;
      review_period_days?: number;
      max_coverage_days?: number;
    };

    const ingId = body.ingredient_id?.trim().toUpperCase();
    if (!ingId) {
      return NextResponse.json({ error: "ingredient_id wajib diisi." }, { status: 400 });
    }

    const policy = await readPolicyFile();
    const current = policy.ingredient_procurement[ingId] ?? {
      category: "other" as IngredientCategory,
      supplier_id: policy.suppliers[0]?.supplier_id ?? "SUP01",
      moq: 100,
      order_step: 50,
      review_period_days: 7,
      max_coverage_days: 21,
    };

    if (
      body.supplier_id &&
      !policy.suppliers.some((s) => s.supplier_id === body.supplier_id)
    ) {
      return NextResponse.json(
        { error: `Supplier ${body.supplier_id} tidak ditemukan.` },
        { status: 404 }
      );
    }

    if (body.category && !VALID_CATEGORIES.includes(body.category)) {
      return NextResponse.json({ error: "Kategori bahan tidak valid." }, { status: 400 });
    }

    const updated = {
      category: body.category ?? current.category,
      supplier_id: body.supplier_id ?? current.supplier_id,
      moq: Math.max(1, Number(body.moq ?? current.moq)),
      order_step: Math.max(1, Number(body.order_step ?? current.order_step)),
      review_period_days: Math.max(
        1,
        Math.round(Number(body.review_period_days ?? current.review_period_days))
      ),
      max_coverage_days: Math.max(
        1,
        Math.round(Number(body.max_coverage_days ?? current.max_coverage_days))
      ),
    };

    policy.ingredient_procurement[ingId] = updated;
    const saved = await writePolicyFile(policy);
    return NextResponse.json({
      ingredientId: ingId,
      procurement: updated,
      ingredientProcurement: saved.ingredient_procurement,
    });
  } catch (error) {
    console.error("PATCH /api/ai/suppliers error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui aturan pengadaan bahan baku." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const url = new URL(req.url);
    const supplierId = url.searchParams.get("supplier_id")?.trim().toUpperCase();
    if (!supplierId) {
      return NextResponse.json({ error: "Parameter supplier_id wajib diisi." }, { status: 400 });
    }

    const policy = await readPolicyFile();
    const usedBy = Object.entries(policy.ingredient_procurement)
      .filter(([, cfg]) => cfg.supplier_id === supplierId)
      .map(([ingId]) => ingId);
    if (usedBy.length > 0) {
      return NextResponse.json(
        { error: `Supplier ${supplierId} masih dipakai oleh bahan: ${usedBy.join(", ")}.` },
        { status: 409 }
      );
    }

    const before = policy.suppliers.length;
    policy.suppliers = policy.suppliers.filter((s) => s.supplier_id !== supplierId);
    if (policy.suppliers.length === before) {
      return NextResponse.json({ error: "Supplier tidak ditemukan." }, { status: 404 });
    }

    const saved = await writePolicyFile(policy);
    return NextResponse.json({ deleted: true, suppliers: saved.suppliers });
  } catch (error) {
    console.error("DELETE /api/ai/suppliers error:", error);
    return NextResponse.json({ error: "Gagal menghapus supplier." }, { status: 500 });
  }
}
