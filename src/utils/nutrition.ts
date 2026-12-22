import type {
  ActivityLevel,
  AppStatePayload,
  DailyClosure,
  MacroTargets,
  MealLog,
  MealType,
  PlanMetrics,
  UserProfile,
} from '../types';
import { MEAL_TYPE_META } from '../data/foods';

export const KCAL_PER_KG = 7700;
export const MANUAL_KCAL_MIN = 1000;
export const MANUAL_KCAL_MAX = 6000;

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentario: 1.2,
  leve: 1.375,
  moderado: 1.55,
  ativo: 1.725,
};

export const DEFAULT_TIMEZONE = 'America/Sao_Paulo';

export interface TimeZoneOption {
  id: string;
  label: string;
  shortLabel: string;
}

export const TIMEZONE_OPTIONS: TimeZoneOption[] = [
  { id: 'America/Sao_Paulo', label: 'Brasília / Sudeste / Sul / Nordeste (UTC-3)', shortLabel: 'Brasília (UTC-3)' },
  { id: 'America/Fortaleza', label: 'Nordeste — Fortaleza / Natal / Salvador (UTC-3)', shortLabel: 'Nordeste (UTC-3)' },
  { id: 'America/Belem', label: 'Norte — Belém / Macapá (UTC-3)', shortLabel: 'Belém (UTC-3)' },
  { id: 'America/Manaus', label: 'Amazonas / Rondônia / Roraima (UTC-4)', shortLabel: 'Manaus (UTC-4)' },
  { id: 'America/Cuiaba', label: 'Mato Grosso / Mato Grosso do Sul (UTC-4)', shortLabel: 'Cuiabá (UTC-4)' },
  { id: 'America/Rio_Branco', label: 'Acre (UTC-5)', shortLabel: 'Acre (UTC-5)' },
  { id: 'America/Noronha', label: 'Fernando de Noronha (UTC-2)', shortLabel: 'Noronha (UTC-2)' },
  { id: 'Europe/Lisbon', label: 'Portugal — Lisboa', shortLabel: 'Lisboa' },
  { id: 'America/New_York', label: 'Estados Unidos — Nova York', shortLabel: 'Nova York' },
  { id: 'Europe/London', label: 'Reino Unido — Londres', shortLabel: 'Londres' },
  { id: 'UTC', label: 'Horário Universal (UTC)', shortLabel: 'UTC' },
];

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 80) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function getBrowserTimeZone(): string {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidTimeZone(resolved)) {
      return resolved;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_TIMEZONE;
}

export function getTimeZoneShortLabel(timeZone: string): string {
  const known = TIMEZONE_OPTIONS.find((opt) => opt.id === timeZone);
  if (known) return known.shortLabel;
  const parts = timeZone.split('/');
  return parts[parts.length - 1]?.replace(/_/g, ' ') || timeZone;
}

export function getIsoDateInTimeZone(timeZone: string, now = new Date()): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

export function formatTimeInTimeZone(timeZone: string, now = new Date()): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const rawHour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
  const minute = (parts.find((p) => p.type === 'minute')?.value ?? '00').padStart(2, '0');
  return `${hour}:${minute}`;
}

export function getMsUntilNextMidnightInTimeZone(timeZone: string, now = new Date()): number {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const second = Number(parts.find((p) => p.type === 'second')?.value ?? 0);
  const elapsedSeconds = hour * 3600 + minute * 60 + second;
  const secondsRemaining = Math.max(1, 86400 - elapsedSeconds + 1);
  return secondsRemaining * 1000;
}

export function findUnclosedPastDates(
  mealDates: string[],
  closures: Pick<DailyClosure, 'date' | 'closed'>[],
  todayDate: string,
  previousDate?: string
): string[] {
  const closedDates = new Set(closures.filter((c) => c.closed).map((c) => c.date));
  const candidates = new Set<string>();
  for (const d of mealDates) {
    if (d < todayDate && !closedDates.has(d)) {
      candidates.add(d);
    }
  }
  if (previousDate && previousDate < todayDate && !closedDates.has(previousDate)) {
    candidates.add(previousDate);
  }
  return Array.from(candidates).sort((a, b) => a.localeCompare(b));
}

export function getTodayIsoDate(now = new Date(), timeZone?: string): string {
  if (timeZone && isValidTimeZone(timeZone)) {
    return getIsoDateInTimeZone(timeZone, now);
  }
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day + days));
  const nextYear = dt.getUTCFullYear();
  const nextMonth = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const nextDay = String(dt.getUTCDate()).padStart(2, '0');
  return `${nextYear}-${nextMonth}-${nextDay}`;
}

export function calculateBMR(profile: Pick<UserProfile, 'currentWeightKg' | 'heightCm' | 'age' | 'sex'>): number {
  const base = 10 * profile.currentWeightKg + 6.25 * profile.heightCm - 5 * profile.age;
  return Math.round(profile.sex === 'masculino' ? base + 5 : base - 161);
}

