import type {
  CoffeeModifier,
  IceModifier,
  IngredientCategory,
  MilkModifier,
  OrderItemModifiers,
  RecipeItem,
  SweetnessModifier,
} from '@/types';

export type ModifierGroupKey = 'sweetness' | 'coffee' | 'milk' | 'ice';
export type ModifierIngredientRole = 'sweetener' | 'coffee' | 'milk' | 'other';

export interface ModifierIngredientMeta {
  id: string;
  name: string;
  category: IngredientCategory;
  unit: 'gr' | 'ml' | 'pcs';
}

export interface ModifierMenuInput {
  id?: string;
  name: string;
  category: string;
  recipe: RecipeItem[];
}

export interface ModifierOptionDefinition<TValue extends string = string> {
  value: TValue;
  label: string;
  shortLabel: string;
  multiplier: number;
  priceDelta: number;
}

export interface ModifierOptionSpec<TValue extends string = string>
  extends ModifierOptionDefinition<TValue> {
  targetAmount: number | null;
  unit: 'gr' | 'ml' | 'pcs' | null;
}

export interface ModifierGroupSpec {
  key: ModifierGroupKey;
  label: string;
  ingredientNames: string[];
  baseAmount: number | null;
  unit: 'gr' | 'ml' | 'pcs' | null;
  options: ModifierOptionSpec[];
}

export const SWEETNESS_OPTIONS: readonly ModifierOptionDefinition<SweetnessModifier>[] = [
  { value: 'normal', label: 'Normal (100%)', shortLabel: 'Normal', multiplier: 1.0, priceDelta: 0 },
  { value: 'half', label: 'Half (50%)', shortLabel: 'Half Sugar 50%', multiplier: 0.5, priceDelta: 0 },
  { value: 'less', label: 'Less Sugar (25%)', shortLabel: 'Less Sugar 25%', multiplier: 0.25, priceDelta: 0 },
  { value: 'none', label: 'No Sugar (0%)', shortLabel: 'No Sugar 0%', multiplier: 0, priceDelta: 0 },
  { value: 'extra', label: 'Extra (125%)', shortLabel: 'Extra Sugar 125%', multiplier: 1.25, priceDelta: 2000 },
] as const;

export const COFFEE_OPTIONS: readonly ModifierOptionDefinition<CoffeeModifier>[] = [
  { value: 'normal', label: 'Normal (100%)', shortLabel: 'Normal', multiplier: 1.0, priceDelta: 0 },
  { value: 'light', label: 'Light (75%)', shortLabel: 'Light Coffee 75%', multiplier: 0.75, priceDelta: 0 },
  { value: 'extra_shot', label: 'Extra Shot (+50%)', shortLabel: 'Extra Shot +50%', multiplier: 1.5, priceDelta: 5000 },
] as const;

export const MILK_OPTIONS: readonly ModifierOptionDefinition<MilkModifier>[] = [
  { value: 'normal', label: 'Normal (100%)', shortLabel: 'Normal', multiplier: 1.0, priceDelta: 0 },
  { value: 'less', label: 'Less (75%)', shortLabel: 'Less Milk 75%', multiplier: 0.75, priceDelta: 0 },
  { value: 'extra', label: 'Extra (125%)', shortLabel: 'Extra Milk 125%', multiplier: 1.25, priceDelta: 3000 },
] as const;

export const ICE_OPTIONS: readonly ModifierOptionDefinition<IceModifier>[] = [
  { value: 'normal', label: 'Normal Ice', shortLabel: 'Normal Ice', multiplier: 1.0, priceDelta: 0 },
  { value: 'less', label: 'Less Ice', shortLabel: 'Less Ice', multiplier: 1.0, priceDelta: 0 },
  { value: 'no_ice', label: 'No Ice', shortLabel: 'No Ice', multiplier: 1.0, priceDelta: 0 },
] as const;

