import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToIsoDate,
  buildCsvBackup,
  calculateMacrosForCalories,
  calculatePlanMetrics,
  computeDayClosureAndAdjustment,
  computeDayConsumption,
  findUnclosedPastDates,
  formatTimeInTimeZone,
  getIsoDateInTimeZone,
  getMsUntilNextMidnightInTimeZone,
  isValidTimeZone,
} from './nutrition';
import type { MealLog, UserProfile } from '../types';

const baseProfile: UserProfile = {
  id: 1,
  name: 'Maria',
  heightCm: 168,
  currentWeightKg: 82,
  startWeightKg: 82,
  targetWeightKg: 72,
  timeframeWeeks: 20,
  age: 34,
  sex: 'feminino',
  activityLevel: 'leve',
  manualDailyKcal: null,
  dailyAdjustmentKcal: 0,
  adjustmentDaysRemaining: 0,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

test('calculates automatic calorie target and macro split for weight loss', () => {
  const metrics = calculatePlanMetrics(baseProfile);
  assert.ok(metrics.tdee > 1800, 'TDEE should be realistic');
  assert.ok(metrics.autoDailyKcal < metrics.tdee, 'Auto target should be in deficit');
  assert.ok(metrics.autoDailyKcal >= metrics.minRecommendedKcal, 'Auto target respects minimum');
  assert.equal(metrics.isManual, false);
  assert.ok(metrics.macros.proteinG > 0 && metrics.macros.carbsG > 0 && metrics.macros.fatG > 0);
  assert.ok((metrics.estimatedWeeksToGoal ?? 0) > 0);
});

test('manual calorie goal overrides auto target and flags low or no-loss warnings', () => {
  const lowProfile: UserProfile = { ...baseProfile, manualDailyKcal: 1050 };
  const lowMetrics = calculatePlanMetrics(lowProfile);
  assert.equal(lowMetrics.isManual, true);
  assert.equal(lowMetrics.effectiveDailyKcal, 1050);
  assert.equal(lowMetrics.warnings.belowMinimum, true);
  assert.equal(lowMetrics.warnings.noWeightLoss, false);

  const highProfile: UserProfile = { ...baseProfile, manualDailyKcal: 3200 };
  const highMetrics = calculatePlanMetrics(highProfile);
  assert.equal(highMetrics.warnings.noWeightLoss, true);
  assert.equal(highMetrics.estimatedDaysToGoal, null);
});

test('macro calculation distributes calories accurately across P/C/G', () => {
  const macros = calculateMacrosForCalories(2000);
  assert.equal(macros.proteinG, 150);
  assert.equal(macros.carbsG, 225);
  assert.equal(macros.fatG, 56);
});

test('computeDayConsumption excludes edited meal id to avoid double counting', () => {
  const meals: MealLog[] = [
    {
      id: 10,
      date: '2026-12-01',
      mealType: 'cafe',
      label: 'Café da manhã',
      totalKcal: 350,
      proteinG: 15,
      carbsG: 40,
      fatG: 10,
      items: [],
      createdAt: '',
      updatedAt: '',
    },
    {
      id: 11,
      date: '2026-12-01',
      mealType: 'almoco',
      label: 'Almoço',
      totalKcal: 650,
      proteinG: 45,
      carbsG: 65,
      fatG: 18,
      items: [],
      createdAt: '',
      updatedAt: '',
    },
  ];

  const fullDay = computeDayConsumption(1800, meals);
  assert.equal(fullDay.consumedKcal, 1000);
  assert.equal(fullDay.remainingKcal, 800);

  const whileEditingLunch = computeDayConsumption(1800, meals, 11);
  assert.equal(whileEditingLunch.consumedKcal, 350);
  assert.equal(whileEditingLunch.remainingKcal, 1450);
});

test('day closure computes excess/deficit and adjusts next days safely', () => {
  const excess = computeDayClosureAndAdjustment(1800, 2250, 1200);
  assert.equal(excess.balanceKcal, 450);
  assert.equal(excess.status, 'excesso');
  assert.equal(excess.adjustmentForNextDaysKcal, -150);
  assert.equal(excess.adjustmentDays, 3);

  const safeFloor = computeDayClosureAndAdjustment(1250, 2100, 1200);
  assert.ok(1250 + safeFloor.adjustmentForNextDaysKcal >= 1200, 'Never drops below minimum safe calories');
});

test('CSV backup exports profile, meals, closures, and neutralizes formulas', () => {
  const csv = buildCsvBackup({
    profile: { ...baseProfile, name: '=HYPERLINK("bad")' },
    todayDate: '2026-12-01',
    meals: [],
    closures: [],
    weights: [{ id: 1, date: '2026-12-01', weightKg: 82, note: 'Início', createdAt: '' }],
    customFoods: [],
  });
  assert.ok(csv.startsWith('\uFEFF'), 'Contains UTF-8 BOM');
  assert.ok(csv.includes("'=HYPERLINK"), 'Escapes potential spreadsheet formula');
  assert.ok(csv.includes('PESO;2026-12-01;pesagem;Início'));
});

test('addDaysToIsoDate advances dates across month and year boundaries without drift', () => {
  assert.equal(addDaysToIsoDate('2026-12-06', 1), '2026-12-07');
  assert.equal(addDaysToIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToIsoDate('2026-02-28', 1), '2026-03-01');
  assert.equal(addDaysToIsoDate('2026-03-01', -1), '2026-02-28');
});

test('regional timezone helpers format local date, clock, and ms until midnight accurately', () => {
  assert.equal(isValidTimeZone('America/Sao_Paulo'), true);
  assert.equal(isValidTimeZone('Invalid/Zone_XYZ'), false);

  // 02:30 UTC on Dec 22 is 23:30 on Dec 21 in São Paulo (UTC-3) and 22:30 in Manaus (UTC-4)
  const instant = new Date('2026-12-22T02:30:00Z');
  assert.equal(getIsoDateInTimeZone('UTC', instant), '2026-12-22');
  assert.equal(getIsoDateInTimeZone('America/Sao_Paulo', instant), '2026-12-21');
  assert.equal(getIsoDateInTimeZone('America/Manaus', instant), '2026-12-21');
  assert.equal(formatTimeInTimeZone('America/Sao_Paulo', instant), '23:30');
  assert.equal(formatTimeInTimeZone('America/Manaus', instant), '22:30');

  // 30 minutes + 1s buffer remaining until 00:00:01 in São Paulo
  const msSp = getMsUntilNextMidnightInTimeZone('America/Sao_Paulo', instant);
  assert.equal(msSp, (30 * 60 + 1) * 1000);
});

test('findUnclosedPastDates returns chronological past dates with meals or explicit previous day', () => {
  const result = findUnclosedPastDates(
    ['2026-12-22', '2026-12-20', '2026-12-19', '2026-12-21'],
    [
      { date: '2026-12-19', closed: true },
      { date: '2026-12-20', closed: false },
    ],
    '2026-12-22',
    '2026-12-21'
  );
  assert.deepEqual(result, ['2026-12-20', '2026-12-21']);

  // Also includes previousDate even if it had 0 meals when crossing midnight
  const midnightZeroMeals = findUnclosedPastDates(
    [],
    [],
    '2026-12-22',
    '2026-12-21'
  );
  assert.deepEqual(midnightZeroMeals, ['2026-12-21']);
});
