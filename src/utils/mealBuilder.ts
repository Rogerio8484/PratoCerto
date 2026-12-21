import type { FoodItem, MealLog, PlateItem } from '../types';

export interface PlateTotals {
  totalKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  freeKcal: number;
}

export function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

export function roundQuantityPrecision(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Parses a user-typed quantity string supporting both comma and dot decimals (e.g. "0,5", "0,3", "1.5", "2").
 * Returns null if the input is not a valid finite non-negative number.
 */
export function parseQuantityInput(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized || !/^\d*\.?\d+$/.test(normalized)) {
    return null;
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return null;
  }
  return roundQuantityPrecision(parsed);
}

export function computePlateTotals(plate: PlateItem[]): PlateTotals {
  let totalKcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let freeKcal = 0;

  for (const item of plate) {
    const qty = Math.max(0, item.quantity);
    const itemKcal = item.kcalPerUnit * qty;
    totalKcal += itemKcal;
    if (item.isFree) {
      freeKcal += itemKcal;
    } else {
      proteinG += item.proteinPerUnit * qty;
      carbsG += item.carbsPerUnit * qty;
      fatG += item.fatPerUnit * qty;
    }
  }

  return {
    totalKcal: Math.round(totalKcal),
    proteinG: Number(proteinG.toFixed(1)),
    carbsG: Number(carbsG.toFixed(1)),
    fatG: Number(fatG.toFixed(1)),
    freeKcal: Math.round(freeKcal),
  };
}

export function roundToTenGrams(value: number): number {
  return Math.round(value / 10) * 10;
}

export function isGramPlateItem(item: Pick<PlateItem, 'unitSingular'>): boolean {
  return item.unitSingular === 'g';
}

export function createPlateItemFromFood(food: FoodItem, quantity?: number): PlateItem {
  const isGrams = food.unitSingular === 'g';
  const resolvedQty = isGrams
    ? Math.max(10, Math.round(quantity ?? 100))
    : Math.max(0.1, roundQuantityPrecision(quantity ?? 1));

  return {
    id: `food_${food.id}`,
    foodId: food.id,
    name: food.name,
    group: food.group,
    unitSingular: food.unitSingular,
    unitPlural: food.unitPlural,
    quantity: resolvedQty,
    kcalPerUnit: food.kcalPerUnit,
    proteinPerUnit: food.proteinPerUnit,
    carbsPerUnit: food.carbsPerUnit,
    fatPerUnit: food.fatPerUnit,
    isFree: false,
  };
}

export function adjustPlateItemQuantity(
  plate: PlateItem[],
  itemId: string,
  delta: number
): PlateItem[] {
  const next: PlateItem[] = [];
  for (const item of plate) {
    if (item.id !== itemId) {
      next.push(item);
      continue;
    }
    const maxQty = isGramPlateItem(item) ? 2000 : 50;
    const updatedQty = isGramPlateItem(item)
      ? Math.min(maxQty, Math.round(item.quantity + delta))
      : Math.min(maxQty, roundQuantityPrecision(item.quantity + delta));
    if (updatedQty <= 0) {
      // Reaching 0 removes the item from the plate
      continue;
    }
    next.push({ ...item, quantity: updatedQty });
  }
  return next;
}

/**
 * Sets an item's quantity directly (used when the user clicks the number and types an integer or decimal like 0,5 or 0,3).
 * Setting 0 removes the item from the plate.
 */
export function setPlateItemQuantity(
  plate: PlateItem[],
  itemId: string,
  quantity: number
): PlateItem[] {
  if (!Number.isFinite(quantity) || quantity < 0) return plate;
  const next: PlateItem[] = [];
  for (const item of plate) {
    if (item.id !== itemId) {
      next.push(item);
      continue;
    }
    const maxQty = isGramPlateItem(item) ? 2000 : 50;
    const clamped = isGramPlateItem(item)
      ? Math.min(maxQty, Math.round(quantity))
      : Math.min(maxQty, roundQuantityPrecision(quantity));
    if (clamped <= 0) {
      continue;
    }
    next.push({ ...item, quantity: clamped });
  }
  return next;
}