const SWEETNESS_MAP = new Map<string, ModifierOptionDefinition<SweetnessModifier>>(
  SWEETNESS_OPTIONS.map((opt) => [opt.value, opt])
);
const COFFEE_MAP = new Map<string, ModifierOptionDefinition<CoffeeModifier>>(
  COFFEE_OPTIONS.map((opt) => [opt.value, opt])
);
const MILK_MAP = new Map<string, ModifierOptionDefinition<MilkModifier>>(
  MILK_OPTIONS.map((opt) => [opt.value, opt])
);
const ICE_MAP = new Map<string, ModifierOptionDefinition<IceModifier>>(
  ICE_OPTIONS.map((opt) => [opt.value, opt])
);

const SWEETENER_NAME_PATTERN = /\b(skm|gula|sirup|syrup|kental manis)\b/i;
const BOTTLED_MENU_NAME_PATTERN = /500\s*ml/i;
const BOTTLED_INGREDIENT_PATTERN = /\bbotol\b/i;

function round3(value: number): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Math.round((value + Math.sign(value) * 1e-12) * 1000) / 1000;
}

export function isDrinkMenu(category: string): boolean {
  return category !== 'Snack';
}

export function classifyModifierIngredientRole(
  ingredient?: Pick<ModifierIngredientMeta, 'name' | 'category' | 'unit'> | null
): ModifierIngredientRole {
  if (!ingredient) return 'other';
  if (
    ingredient.category === 'sweetener' ||
    ingredient.category === 'flavor' ||
    SWEETENER_NAME_PATTERN.test(ingredient.name)
  ) {
    return 'sweetener';
  }
  if (ingredient.category === 'coffee') {
    return 'coffee';
  }
  if (ingredient.category === 'dairy' && ingredient.unit === 'ml') {
    return 'milk';
  }
  return 'other';
}

function isBottledDrink(
  menu: ModifierMenuInput,
  ingredientMap: ReadonlyMap<string, ModifierIngredientMeta>
): boolean {
  if (BOTTLED_MENU_NAME_PATTERN.test(menu.name)) {
    return true;
  }
  return menu.recipe.some((r) => {
    const ing = ingredientMap.get(r.ingredientId);
    return ing ? BOTTLED_INGREDIENT_PATTERN.test(ing.name) : false;
  });
}

function buildRoleGroupSpec(
  key: 'sweetness' | 'coffee' | 'milk',
  label: string,
  options: readonly ModifierOptionDefinition[],
  matchedItems: Array<{ amount: number; meta: ModifierIngredientMeta }>
): ModifierGroupSpec {
  const uniqueUnits = new Set(matchedItems.map((item) => item.meta.unit));
  const hasUniformUnit = uniqueUnits.size === 1;
  const baseAmount = hasUniformUnit
    ? round3(matchedItems.reduce((sum, item) => sum + item.amount, 0))
    : null;
  const unit = hasUniformUnit ? (matchedItems[0]?.meta.unit ?? null) : null;
  const ingredientNames = matchedItems.map((item) => item.meta.name);

  return {
    key,
    label,
    ingredientNames,
    baseAmount,
    unit,
    options: options.map((opt) => ({
      ...opt,
      targetAmount: baseAmount !== null ? round3(baseAmount * opt.multiplier) : null,
      unit,
    })),
  };
}

