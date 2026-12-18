import { IngredientCategory, IngredientUnit } from "@/generated/prisma/enums";

export interface BaselineIngredient {
  id: string;
  name: string;
  category: IngredientCategory;
  unit: IngredientUnit;
  unitCost: number;
  physicalStock: number;
  reservedStock: number;
  reorderPoint: number;
  shelfLifeDays: number;
  supplierLeadTimeDays: number;
  lastRestockDate: string;
  avgDailyUsage: number;
}

export interface BaselineMenu {
  id: string;
  name: string;
  category: "Signature Coffee" | "Classic Coffee" | "Non-Coffee" | "Snack";
  unitPrice: number;
  description: string;
  imageUrl: string;
  isActive: boolean;
}

export interface BaselineRecipe {
  id: string;
  menuId: string;
  ingredientId: string;
  qtyRequired: number;
  unit: IngredientUnit;
}

export const BASELINE_INGREDIENTS: BaselineIngredient[] = [
  {
    id: "ING01",
    name: "Espresso Blend Beska",
    category: IngredientCategory.COFFEE,
    unit: IngredientUnit.GRAM,
    unitCost: 233.2,
    physicalStock: 9117,
    reservedStock: 237,
    reorderPoint: 10820,
    shelfLifeDays: 45,
    supplierLeadTimeDays: 3,
    lastRestockDate: "2025-12-30",
    avgDailyUsage: 2619.5,
  },
  {
    id: "ING02",
    name: "Susu UHT",
    category: IngredientCategory.DAIRY,
    unit: IngredientUnit.ML,
    unitCost: 19,
    physicalStock: 28930,
    reservedStock: 900,
    reorderPoint: 31400,
    shelfLifeDays: 14,
    supplierLeadTimeDays: 2,
    lastRestockDate: "2025-12-30",
    avgDailyUsage: 8171.1,
  },
  {
    id: "ING03",
    name: "Susu Creamy",
    category: IngredientCategory.DAIRY,
    unit: IngredientUnit.ML,
    unitCost: 25.2,
    physicalStock: 26073.3,
    reservedStock: 720,
    reorderPoint: 32600,
    shelfLifeDays: 14,
    supplierLeadTimeDays: 2,
    lastRestockDate: "2025-12-30",
    avgDailyUsage: 7513.6,
  },
  {
    id: "ING04",
    name: "Gula Aren Cair",
    category: IngredientCategory.SWEETENER,
    unit: IngredientUnit.ML,
    unitCost: 25,
    physicalStock: 2098.6,
    reservedStock: 40,
    reorderPoint: 2760,
    shelfLifeDays: 60,
    supplierLeadTimeDays: 3,
    lastRestockDate: "2025-12-29",
    avgDailyUsage: 616.3,
  },
  {
    id: "ING05",
    name: "SKM",
    category: IngredientCategory.DAIRY,
    unit: IngredientUnit.ML,
    unitCost: 28,
    physicalStock: 4143.5,
    reservedStock: 105,
    reorderPoint: 4600,
    shelfLifeDays: 30,
    supplierLeadTimeDays: 2,
    lastRestockDate: "2025-12-30",
    avgDailyUsage: 1165.2,
  },
  {
    id: "ING06",
    name: "Sirup Bolu Kojo",
    category: IngredientCategory.FLAVOR,
    unit: IngredientUnit.ML,
    unitCost: 45,
    physicalStock: 585.6,
    reservedStock: 50,
    reorderPoint: 1010,
    shelfLifeDays: 60,
    supplierLeadTimeDays: 4,
    lastRestockDate: "2025-12-28",
    avgDailyUsage: 225.8,
  },
  {
    id: "ING07",
    name: "Bubuk Keju",
    category: IngredientCategory.DAIRY,
    unit: IngredientUnit.GRAM,
    unitCost: 95,
    physicalStock: 433.7,
    reservedStock: 15,
    reorderPoint: 690,
    shelfLifeDays: 90,
    supplierLeadTimeDays: 4,
    lastRestockDate: "2025-12-28",
    avgDailyUsage: 158.4,
  },
  {
    id: "ING08",
    name: "Bubuk Matcha",
    category: IngredientCategory.OTHER,
    unit: IngredientUnit.GRAM,
    unitCost: 350,
    physicalStock: 238.1,
    reservedStock: 20,
    reorderPoint: 340,
    shelfLifeDays: 90,
    supplierLeadTimeDays: 5,
    lastRestockDate: "2025-12-27",
    avgDailyUsage: 78.6,
  },
  {
    id: "ING09",
    name: "Cup 14oz",
    category: IngredientCategory.PACKAGING,
    unit: IngredientUnit.PCS,
    unitCost: 650,
    physicalStock: 472,
    reservedStock: 11,
    reorderPoint: 546,
    shelfLifeDays: 365,
    supplierLeadTimeDays: 3,
    lastRestockDate: "2025-12-29",
    avgDailyUsage: 118.7,
  },
  {
    id: "ING10",
    name: "Botol 500ml",
    category: IngredientCategory.PACKAGING,
    unit: IngredientUnit.PCS,
    unitCost: 1500,
    physicalStock: 61,
    reservedStock: 1,
    reorderPoint: 50,
    shelfLifeDays: 365,
    supplierLeadTimeDays: 3,
    lastRestockDate: "2025-12-27",
    avgDailyUsage: 10.6,
  },
];

