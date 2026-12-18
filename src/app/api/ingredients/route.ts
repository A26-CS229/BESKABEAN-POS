import { type NextRequest, connection } from "next/server";
import { StockMutationType } from "@/generated/prisma/enums";
import { ok, withErrorHandler } from "@/lib/api/response";
import { requireRole } from "@/lib/auth/guard";
import { prisma } from "@/lib/prisma";
import { toPrismaIngredientUnit } from "@/lib/pos-baseline";
import {
  createShortId10,
  createShortId20,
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
    const user = await requireRole(["owner", "developer"], "Manajemen Bahan Baku");
    const body = await parseBody(createIngredientSchema, req);
    const now = new Date();
    const initialStock = Number(body.stock.toFixed(3));

    const created = await prisma.$transaction(async (tx) => {
      const ing = await tx.ingredient.create({
        data: {
          id: createShortId10("ING"),
          name: body.name,
          category: toPrismaIngredientCategory(body.category),
          unit: toPrismaIngredientUnit(body.unit),
          unitCost: body.costPerUnit,
          shelfLifeDays: body.shelfLifeDays ?? 30,
          physicalStock: initialStock,
          reservedStock: 0,
          reorderPoint: body.minStock,
          supplierLeadTimeDays: body.supplierLeadTimeDays ?? 3,
          lastRestockDate: body.lastRestockDate
            ? new Date(`${body.lastRestockDate}T08:00:00+07:00`)
            : now,
        },
      });

      if (initialStock > 0) {
        await tx.inventoryLog.create({
          data: {
            id: createShortId20("LOG"),
            ingredientId: ing.id,
            mutationType: StockMutationType.RESTOCK,
            qtyChange: initialStock,
            unitCostRecorded: body.costPerUnit,
            performedBy: user.fullName,
            notes: "Stok awal saat penambahan master bahan baku",
            createdAt: now,
          },
        });
      }

      return ing;
    });

    return ok({ ingredient: serializeIngredient(created) }, 201);
  }
);