export function getAvailableModifierGroups(
  menu: ModifierMenuInput,
  ingredientMap: ReadonlyMap<string, ModifierIngredientMeta>
): ModifierGroupSpec[] {
  if (!isDrinkMenu(menu.category)) {
    return [];
  }

  const sweetenerItems: Array<{ amount: number; meta: ModifierIngredientMeta }> = [];
  const coffeeItems: Array<{ amount: number; meta: ModifierIngredientMeta }> = [];
  const milkItems: Array<{ amount: number; meta: ModifierIngredientMeta }> = [];

  for (const r of menu.recipe) {
    if (r.amount <= 0) continue;
    const meta = ingredientMap.get(r.ingredientId);
    if (!meta) continue;
    const role = classifyModifierIngredientRole(meta);
    if (role === 'sweetener') {
      sweetenerItems.push({ amount: r.amount, meta });
    } else if (role === 'coffee') {
      coffeeItems.push({ amount: r.amount, meta });
    } else if (role === 'milk') {
      milkItems.push({ amount: r.amount, meta });
    }
  }

  const groups: ModifierGroupSpec[] = [];

  if (sweetenerItems.length > 0) {
    groups.push(
      buildRoleGroupSpec('sweetness', 'Tingkat Gula', SWEETNESS_OPTIONS, sweetenerItems)
    );
  }
  if (coffeeItems.length > 0) {
    groups.push(
      buildRoleGroupSpec('coffee', 'Takaran Kopi', COFFEE_OPTIONS, coffeeItems)
    );
  }
  if (milkItems.length > 0) {
    groups.push(
      buildRoleGroupSpec('milk', 'Takaran Susu', MILK_OPTIONS, milkItems)
    );
  }
  if (!isBottledDrink(menu, ingredientMap)) {
    groups.push({
      key: 'ice',
      label: 'Takaran Es',
      ingredientNames: [],
      baseAmount: null,
      unit: null,
      options: ICE_OPTIONS.map((opt) => ({
        ...opt,
        targetAmount: null,
        unit: null,
      })),
    });
  }

  return groups;
}