export function calculateTDEE(
  profile: Pick<UserProfile, 'currentWeightKg' | 'heightCm' | 'age' | 'sex' | 'activityLevel'>
): number {
  const bmr = calculateBMR(profile);
  const multiplier = ACTIVITY_MULTIPLIERS[profile.activityLevel] ?? 1.375;
  return Math.round(bmr * multiplier);
}

export function getMinRecommendedKcal(sex: UserProfile['sex']): number {
  return sex === 'masculino' ? 1400 : 1200;
}

export function calculateMacrosForCalories(kcal: number): MacroTargets {
  const safeKcal = Math.max(0, kcal);
  // 30% Proteína (4 kcal/g), 45% Carboidrato (4 kcal/g), 25% Gordura (9 kcal/g)
  return {
    proteinG: Math.round((safeKcal * 0.3) / 4),
    carbsG: Math.round((safeKcal * 0.45) / 4),
    fatG: Math.round((safeKcal * 0.25) / 9),
  };
}

export function calculatePlanMetrics(profile: UserProfile): PlanMetrics {
  const bmr = calculateBMR(profile);
  const tdee = calculateTDEE(profile);
  const minRecommendedKcal = getMinRecommendedKcal(profile.sex);
  const kgToLose = Math.max(0, Number((profile.currentWeightKg - profile.targetWeightKg).toFixed(1)));
  const timeframeDays = Math.max(7, Math.round(profile.timeframeWeeks * 7));

  const requiredDailyDeficit = kgToLose > 0 ? (kgToLose * KCAL_PER_KG) / timeframeDays : 0;
  const rawAutoDailyKcal = Math.round(tdee - requiredDailyDeficit);
  const autoDailyKcal = Math.max(minRecommendedKcal, Math.min(MANUAL_KCAL_MAX, rawAutoDailyKcal));

  const isManual =
    profile.manualDailyKcal !== null &&
    Number.isFinite(profile.manualDailyKcal) &&
    profile.manualDailyKcal >= MANUAL_KCAL_MIN &&
    profile.manualDailyKcal <= MANUAL_KCAL_MAX;

  const baseBeforeAdjustmentKcal = isManual ? Math.round(profile.manualDailyKcal!) : autoDailyKcal;

  const activeAdjustment =
    profile.adjustmentDaysRemaining > 0 ? Math.round(profile.dailyAdjustmentKcal) : 0;

  // Apply multi-day adjustment while keeping a floor of 1000 kcal (or minRecommended when auto)
  const floorKcal = isManual ? MANUAL_KCAL_MIN : minRecommendedKcal;
  const effectiveDailyKcal = Math.max(
    floorKcal,
    Math.min(MANUAL_KCAL_MAX, baseBeforeAdjustmentKcal + activeAdjustment)
  );

  const dailyDeficitKcal = tdee - baseBeforeAdjustmentKcal;

  let estimatedDaysToGoal: number | null = null;
  let estimatedWeeksToGoal: number | null = null;

  if (kgToLose <= 0) {
    estimatedDaysToGoal = 0;
    estimatedWeeksToGoal = 0;
  } else if (dailyDeficitKcal > 25) {
    estimatedDaysToGoal = Math.ceil((kgToLose * KCAL_PER_KG) / dailyDeficitKcal);
    estimatedWeeksToGoal = Number((estimatedDaysToGoal / 7).toFixed(1));
  }

  const belowMinimum = baseBeforeAdjustmentKcal < minRecommendedKcal;
  const noWeightLoss = kgToLose > 0 && dailyDeficitKcal <= 25;
  const aggressivePace = !isManual && rawAutoDailyKcal < minRecommendedKcal;

  return {
    bmr,
    tdee,
    minRecommendedKcal,
    autoDailyKcal,
    effectiveDailyKcal,
    baseBeforeAdjustmentKcal,
    dailyAdjustmentKcal: activeAdjustment,
    macros: calculateMacrosForCalories(effectiveDailyKcal),
    kgToLose,
    dailyDeficitKcal,
    estimatedDaysToGoal,
    estimatedWeeksToGoal,
    isManual,
    warnings: {
      belowMinimum,
      noWeightLoss,
      aggressivePace,
    },
  };
}

