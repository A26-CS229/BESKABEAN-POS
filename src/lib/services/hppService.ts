export interface HppRecipeInput {
  ingredientId: string;
  qtyRequired: number;
}

export interface HppIngredientCost {
  id: string;
  name?: string;
  unit?: string;
  unitCost: number;
}

export interface HppBreakdownItem {
  ingredientId: string;
  ingredientName: string;
  unit: string;
  qtyRequired: number;
  unitCost: number;
  lineCost: number;
  sharePct: number;
}

export interface MenuHppResult {
  hppPerUnit: number;
  grossMargin: number;
  marginPct: number;
  breakdown: HppBreakdownItem[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Single source of truth for calculating HPP per unit of a menu recipe.
 */
export function calculateMenuHpp(
  recipe: HppRecipeInput[],
  ingredientCostMap: Map<string, HppIngredientCost>
): number {
  let total = 0;
  for (const item of recipe) {
    const ing = ingredientCostMap.get(item.ingredientId);
    if (!ing) continue;
    total += item.qtyRequired * ing.unitCost;
  }
  return round2(total);
}

export function calculateMenuHppWithMargin(
  unitPrice: number,
  recipe: HppRecipeInput[],
  ingredientCostMap: Map<string, HppIngredientCost>
): MenuHppResult {
  let rawTotal = 0;
  const rawLines = recipe.map((item) => {
    const ing = ingredientCostMap.get(item.ingredientId);
    const unitCost = ing?.unitCost ?? 0;
    const rawLineCost = item.qtyRequired * unitCost;
    rawTotal += rawLineCost;
    const lineCost = round2(rawLineCost);
    return {
      ingredientId: item.ingredientId,
      ingredientName: ing?.name ?? item.ingredientId,
      unit: ing?.unit ?? "",
      qtyRequired: item.qtyRequired,
      unitCost,
      lineCost,
    };
  });

  // Round once at total so `hppPerUnit` always matches `calculateMenuHpp`
  const hppPerUnit = round2(rawTotal);
  const grossMargin = round2(unitPrice - hppPerUnit);
  const marginPct = unitPrice > 0 ? round2((grossMargin / unitPrice) * 100) : 0;

  const breakdown: HppBreakdownItem[] = rawLines.map((line) => ({
    ...line,
    sharePct: hppPerUnit > 0 ? round2((line.lineCost / hppPerUnit) * 100) : 0,
  }));

  return {
    hppPerUnit,
    grossMargin,
    marginPct,
    breakdown,
  };
}
