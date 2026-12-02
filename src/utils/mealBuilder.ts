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

export function createPlateItemFromFood(food: FoodItem, quantity = 1): PlateItem {
  return {
    id: `food_${food.id}`,
    foodId: food.id,
    name: food.name,
    group: food.group,
    unitSingular: food.unitSingular,
    unitPlural: food.unitPlural,
    quantity: roundToHalf(Math.max(0.5, quantity)),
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
    const updatedQty = roundToHalf(item.quantity + delta);
    if (updatedQty <= 0) {
      // Reaching 0 removes the item from the plate
      continue;
    }
    next.push({ ...item, quantity: updatedQty });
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
 * Used in "Comeu algo fora do plano?": adds each selected food with 1 unit (no auto-assembly).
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
      next.push(createPlateItemFromFood(food, 1));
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

/**
 * Automatically builds a balanced plate in household measures (0.5 / 1 increments, never weight)
 * without exceeding the meal target calorie budget whenever feasible.
 */
export function assembleMealPlate(
  selectedFoods: FoodItem[],
  mealTargetKcal: number,
  variationSeed = 0
): PlateItem[] {
  if (selectedFoods.length === 0) return [];

  const target = Math.max(150, Math.round(mealTargetKcal));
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

  // 1. Always select at most ONE beverage if any beverage was checked
  const pickedDrink = pickBySeed(byGroup.bebidas, variationSeed);
  const sugar = byGroup.saladas.find((f) => f.id === 'acucar');
  if (pickedDrink) {
    const drinkQty = 1;
    chosen.push(createPlateItemFromFood(pickedDrink, drinkQty));
    remainingBudget -= pickedDrink.kcalPerUnit * drinkQty;
    if (
      sugar &&
      (pickedDrink.id === 'cafe_com_leite' || pickedDrink.id === 'cha') &&
      remainingBudget >= sugar.kcalPerUnit + 80
    ) {
      chosen.push(createPlateItemFromFood(sugar, 1));
      remainingBudget -= sugar.kcalPerUnit;
    }
  }

  // 2. Include raw salad if marked (low calorie, high volume)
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
    const minQty = mainDish.defaultMinQty ?? 1;
    const maxQty = mainDish.defaultMaxQty ?? 2.5;
    let qty = minQty;
    if (mainDish.kcalPerUnit > 0) {
      const ideal = Math.floor((Math.max(100, remainingBudget) / mainDish.kcalPerUnit) * 2) / 2;
      qty = Math.max(0.5, Math.min(maxQty, ideal || minQty));
    }
    chosen.unshift(createPlateItemFromFood(mainDish, qty));
    remainingBudget -= mainDish.kcalPerUnit * qty;

    // Optional fruit dessert if selected and budget allows
    const fruit = pickBySeed(byGroup.frutas, variationSeed);
    if (fruit && remainingBudget >= fruit.kcalPerUnit) {
      chosen.push(createPlateItemFromFood(fruit, 1));
    }
    return chosen;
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
    candidates.push({ food: feijao, weight: 0.2 });
  }
  // Add breads/cakes if no lunch base, or if only bread/fruit/protein (e.g. breakfast eggs + bread)
  if (mainBread && (!mainCarb || byGroup.bases.length === 0)) {
    candidates.push({ food: mainBread, weight: mainProtein ? 0.35 : 0.6 });
    if (butter && mainBread.id !== 'pao_frances_com_manteiga') {
      candidates.push({ food: butter, weight: 0.1 });
    }
  }
  if (mainFruit && (!hasLunchBase || candidates.length <= 2)) {
    candidates.push({ food: mainFruit, weight: candidates.length === 0 ? 1 : 0.22 });
  }

  // Fallback if user only selected olive oil/butter or an extra food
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
    const maxQty = entry.food.defaultMaxQty ?? 4;
    let qty = 1;
    if (entry.food.kcalPerUnit > 0) {
      const ideal = Math.floor((slotBudget / entry.food.kcalPerUnit) * 2) / 2;
      qty = Math.max(0.5, Math.min(maxQty, ideal));
    }
    builtMains.push(createPlateItemFromFood(entry.food, qty));
  }

  const combined = [...builtMains, ...chosen];

  // Trim gently if total still exceeds target (e.g., high-kcal items like parmegiana + sides)
  let guard = 0;
  while (computePlateTotals(combined).totalKcal > target && guard < 20) {
    guard++;
    // Reduce highest-calorie reducible item by 0.5
    let bestIdx = -1;
    let bestKcal = -1;
    for (let i = 0; i < combined.length; i++) {
      const item = combined[i];
      if (item.group === 'bebidas' || item.foodId === 'salada_crua') continue;
      if (item.quantity > 0.5) {
        const contribution = item.kcalPerUnit * item.quantity;
        if (contribution > bestKcal) {
          bestKcal = contribution;
          bestIdx = i;
        }
      }
    }
    if (bestIdx === -1) break;
    combined[bestIdx] = {
      ...combined[bestIdx],
      quantity: roundToHalf(combined[bestIdx].quantity - 0.5),
    };
  }

  return combined;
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