export function normalizeModifiers(
  modifiers?: OrderItemModifiers | null
): OrderItemModifiers | undefined {
  if (!modifiers) return undefined;

  const normalized: OrderItemModifiers = {};

  if (
    modifiers.sweetness &&
    modifiers.sweetness !== 'normal' &&
    SWEETNESS_MAP.has(modifiers.sweetness)
  ) {
    normalized.sweetness = modifiers.sweetness;
  }
  if (
    modifiers.coffee &&
    modifiers.coffee !== 'normal' &&
    COFFEE_MAP.has(modifiers.coffee)
  ) {
    normalized.coffee = modifiers.coffee;
  }
  if (
    modifiers.milk &&
    modifiers.milk !== 'normal' &&
    MILK_MAP.has(modifiers.milk)
  ) {
    normalized.milk = modifiers.milk;
  }
  if (
    modifiers.ice &&
    modifiers.ice !== 'normal' &&
    ICE_MAP.has(modifiers.ice)
  ) {
    normalized.ice = modifiers.ice;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

export function sanitizeModifiersForMenu(
  menu: ModifierMenuInput,
  ingredientMap: ReadonlyMap<string, ModifierIngredientMeta>,
  modifiers?: OrderItemModifiers | null
): OrderItemModifiers | undefined {
  const norm = normalizeModifiers(modifiers);
  if (!norm) return undefined;

  const applicableKeys = new Set(
    getAvailableModifierGroups(menu, ingredientMap).map((g) => g.key)
  );
  if (applicableKeys.size === 0) return undefined;

  const filtered: OrderItemModifiers = {};
  if (norm.sweetness && applicableKeys.has('sweetness')) {
    filtered.sweetness = norm.sweetness;
  }
  if (norm.coffee && applicableKeys.has('coffee')) {
    filtered.coffee = norm.coffee;
  }
  if (norm.milk && applicableKeys.has('milk')) {
    filtered.milk = norm.milk;
  }
  if (norm.ice && applicableKeys.has('ice')) {
    filtered.ice = norm.ice;
  }

  return Object.keys(filtered).length > 0 ? filtered : undefined;
}

export function hasNonDefaultModifiers(
  modifiers?: OrderItemModifiers | null
): boolean {
  return normalizeModifiers(modifiers) !== undefined;
}

export function buildCartLineKey(
  menuItemId: string,
  modifiers?: OrderItemModifiers | null
): string {
  const norm = normalizeModifiers(modifiers);
  if (!norm) return menuItemId;
  return `${menuItemId}|s=${norm.sweetness ?? 'normal'}|c=${norm.coffee ?? 'normal'}|m=${norm.milk ?? 'normal'}|i=${norm.ice ?? 'normal'}`;
}

export function computeModifiedRecipe(
  menu: ModifierMenuInput,
  ingredientMap: ReadonlyMap<string, ModifierIngredientMeta>,
  modifiers?: OrderItemModifiers | null
): RecipeItem[] {
  const norm = isDrinkMenu(menu.category) ? normalizeModifiers(modifiers) : undefined;
  const sweetnessMult = norm?.sweetness
    ? (SWEETNESS_MAP.get(norm.sweetness)?.multiplier ?? 1)
    : 1;
  const coffeeMult = norm?.coffee
    ? (COFFEE_MAP.get(norm.coffee)?.multiplier ?? 1)
    : 1;
  const milkMult = norm?.milk
    ? (MILK_MAP.get(norm.milk)?.multiplier ?? 1)
    : 1;

  const adjusted: RecipeItem[] = [];
  for (const item of menu.recipe) {
    let multiplier = 1;
    if (norm) {
      const meta = ingredientMap.get(item.ingredientId);
      const role = classifyModifierIngredientRole(meta);
      if (role === 'sweetener') {
        multiplier = sweetnessMult;
      } else if (role === 'coffee') {
        multiplier = coffeeMult;
      } else if (role === 'milk') {
        multiplier = milkMult;
      }
    }
    const nextAmount = round3(item.amount * multiplier);
    if (nextAmount > 0) {
      adjusted.push({
        ingredientId: item.ingredientId,
        amount: nextAmount,
      });
    }
  }
  return adjusted;
}

export function computeModifierPriceDelta(
  menu: ModifierMenuInput,
  ingredientMap: ReadonlyMap<string, ModifierIngredientMeta>,
  modifiers?: OrderItemModifiers | null
): number {
  const norm = normalizeModifiers(modifiers);
  if (!norm) return 0;

  const applicableKeys = new Set(
    getAvailableModifierGroups(menu, ingredientMap).map((g) => g.key)
  );
  if (applicableKeys.size === 0) return 0;

  let delta = 0;
  if (norm.sweetness && applicableKeys.has('sweetness')) {
    delta += SWEETNESS_MAP.get(norm.sweetness)?.priceDelta ?? 0;
  }
  if (norm.coffee && applicableKeys.has('coffee')) {
    delta += COFFEE_MAP.get(norm.coffee)?.priceDelta ?? 0;
  }
  if (norm.milk && applicableKeys.has('milk')) {
    delta += MILK_MAP.get(norm.milk)?.priceDelta ?? 0;
  }
  if (norm.ice && applicableKeys.has('ice')) {
    delta += ICE_MAP.get(norm.ice)?.priceDelta ?? 0;
  }
  return delta;
}

export function formatModifierSummary(
  modifiers?: OrderItemModifiers | null
): string {
  const norm = normalizeModifiers(modifiers);
  if (!norm) return '';

  const parts: string[] = [];
  if (norm.sweetness) {
    const opt = SWEETNESS_MAP.get(norm.sweetness);
    if (opt) parts.push(opt.shortLabel);
  }
  if (norm.coffee) {
    const opt = COFFEE_MAP.get(norm.coffee);
    if (opt) parts.push(opt.shortLabel);
  }
  if (norm.milk) {
    const opt = MILK_MAP.get(norm.milk);
    if (opt) parts.push(opt.shortLabel);
  }
  if (norm.ice) {
    const opt = ICE_MAP.get(norm.ice);
    if (opt) parts.push(opt.shortLabel);
  }
  return parts.join(', ');
}

export function formatOrderItemDisplayName(
  menuName: string,
  modifiers?: OrderItemModifiers | null,
  maxLength = 100
): string {
  const summary = formatModifierSummary(modifiers);
  if (!summary) {
    return menuName.slice(0, maxLength);
  }
  const full = `${menuName} (${summary})`;
  if (full.length <= maxLength) {
    return full;
  }
  if (maxLength <= 4) {
    return full.slice(0, maxLength);
  }
  const openParenIndex = menuName.length + 1; // index of '(' in `${menuName} (${summary})`
  const prefix = full.slice(0, maxLength - 4);
  if (openParenIndex < prefix.length) {
    return `${prefix}...)`;
  }
  return `${full.slice(0, maxLength - 3)}...`;
}
