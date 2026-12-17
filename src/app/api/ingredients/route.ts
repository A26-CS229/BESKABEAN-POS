import { type NextRequest, connection } from "next/server";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  createShortId10,
  serializeIngredient,
  toPrismaIngredientCategory,
} from "@/lib/pos-serializers";
import {
  createIngredientSchema,
  listIngredientsQuerySchema,
  parseBody,
  parseQuery,
} from "@/lib/validation";

export const GET = withErrorHandler(
  "GET /api/ingredients",
  async (request: NextRequest) => {
    await connection();
    await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const query = parseQuery(
      listIngredientsQuerySchema,
      request.nextUrl.searchParams
    );

    const rows = await prisma.ingredient.findMany({
      where: query.category
        ? { category: toPrismaIngredientCategory(query.category) }
        : undefined,
      orderBy: { id: "asc" },
    });

    let ingredients = rows.map(serializeIngredient);
    if (query.status) {
      ingredients = ingredients.filter((i) => i.status === query.status);
    }

    return ok({
      ingredients,
      total: ingredients.length,
    });
  }
);

export const POST = withErrorHandler(
  "POST /api/ingredients",
  async (req: Request) => {
    await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const body = await parseBody(createIngredientSchema, req);

    const created = await prisma.ingredient.create({
      data: {
        id: createShortId10("ING"),
        name: body.name,
        category: toPrismaIngredientCategory(body.category),
        unit: toPrismaIngredientUnit(body.unit),
        unitCost: body.costPerUnit,
        shelfLifeDays: body.shelfLifeDays ?? 30,
        physicalStock: body.stock,
        reservedStock: 0,
        reorderPoint: body.minStock,
        supplierLeadTimeDays: body.supplierLeadTimeDays ?? 3,
        lastRestockDate: body.lastRestockDate
          ? new Date(`${body.lastRestockDate}T08:00:00+07:00`)
          : new Date(),
      },
    });

    return ok({ ingredient: serializeIngredient(created) }, 201);
  }
);
