export type FoodGroupId =
  | 'carnes_peixes_ovos'
  | 'pratos_completos'
  | 'arroz_feijao_massas'
  | 'paes_biscoitos_bolos'
  | 'frutas'
  | 'salada_azeite_manteiga'
  | 'bebidas';

export type MealType = 'cafe' | 'almoco' | 'lanche' | 'jantar' | 'fora_do_plano';

export type BiologicalSex = 'masculino' | 'feminino';

export type ActivityLevel = 'sedentario' | 'leve' | 'moderado' | 'ativo';

export interface FoodItem {
  id: string;
  name: string;
  group: FoodGroupId;
  unitSingular: string;
  unitPlural: string;
  unitHint?: string;
  kcalPerUnit: number;
  proteinPerUnit: number;
  carbsPerUnit: number;
  fatPerUnit: number;
  defaultMinQty?: number;
  defaultMaxQty?: number;
  isCustom?: boolean;
}

export interface PlateItem {
  id: string;
  foodId?: string;
  name: string;
  group?: FoodGroupId;
  unitSingular: string;
  unitPlural: string;
  quantity: number;
  kcalPerUnit: number;
  proteinPerUnit: number;
  carbsPerUnit: number;
  fatPerUnit: number;
  isFree?: boolean;
}

export interface MealLog {
  id: number;
  date: string; // YYYY-MM-DD
  mealType: MealType;
  label: string;
  totalKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  items: PlateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface DailyClosure {
  date: string; // YYYY-MM-DD
  targetKcal: number;
  consumedKcal: number;
  balanceKcal: number; // consumed - target (negative = deficit extra, positive = excess)
  adjustmentForNextDaysKcal: number;
  closed: boolean;
  closedAt?: string;
}

export interface WeightEntry {
  id: number;
  date: string; // YYYY-MM-DD
  weightKg: number;
  note?: string;
  createdAt: string;
}

export interface UserProfile {
  id: number;
  name: string;
  heightCm: number;
  currentWeightKg: number;
  startWeightKg: number;
  targetWeightKg: number;
  timeframeWeeks: number;
  age: number;
  sex: BiologicalSex;
  activityLevel: ActivityLevel;
  manualDailyKcal: number | null;
  dailyAdjustmentKcal: number;
  adjustmentDaysRemaining: number;
  timezone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MacroTargets {
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface PlanMetrics {
  bmr: number;
  tdee: number;
  minRecommendedKcal: number;
  autoDailyKcal: number;
  effectiveDailyKcal: number;
  baseBeforeAdjustmentKcal: number;
  dailyAdjustmentKcal: number;
  macros: MacroTargets;
  kgToLose: number;
  dailyDeficitKcal: number;
  estimatedDaysToGoal: number | null;
  estimatedWeeksToGoal: number | null;
  isManual: boolean;
  warnings: {
    belowMinimum: boolean;
    noWeightLoss: boolean;
    aggressivePace: boolean;
  };
}

export interface FoodSearchResult {
  id: string;
  name: string;
  brand?: string;
  portionLabel: string;
  unitSingular: string;
  unitPlural: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  source: 'TACO Brasil' | 'Open Food Facts Web';
  group: FoodGroupId;
}

export interface AppStatePayload {
  profile: UserProfile | null;
  todayDate: string;
  meals: MealLog[];
  closures: DailyClosure[];
  weights: WeightEntry[];
  customFoods: FoodItem[];
}

export interface PratoCertoBackupPayload {
  format: 'pratocerto-backup';
  version: 1;
  exportedAt: string;
  timezone: string;
  profile: UserProfile | null;
  meals: MealLog[];
  closures: DailyClosure[];
  weights: WeightEntry[];
  customFoods: FoodItem[];
}