export interface DayConsumptionSummary {
  consumedKcal: number;
  remainingKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export function computeDayConsumption(
  dailyTargetKcal: number,
  meals: MealLog[],
  excludeMealId?: number | null
): DayConsumptionSummary {
  let consumedKcal = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;

  for (const meal of meals) {
    if (excludeMealId !== undefined && excludeMealId !== null && meal.id === excludeMealId) {
      continue;
    }
    consumedKcal += meal.totalKcal;
    proteinG += meal.proteinG;
    carbsG += meal.carbsG;
    fatG += meal.fatG;
  }

  consumedKcal = Math.round(consumedKcal);
  return {
    consumedKcal,
    remainingKcal: Math.round(dailyTargetKcal - consumedKcal),
    proteinG: Number(proteinG.toFixed(1)),
    carbsG: Number(carbsG.toFixed(1)),
    fatG: Number(fatG.toFixed(1)),
  };
}

export function computeMealTargetKcal(
  mealType: MealType,
  dailyTargetKcal: number,
  remainingKcal: number
): number {
  if (mealType === 'fora_do_plano') {
    return Math.max(0, remainingKcal);
  }
  const share = MEAL_TYPE_META[mealType]?.share ?? 0.25;
  const proportional = Math.round(dailyTargetKcal * share);
  if (remainingKcal <= 0) {
    return Math.min(proportional, 250);
  }
  return Math.min(proportional, Math.max(150, remainingKcal));
}

export interface ClosureResult {
  balanceKcal: number;
  status: 'deficit' | 'equilibrio' | 'excesso';
  adjustmentForNextDaysKcal: number;
  adjustmentDays: number;
}

/**
 * Computes end-of-day deficit/excess and spreads the correction across the next 3 days.
 * balanceKcal = consumed - target
 *   - Positive => excess (next days reduce calories smoothly)
 *   - Negative => extra deficit (next days get a slight gentle cushion, capped)
 */
export function computeDayClosureAndAdjustment(
  targetKcal: number,
  consumedKcal: number,
  minSafeKcal: number
): ClosureResult {
  const balanceKcal = Math.round(consumedKcal - targetKcal);
  const adjustmentDays = 3;

  let status: ClosureResult['status'] = 'equilibrio';
  if (balanceKcal > 40) status = 'excesso';
  else if (balanceKcal < -40) status = 'deficit';

  // Spread opposite of balance across 3 days, clamped so daily target remains healthy
  let rawDailyAdjustment = Math.round(-balanceKcal / adjustmentDays);
  // Clamp adjustment to [-300, +200] kcal/day and ensure target + adjustment >= minSafeKcal
  rawDailyAdjustment = Math.max(-300, Math.min(200, rawDailyAdjustment));
  if (targetKcal + rawDailyAdjustment < minSafeKcal) {
    rawDailyAdjustment = Math.min(0, minSafeKcal - targetKcal);
  }
  // Ignore tiny noise (< 20 kcal/day)
  if (Math.abs(rawDailyAdjustment) < 20) {
    rawDailyAdjustment = 0;
  }

  return {
    balanceKcal,
    status,
    adjustmentForNextDaysKcal: rawDailyAdjustment,
    adjustmentDays: rawDailyAdjustment === 0 ? 0 : adjustmentDays,
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Prevent CSV formula injection while keeping valid negative numbers intact
  if (/^[=+@]/.test(str) || (/^-/.test(str) && !/^-\d+(\.\d+)?$/.test(str))) {
    str = `'${str}`;
  }
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvBackup(state: AppStatePayload): string {
  const lines: string[] = [];
  const row = (cols: Array<string | number | boolean | null | undefined>) =>
    lines.push(cols.map(escapeCsvCell).join(';'));

  row(['SECAO', 'DATA', 'TIPO', 'DESCRICAO', 'CALORIAS_KCAL', 'PROTEINA_G', 'CARBOIDRATO_G', 'GORDURA_G', 'PESO_KG', 'DETALHES']);

  if (state.profile) {
    const p = state.profile;
    row([
      'PERFIL',
      p.updatedAt.slice(0, 10),
      'perfil',
      p.name,
      p.manualDailyKcal ?? '',
      '',
      '',
      '',
      p.currentWeightKg,
      `Altura: ${p.heightCm} cm | Meta: ${p.targetWeightKg} kg | Prazo: ${p.timeframeWeeks} sem`,
    ]);
  }

  for (const meal of state.meals) {
    const itemsText = meal.items
      .map((item) => `${item.quantity} ${item.quantity === 1 ? item.unitSingular : item.unitPlural} de ${item.name} (${Math.round(item.kcalPerUnit * item.quantity)} kcal)`)
      .join(' | ');
    row([
      'REFEICAO',
      meal.date,
      meal.mealType,
      meal.label,
      Math.round(meal.totalKcal),
      Number(meal.proteinG.toFixed(1)),
      Number(meal.carbsG.toFixed(1)),
      Number(meal.fatG.toFixed(1)),
      '',
      itemsText,
    ]);
  }

  for (const closure of state.closures) {
    row([
      'FECHAMENTO_DIA',
      closure.date,
      closure.closed ? 'encerrado' : 'aberto',
      `Meta ${closure.targetKcal} kcal`,
      closure.consumedKcal,
      '',
      '',
      '',
      '',
      `Saldo: ${closure.balanceKcal > 0 ? '+' : ''}${closure.balanceKcal} kcal | Ajuste prox dias: ${closure.adjustmentForNextDaysKcal} kcal`,
    ]);
  }

  for (const w of state.weights) {
    row([
      'PESO',
      w.date,
      'pesagem',
      w.note ?? 'Registro de peso',
      '',
      '',
      '',
      '',
      w.weightKg,
      '',
    ]);
  }

  // UTF-8 BOM for clean Portuguese accent handling in Excel
  return '\uFEFF' + lines.join('\r\n');
}