export const BASELINE_MENUS: BaselineMenu[] = [
  {
    id: "MN01",
    name: "Kopi Susu Beska",
    category: "Signature Coffee",
    unitPrice: 24000,
    description: "Espresso blend Beska dipadukan susu UHT dan SKM gurih khas outlet.",
    imageUrl: "https://images.unsplash.com/photo-1541167760496-1628856ab772?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN02",
    name: "Kopi Beska Aren",
    category: "Signature Coffee",
    unitPrice: 25000,
    description: "Espresso dengan susu creamy lembut dan gula aren cair autentik.",
    imageUrl: "https://images.unsplash.com/photo-1572442388796-11668a67e53d?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN03",
    name: "Kopi Beska Creamy",
    category: "Signature Coffee",
    unitPrice: 26000,
    description: "Racikan kopi susu extra creamy dengan balance espresso dan SKM.",
    imageUrl: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN04",
    name: "Kopi Beska Keju",
    category: "Signature Coffee",
    unitPrice: 27000,
    description: "Perpaduan espresso, susu creamy, dan taburan bubuk keju gurih.",
    imageUrl: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN05",
    name: "Kopi Beska Kojo",
    category: "Signature Coffee",
    unitPrice: 27000,
    description: "Signature Palembang dengan sirup bolu kojo wangi pandan dan susu UHT.",
    imageUrl: "https://images.unsplash.com/photo-1485808191679-5f86510681a2?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN06",
    name: "Spanish Latte",
    category: "Classic Coffee",
    unitPrice: 28000,
    description: "Double espresso 24gr berpadu susu creamy dan SKM manis seimbang.",
    imageUrl: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN07",
    name: "Americano Ice",
    category: "Classic Coffee",
    unitPrice: 21000,
    description: "Espresso murni Beska Blend disajikan dingin menyegarkan.",
    imageUrl: "https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN08",
    name: "Arenicano",
    category: "Classic Coffee",
    unitPrice: 21000,
    description: "Americano dingin dengan sentuhan manis alami gula aren cair.",
    imageUrl: "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN09",
    name: "Matcha Kopi",
    category: "Non-Coffee",
    unitPrice: 26000,
    description: "Dirty matcha latte memadukan bubuk matcha grade tinggi dan espresso.",
    imageUrl: "https://images.unsplash.com/photo-1536256263959-770b48d82b0a?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
  {
    id: "MN10",
    name: "Kopi Susu Beska 500ml",
    category: "Signature Coffee",
    unitPrice: 50000,
    description: "Kemasan botol 500ml praktis untuk sharing atau stok kopi harian.",
    imageUrl: "https://images.unsplash.com/photo-1559056199-641a0ac8b55e?q=80&w=600&auto=format&fit=crop",
    isActive: true,
  },
];

export const BASELINE_RECIPES: BaselineRecipe[] = [
  { id: "RCP001", menuId: "MN01", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP002", menuId: "MN01", ingredientId: "ING02", qtyRequired: 120, unit: IngredientUnit.ML },
  { id: "RCP003", menuId: "MN01", ingredientId: "ING05", qtyRequired: 15, unit: IngredientUnit.ML },
  { id: "RCP004", menuId: "MN01", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP005", menuId: "MN02", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP006", menuId: "MN02", ingredientId: "ING03", qtyRequired: 120, unit: IngredientUnit.ML },
  { id: "RCP007", menuId: "MN02", ingredientId: "ING04", qtyRequired: 20, unit: IngredientUnit.ML },
  { id: "RCP008", menuId: "MN02", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP009", menuId: "MN03", ingredientId: "ING01", qtyRequired: 12, unit: IngredientUnit.GRAM },
  { id: "RCP010", menuId: "MN03", ingredientId: "ING03", qtyRequired: 140, unit: IngredientUnit.ML },
  { id: "RCP011", menuId: "MN03", ingredientId: "ING05", qtyRequired: 10, unit: IngredientUnit.ML },
  { id: "RCP012", menuId: "MN03", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP013", menuId: "MN04", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP014", menuId: "MN04", ingredientId: "ING03", qtyRequired: 120, unit: IngredientUnit.ML },
  { id: "RCP015", menuId: "MN04", ingredientId: "ING07", qtyRequired: 15, unit: IngredientUnit.GRAM },
  { id: "RCP016", menuId: "MN04", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP017", menuId: "MN05", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP018", menuId: "MN05", ingredientId: "ING02", qtyRequired: 120, unit: IngredientUnit.ML },
  { id: "RCP019", menuId: "MN05", ingredientId: "ING06", qtyRequired: 25, unit: IngredientUnit.ML },
  { id: "RCP020", menuId: "MN05", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP021", menuId: "MN06", ingredientId: "ING01", qtyRequired: 24, unit: IngredientUnit.GRAM },
  { id: "RCP022", menuId: "MN06", ingredientId: "ING03", qtyRequired: 110, unit: IngredientUnit.ML },
  { id: "RCP023", menuId: "MN06", ingredientId: "ING05", qtyRequired: 20, unit: IngredientUnit.ML },
  { id: "RCP024", menuId: "MN06", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP025", menuId: "MN07", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP026", menuId: "MN07", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP027", menuId: "MN08", ingredientId: "ING01", qtyRequired: 18, unit: IngredientUnit.GRAM },
  { id: "RCP028", menuId: "MN08", ingredientId: "ING04", qtyRequired: 20, unit: IngredientUnit.ML },
  { id: "RCP029", menuId: "MN08", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP030", menuId: "MN09", ingredientId: "ING01", qtyRequired: 12, unit: IngredientUnit.GRAM },
  { id: "RCP031", menuId: "MN09", ingredientId: "ING02", qtyRequired: 120, unit: IngredientUnit.ML },
  { id: "RCP032", menuId: "MN09", ingredientId: "ING08", qtyRequired: 10, unit: IngredientUnit.GRAM },
  { id: "RCP033", menuId: "MN09", ingredientId: "ING09", qtyRequired: 1, unit: IngredientUnit.PCS },
  { id: "RCP034", menuId: "MN10", ingredientId: "ING01", qtyRequired: 45, unit: IngredientUnit.GRAM },
  { id: "RCP035", menuId: "MN10", ingredientId: "ING02", qtyRequired: 300, unit: IngredientUnit.ML },
  { id: "RCP036", menuId: "MN10", ingredientId: "ING05", qtyRequired: 40, unit: IngredientUnit.ML },
  { id: "RCP037", menuId: "MN10", ingredientId: "ING10", qtyRequired: 1, unit: IngredientUnit.PCS },
];

export const BASELINE_DAILY_USAGE_BY_INGREDIENT: Record<string, number> = Object.fromEntries(
  BASELINE_INGREDIENTS.map((ing) => [ing.id, ing.avgDailyUsage])
);

export function toPrismaIngredientUnit(unit: string): IngredientUnit {
  const lower = unit.trim().toLowerCase();
  if (lower === "gram" || lower === "gr" || lower === "g") return IngredientUnit.GRAM;
  if (lower === "ml" || lower === "mililiter") return IngredientUnit.ML;
  if (
    lower === "pcs" ||
    lower === "piece" ||
    lower === "buah" ||
    lower === "cup" ||
    lower === "botol"
  ) {
    return IngredientUnit.PCS;
  }
  throw new Error(`Satuan bahan tidak didukung: "${unit}". Gunakan gr, ml, atau pcs.`);
}

export function fromPrismaIngredientUnit(unit: IngredientUnit): "gr" | "ml" | "pcs" {
  switch (unit) {
    case IngredientUnit.GRAM:
      return "gr";
    case IngredientUnit.ML:
      return "ml";
    default:
      return "pcs";
  }
}