export function addFreeFoodToPlate(
  plate: PlateItem[],
  name: string,
  calories: number,
  customId?: string
): PlateItem[] {
  const trimmedName = name.trim();
  const safeCalories = Math.max(0, Math.round(calories));
  if (!trimmedName || safeCalories <= 0) {
    return plate;
  }

  const newItem: PlateItem = {
    id: customId ?? `free_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: trimmedName,
    unitSingular: 'porção',
    unitPlural: 'porções',
    quantity: 1,
    kcalPerUnit: safeCalories,
    proteinPerUnit: 0,
    carbsPerUnit: 0,
    fatPerUnit: 0,
    isFree: true,
  };
  return [...plate, newItem];
}

/**
 * Used in "Comeu algo fora do plano?": adds each selected food with 1 unit (or 100g for gram items).
 * Preserves existing items already on the plate.
 */
export function addManualFoodsToPlate(
  currentPlate: PlateItem[],
  selectedFoods: FoodItem[]
): PlateItem[] {
  const existingIds = new Set(currentPlate.map((p) => p.foodId).filter(Boolean));
  const next = [...currentPlate];
  for (const food of selectedFoods) {
    if (!existingIds.has(food.id)) {
      next.push(createPlateItemFromFood(food));
      existingIds.add(food.id);
    }
  }
  return next;
}

function pickBySeed<T>(items: T[], seed: number): T | undefined {
  if (items.length === 0) return undefined;
  const idx = Math.abs(seed) % items.length;
  return items[idx];
}

function getIntegerBounds(food: FoodItem): { minQty: number; maxQty: number; step: number } {
  if (food.unitSingular === 'g') {
    return {
      minQty: Math.max(50, Math.round((food.defaultMinQty ?? 50) / 10) * 10),
      maxQty: Math.max(100, Math.round((food.defaultMaxQty ?? 250) / 10) * 10),
      step: 10,
    };
  }
  const minQty = Math.max(1, Math.round(food.defaultMinQty ?? 1));
  const maxQty = Math.max(minQty, Math.round(food.defaultMaxQty ?? 6));
  return { minQty, maxQty, step: 1 };
}

function computeIntegerPortionForBudget(food: FoodItem, slotBudget: number): number {
  const { minQty, maxQty, step } = getIntegerBounds(food);
  if (food.kcalPerUnit <= 0) return minQty;
  if (food.unitSingular === 'g') {
    const ideal = Math.round(slotBudget / food.kcalPerUnit / step) * step;
    return Math.max(minQty, Math.min(maxQty, ideal || minQty));
  }
  const ideal = Math.round(slotBudget / food.kcalPerUnit);
  return Math.max(minQty, Math.min(maxQty, ideal || 1));
}

function getFoodProportionalWeight(food: FoodItem): number {
  if (food.id === 'feijao' || food.id === 'feijao_com_calabresa_e_paio') {
    return 0.22;
  }
  switch (food.group) {
    case 'pratos_completos':
      return 0.5;
    case 'carnes_peixes_ovos':
      return 0.42;
    case 'paes_biscoitos_bolos':
      return 0.3;
    case 'arroz_feijao_massas':
      return 0.3;
    case 'frutas':
      return 0.18;
    case 'salada_azeite_manteiga':
      return 0.1;
    case 'bebidas':
      return 0.12;
    default:
      return 0.25;
  }
}

function balanceIntegerPlateToTarget(
  items: PlateItem[],
  foodsById: Map<string, FoodItem>,
  targetBudgetsById: Map<string, number>,
  target: number
): PlateItem[] {
  const combined = items.map((item) => ({ ...item }));

  // 1. Trim down highest-calorie variable items in whole steps if over target
  let guard = 0;
  while (computePlateTotals(combined).totalKcal > target && guard < 40) {
    guard++;
    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < combined.length; i++) {
      const item = combined[i];
      if (item.group === 'bebidas' || item.foodId === 'salada_crua') continue;
      const minFloor = isGramPlateItem(item) ? 50 : 1;
      if (item.quantity > minFloor) {
        const contribution = item.kcalPerUnit * item.quantity;
        const desired = item.foodId ? (targetBudgetsById.get(item.foodId) ?? contribution) : contribution;
        // Prefer trimming items that are most above their proportional budget
        const excessRatio = desired > 0 ? (contribution - desired) / desired : 0;
        const score = excessRatio * 1000 + contribution;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) break;
    const targetItem = combined[bestIdx];
    const step = isGramPlateItem(targetItem) ? 10 : 1;
    const minFloor = isGramPlateItem(targetItem) ? 50 : 1;
    combined[bestIdx] = {
      ...targetItem,
      quantity: Math.max(minFloor, Math.round(targetItem.quantity - step)),
    };
  }

  // 2. Proportionally top up variable items in whole steps when comfortably below target
  guard = 0;
  while (guard < 30) {
    guard++;
    const currentKcal = computePlateTotals(combined).totalKcal;
    const remaining = target - currentKcal;
    if (remaining < 30) break;

    let bestIdx = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < combined.length; i++) {
      const item = combined[i];
      if (
        item.group === 'bebidas' ||
        item.foodId === 'salada_crua' ||
        item.foodId === 'azeite_oliva' ||
        item.foodId === 'manteiga' ||
        item.foodId === 'acucar'
      ) {
        continue;
      }
      const food = item.foodId ? foodsById.get(item.foodId) : undefined;
      if (!food) continue;
      const { maxQty, step } = getIntegerBounds(food);
      if (item.quantity + step > maxQty) continue;

      const addedKcal = item.kcalPerUnit * step;
      if (addedKcal <= 0 || addedKcal > remaining + 25) continue;

      const desired = targetBudgetsById.get(food.id) ?? addedKcal;
      const afterKcal = item.kcalPerUnit * (item.quantity + step);
      // Prefer items that stay closest to their proportional share
      const fitScore = desired - Math.abs(desired - afterKcal) - (afterKcal > target ? 500 : 0);
      if (fitScore > bestScore) {
        bestScore = fitScore;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    const targetItem = combined[bestIdx];
    const step = isGramPlateItem(targetItem) ? 10 : 1;
    combined[bestIdx] = {
      ...targetItem,
      quantity: Math.round(targetItem.quantity + step),
    };
  }

  return combined;
}

/**
 * Automatically builds a balanced plate in whole integer household measures (or multiples of 10g for gram items)
 * proportional to the meal target calorie budget.
 */
export function assembleMealPlate(
  selectedFoods: FoodItem[],
  mealTargetKcal: number,
  variationSeed = 0
): PlateItem[] {
  if (selectedFoods.length === 0) return [];

  const target = Math.max(150, Math.round(mealTargetKcal));
  const foodsById = new Map(selectedFoods.map((f) => [f.id, f]));
  const targetBudgetsById = new Map<string, number>();

  const byGroup = {
    pratos: selectedFoods.filter((f) => f.group === 'pratos_completos'),
    proteinas: selectedFoods.filter((f) => f.group === 'carnes_peixes_ovos'),
    bases: selectedFoods.filter((f) => f.group === 'arroz_feijao_massas'),
    paes: selectedFoods.filter((f) => f.group === 'paes_biscoitos_bolos'),
    frutas: selectedFoods.filter((f) => f.group === 'frutas'),
    saladas: selectedFoods.filter((f) => f.group === 'salada_azeite_manteiga'),
    bebidas: selectedFoods.filter((f) => f.group === 'bebidas'),
  };

  const chosen: PlateItem[] = [];
  let remainingBudget = target;

  // 1. Select at most ONE beverage if any beverage was checked
  const pickedDrink = pickBySeed(byGroup.bebidas, variationSeed);
  const sugar = byGroup.saladas.find((f) => f.id === 'acucar');
  if (pickedDrink) {
    const drinkQty = 1;
    chosen.push(createPlateItemFromFood(pickedDrink, drinkQty));
    remainingBudget -= pickedDrink.kcalPerUnit * drinkQty;
    if (
      sugar &&
      (pickedDrink.id === 'cafe_com_leite' ||
        pickedDrink.id === 'cha' ||
        pickedDrink.id === 'leite_em_po_200ml') &&
      remainingBudget >= sugar.kcalPerUnit + 80
    ) {
      chosen.push(createPlateItemFromFood(sugar, 1));
      remainingBudget -= sugar.kcalPerUnit;
    }
  }

  // 2. Include raw salad if marked
  const rawSalad = byGroup.saladas.find((f) => f.id === 'salada_crua');
  const oliveOil = byGroup.saladas.find((f) => f.id === 'azeite_oliva');
  const butter = byGroup.saladas.find((f) => f.id === 'manteiga');

  if (rawSalad) {
    chosen.push(createPlateItemFromFood(rawSalad, 1));
    remainingBudget -= rawSalad.kcalPerUnit;
    if (oliveOil && remainingBudget >= oliveOil.kcalPerUnit + 120) {
      chosen.push(createPlateItemFromFood(oliveOil, 1));
      remainingBudget -= oliveOil.kcalPerUnit;
    }
  }

  // 3. Complete dish takes precedence as the main meal when selected
  if (byGroup.pratos.length > 0) {
    const mainDish = pickBySeed(byGroup.pratos, variationSeed)!;
    const budget = Math.max(100, remainingBudget);
    targetBudgetsById.set(mainDish.id, budget);
    const qty = computeIntegerPortionForBudget(mainDish, budget);
    chosen.unshift(createPlateItemFromFood(mainDish, qty));
    remainingBudget -= mainDish.kcalPerUnit * qty;

    const fruit = pickBySeed(byGroup.frutas, variationSeed);
    if (fruit && remainingBudget >= fruit.kcalPerUnit) {
      chosen.push(createPlateItemFromFood(fruit, 1));
    }
    return balanceIntegerPlateToTarget(chosen, foodsById, targetBudgetsById, target);
  }

  // 4. Otherwise compose Protein + Carb/Side (or Breakfast/Snack items)
  const mainProtein = pickBySeed(byGroup.proteinas, variationSeed);
  const beanOptions = byGroup.bases.filter(
    (f) => f.id === 'feijao' || f.id === 'feijao_com_calabresa_e_paio'
  );
  const feijao = pickBySeed(beanOptions, variationSeed);
  const nonFeijaoBases = byGroup.bases.filter(
    (f) => f.id !== 'feijao' && f.id !== 'feijao_com_calabresa_e_paio'
  );
  const mainCarb =
    pickBySeed(nonFeijaoBases, variationSeed) ??
    (feijao && byGroup.paes.length === 0 ? feijao : undefined);
  const mainBread = pickBySeed(byGroup.paes, variationSeed);
  const mainFruit = pickBySeed(byGroup.frutas, variationSeed);

  const hasLunchBase = Boolean(mainProtein || mainCarb || feijao);
  const candidates: Array<{ food: FoodItem; weight: number }> = [];

  if (mainProtein) {
    candidates.push({ food: mainProtein, weight: 0.48 });
  }
  if (mainCarb && mainCarb !== feijao) {
    candidates.push({ food: mainCarb, weight: feijao ? 0.28 : 0.36 });
  }
  if (feijao) {
    candidates.push({ food: feijao, weight: 0.22 });
  }
  if (mainBread && (!mainCarb || byGroup.bases.length === 0)) {
    candidates.push({ food: mainBread, weight: mainProtein ? 0.35 : 0.6 });
    if (butter && mainBread.id !== 'pao_frances_com_manteiga') {
      candidates.push({ food: butter, weight: 0.1 });
    }
  }
  if (mainFruit && (!hasLunchBase || candidates.length <= 3)) {
    candidates.push({ food: mainFruit, weight: candidates.length === 0 ? 1 : 0.2 });
  }

  if (candidates.length === 0) {
    const remainingSelected = selectedFoods.filter(
      (f) => !chosen.some((c) => c.foodId === f.id)
    );
    const fallback = pickBySeed(remainingSelected, variationSeed);
    if (fallback) {
      candidates.push({ food: fallback, weight: 1 });
    }
  }

  const totalWeight = candidates.reduce((acc, c) => acc + c.weight, 0) || 1;
  const availableForMains = Math.max(80, remainingBudget);

  const builtMains: PlateItem[] = [];
  for (const entry of candidates) {
    const slotBudget = availableForMains * (entry.weight / totalWeight);
    targetBudgetsById.set(entry.food.id, slotBudget);
    const qty = computeIntegerPortionForBudget(entry.food, slotBudget);
    builtMains.push(createPlateItemFromFood(entry.food, qty));
  }

  return balanceIntegerPlateToTarget([...builtMains, ...chosen], foodsById, targetBudgetsById, target);
}

/**
 * Builds a pre-assembled plate including EVERY selected food (never drops any item),
 * sizing whole integer quantities proportionally to the meal calorie target.
 */
export function assemblePlateWithAllSelected(
  selectedFoods: FoodItem[],
  mealTargetKcal: number
): PlateItem[] {
  if (selectedFoods.length === 0) return [];

  const target = Math.max(150, Math.round(mealTargetKcal));
  const foodsById = new Map(selectedFoods.map((f) => [f.id, f]));
  const targetBudgetsById = new Map<string, number>();

  const fixedItems: PlateItem[] = [];
  const variableFoods: Array<{ food: FoodItem; weight: number }> = [];
  let remainingBudget = target;

  for (const food of selectedFoods) {
    const isFixedHelper =
      food.group === 'bebidas' ||
      food.id === 'salada_crua' ||
      food.id === 'azeite_oliva' ||
      food.id === 'manteiga' ||
      food.id === 'acucar';

    if (isFixedHelper && selectedFoods.length > 1) {
      const item = createPlateItemFromFood(food, 1);
      fixedItems.push(item);
      remainingBudget -= item.kcalPerUnit * item.quantity;
    } else {
      variableFoods.push({
        food,
        weight: getFoodProportionalWeight(food),
      });
    }
  }

  const totalWeight = variableFoods.reduce((acc, entry) => acc + entry.weight, 0) || 1;
  const availableBudget = Math.max(80, remainingBudget);

  const builtVariable: PlateItem[] = variableFoods.map(({ food, weight }) => {
    const slotBudget = availableBudget * (weight / totalWeight);
    targetBudgetsById.set(food.id, slotBudget);
    const qty = computeIntegerPortionForBudget(food, slotBudget);
    return createPlateItemFromFood(food, qty);
  });

  // Preserve original selection order so every chosen food appears cleanly where expected
  const byFoodId = new Map<string, PlateItem>();
  for (const item of [...builtVariable, ...fixedItems]) {
    if (item.foodId) byFoodId.set(item.foodId, item);
  }
  const ordered = selectedFoods
    .map((f) => byFoodId.get(f.id))
    .filter((item): item is PlateItem => Boolean(item));

  return balanceIntegerPlateToTarget(ordered, foodsById, targetBudgetsById, target);
}

/**
 * Legacy support: meals saved without itemized breakdown become a single editable free-food item.
 */
export function normalizeLegacyMealItems(meal: MealLog): PlateItem[] {
  if (meal.items && meal.items.length > 0) {
    return meal.items;
  }
  if (meal.totalKcal > 0) {
    return [
      {
        id: `legacy_${meal.id}`,
        name: `${meal.label} (registro anterior)`,
        unitSingular: 'porção',
        unitPlural: 'porções',
        quantity: 1,
        kcalPerUnit: Math.round(meal.totalKcal),
        proteinPerUnit: 0,
        carbsPerUnit: 0,
        fatPerUnit: 0,
        isFree: true,
      },
    ];
  }
  return [];
}
