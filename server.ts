import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { BASE_FOODS, MEAL_TYPE_META, TACO_REFERENCE_CATALOG } from './src/data/foods.ts';
import {
  buildCsvBackup,
  calculatePlanMetrics,
  computeDayClosureAndAdjustment,
  computeDayConsumption,
  getTodayIsoDate,
  MANUAL_KCAL_MAX,
  MANUAL_KCAL_MIN,
} from './src/utils/nutrition.ts';
import { computePlateTotals } from './src/utils/mealBuilder.ts';
import type {
  ActivityLevel,
  AppStatePayload,
  BiologicalSex,
  DailyClosure,
  FoodGroupId,
  FoodItem,
  FoodSearchResult,
  MealLog,
  MealType,
  PlateItem,
  UserProfile,
  WeightEntry,
} from './src/types.ts';

interface SqliteStatementLike {
  get: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
  run: (...params: unknown[]) => unknown;
}

interface SqliteDatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatementLike;
}

const RUNTIME_DIR = typeof __dirname === 'string' ? __dirname : process.cwd();
const APP_ROOT =
  path.basename(RUNTIME_DIR) === 'dist' ? path.resolve(RUNTIME_DIR, '..') : RUNTIME_DIR;
const nodeRequire = createRequire(
  typeof __filename === 'string' ? __filename : path.join(APP_ROOT, 'server.ts')
);

const rawPort = process.env.PORT;
const PORT: number | string = rawPort
  ? /^\d+$/.test(rawPort)
    ? Number(rawPort)
    : rawPort
  : 3000;

const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  (typeof __filename === 'string' && __filename.endsWith('.cjs')) ||
  Boolean(process.argv[1]?.endsWith('server.js')) ||
  Boolean(process.argv[1]?.endsWith('server.cjs')) ||
  Boolean(process.argv[1]?.endsWith('server.mjs'));

function resolveWritableDataDir(): string {
  const envDataDir = process.env.DATA_DIR?.trim();
  const isEphemeralHostingerRelease = APP_ROOT.includes(`${path.sep}hbuilds${path.sep}`);
  const candidates = [
    ...(envDataDir ? [path.resolve(envDataDir)] : []),
    ...(isEphemeralHostingerRelease
      ? [path.join(os.homedir(), '.pratocerto-data'), path.resolve(APP_ROOT, 'data')]
      : [path.resolve(APP_ROOT, 'data'), path.join(os.homedir(), '.pratocerto-data')]),
    path.join(os.tmpdir(), 'pratocerto-data'),
  ];
  for (const dir of candidates) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return dir;
    } catch {
      // Try next writable fallback directory
    }
  }
  return os.tmpdir();
}

function openSqliteDatabaseSync(dbPath: string): { db: SqliteDatabaseLike; engine: string } {
  try {
    const BetterSqlite = nodeRequire('better-sqlite3');
    const instance = new BetterSqlite(dbPath) as unknown as SqliteDatabaseLike;
    return { db: instance, engine: 'better-sqlite3' };
  } catch (err) {
    console.warn('better-sqlite3 indisponível neste ambiente, usando node:sqlite nativo:', err);
    const { DatabaseSync } = nodeRequire('node:sqlite') as {
      DatabaseSync: new (location: string) => SqliteDatabaseLike;
    };
    const instance = new DatabaseSync(dbPath);
    return { db: instance, engine: 'node:sqlite' };
  }
}

function resolveDistDir(): string {
  if (fs.existsSync(path.join(RUNTIME_DIR, 'index.html'))) {
    return RUNTIME_DIR;
  }
  const appDist = path.join(APP_ROOT, 'dist');
  if (fs.existsSync(path.join(appDist, 'index.html'))) {
    return appDist;
  }
  return path.resolve(process.cwd(), 'dist');
}

const DATA_DIR = resolveWritableDataDir();
const DB_PATH = path.join(DATA_DIR, 'pratocerto.db');
const { db, engine: SQLITE_ENGINE } = openSqliteDatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    height_cm REAL NOT NULL,
    current_weight_kg REAL NOT NULL,
    start_weight_kg REAL NOT NULL,
    target_weight_kg REAL NOT NULL,
    timeframe_weeks INTEGER NOT NULL,
    age INTEGER NOT NULL DEFAULT 32,
    sex TEXT NOT NULL DEFAULT 'masculino',
    activity_level TEXT NOT NULL DEFAULT 'leve',
    manual_daily_kcal INTEGER,
    daily_adjustment_kcal INTEGER NOT NULL DEFAULT 0,
    adjustment_days_remaining INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    label TEXT NOT NULL,
    total_kcal REAL NOT NULL,
    protein_g REAL NOT NULL DEFAULT 0,
    carbs_g REAL NOT NULL DEFAULT 0,
    fat_g REAL NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS daily_closures (
    date TEXT PRIMARY KEY,
    target_kcal INTEGER NOT NULL,
    consumed_kcal INTEGER NOT NULL,
    balance_kcal INTEGER NOT NULL,
    adjustment_for_next_days_kcal INTEGER NOT NULL DEFAULT 0,
    closed INTEGER NOT NULL DEFAULT 1,
    closed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS weights (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    weight_kg REAL NOT NULL,
    note TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_foods (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    food_group TEXT NOT NULL,
    unit_singular TEXT NOT NULL,
    unit_plural TEXT NOT NULL,
    kcal_per_unit REAL NOT NULL,
    protein_per_unit REAL NOT NULL DEFAULT 0,
    carbs_per_unit REAL NOT NULL DEFAULT 0,
    fat_per_unit REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_MEAL_TYPES = new Set<MealType>([
  'cafe',
  'almoco',
  'lanche',
  'jantar',
  'fora_do_plano',
]);
const VALID_GROUPS = new Set<FoodGroupId>([
  'carnes_peixes_ovos',
  'pratos_completos',
  'arroz_feijao_massas',
  'paes_biscoitos_bolos',
  'frutas',
  'salada_azeite_manteiga',
  'bebidas',
]);
const VALID_SEX = new Set<BiologicalSex>(['masculino', 'feminino']);
const VALID_ACTIVITY = new Set<ActivityLevel>(['sedentario', 'leve', 'moderado', 'ativo']);

interface ProfileRow {
  id: number;
  name: string;
  height_cm: number;
  current_weight_kg: number;
  start_weight_kg: number;
  target_weight_kg: number;
  timeframe_weeks: number;
  age: number;
  sex: string;
  activity_level: string;
  manual_daily_kcal: number | null;
  daily_adjustment_kcal: number;
  adjustment_days_remaining: number;
  created_at: string;
  updated_at: string;
}

interface MealRow {
  id: number;
  date: string;
  meal_type: string;
  label: string;
  total_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  items_json: string;
  created_at: string;
  updated_at: string;
}

interface ClosureRow {
  date: string;
  target_kcal: number;
  consumed_kcal: number;
  balance_kcal: number;
  adjustment_for_next_days_kcal: number;
  closed: number;
  closed_at: string;
}

interface WeightRow {
  id: number;
  date: string;
  weight_kg: number;
  note: string | null;
  created_at: string;
}

interface CustomFoodRow {
  id: string;
  name: string;
  food_group: string;
  unit_singular: string;
  unit_plural: string;
  kcal_per_unit: number;
  protein_per_unit: number;
  carbs_per_unit: number;
  fat_per_unit: number;
}

function mapProfile(row: ProfileRow | undefined): UserProfile | null {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    heightCm: row.height_cm,
    currentWeightKg: row.current_weight_kg,
    startWeightKg: row.start_weight_kg,
    targetWeightKg: row.target_weight_kg,
    timeframeWeeks: row.timeframe_weeks,
    age: row.age,
    sex: (VALID_SEX.has(row.sex as BiologicalSex) ? row.sex : 'masculino') as BiologicalSex,
    activityLevel: (VALID_ACTIVITY.has(row.activity_level as ActivityLevel)
      ? row.activity_level
      : 'leve') as ActivityLevel,
    manualDailyKcal: row.manual_daily_kcal,
    dailyAdjustmentKcal: row.daily_adjustment_kcal,
    adjustmentDaysRemaining: row.adjustment_days_remaining,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMeal(row: MealRow): MealLog {
  let items: PlateItem[] = [];
  try {
    const parsed = JSON.parse(row.items_json);
    if (Array.isArray(parsed)) {
      items = parsed;
    }
  } catch {
    items = [];
  }
  return {
    id: row.id,
    date: row.date,
    mealType: row.meal_type as MealType,
    label: row.label,
    totalKcal: row.total_kcal,
    proteinG: row.protein_g,
    carbsG: row.carbs_g,
    fatG: row.fat_g,
    items,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapClosure(row: ClosureRow): DailyClosure {
  return {
    date: row.date,
    targetKcal: row.target_kcal,
    consumedKcal: row.consumed_kcal,
    balanceKcal: row.balance_kcal,
    adjustmentForNextDaysKcal: row.adjustment_for_next_days_kcal,
    closed: row.closed === 1,
    closedAt: row.closed_at,
  };
}

function mapWeight(row: WeightRow): WeightEntry {
  return {
    id: row.id,
    date: row.date,
    weightKg: row.weight_kg,
    note: row.note ?? undefined,
    createdAt: row.created_at,
  };
}

function mapCustomFood(row: CustomFoodRow): FoodItem {
  return {
    id: row.id,
    name: row.name,
    group: (VALID_GROUPS.has(row.food_group as FoodGroupId)
      ? row.food_group
      : 'paes_biscoitos_bolos') as FoodGroupId,
    unitSingular: row.unit_singular,
    unitPlural: row.unit_plural,
    kcalPerUnit: row.kcal_per_unit,
    proteinPerUnit: row.protein_per_unit,
    carbsPerUnit: row.carbs_per_unit,
    fatPerUnit: row.fat_per_unit,
    isCustom: true,
  };
}

function readFullState(): AppStatePayload {
  const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get() as ProfileRow | undefined;
  const mealRows = db
    .prepare('SELECT * FROM meals ORDER BY date DESC, id ASC')
    .all() as MealRow[];
  const closureRows = db
    .prepare('SELECT * FROM daily_closures ORDER BY date ASC')
    .all() as ClosureRow[];
  const weightRows = db
    .prepare('SELECT * FROM weights ORDER BY date ASC, id ASC')
    .all() as WeightRow[];
  const customFoodRows = db
    .prepare('SELECT * FROM custom_foods ORDER BY created_at DESC')
    .all() as CustomFoodRow[];

  return {
    profile: mapProfile(profileRow),
    todayDate: getTodayIsoDate(),
    meals: mealRows.map(mapMeal),
    closures: closureRows.map(mapClosure),
    weights: weightRows.map(mapWeight),
    customFoods: customFoodRows.map(mapCustomFood),
  };
}

function isDateClosed(date: string): boolean {
  const row = db
    .prepare('SELECT closed FROM daily_closures WHERE date = ?')
    .get(date) as { closed: number } | undefined;
  return Boolean(row && row.closed === 1);
}

function sanitizePlateItems(rawItems: unknown): PlateItem[] | null {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return null;
  const sanitized: PlateItem[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') return null;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 120) : '';
    const quantity = Number(obj.quantity);
    const kcalPerUnit = Number(obj.kcalPerUnit);
    const proteinPerUnit = Number(obj.proteinPerUnit ?? 0);
    const carbsPerUnit = Number(obj.carbsPerUnit ?? 0);
    const fatPerUnit = Number(obj.fatPerUnit ?? 0);

    const unitSingular =
      typeof obj.unitSingular === 'string' && obj.unitSingular.trim()
        ? obj.unitSingular.trim().slice(0, 40)
        : 'porção';
    const unitPlural =
      typeof obj.unitPlural === 'string' && obj.unitPlural.trim()
        ? obj.unitPlural.trim().slice(0, 40)
        : 'porções';
    const isGramItem = unitSingular === 'g';
    const maxQty = isGramItem ? 2000 : 50;

    if (
      !name ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > maxQty ||
      !Number.isFinite(kcalPerUnit) ||
      kcalPerUnit < 0 ||
      kcalPerUnit > 6000
    ) {
      return null;
    }

    const isFree = Boolean(obj.isFree);
    sanitized.push({
      id: typeof obj.id === 'string' ? obj.id.slice(0, 80) : `item_${sanitized.length}`,
      foodId: typeof obj.foodId === 'string' ? obj.foodId.slice(0, 80) : undefined,
      name,
      group: VALID_GROUPS.has(obj.group as FoodGroupId)
        ? (obj.group as FoodGroupId)
        : undefined,
      unitSingular,
      unitPlural,
      quantity: isGramItem ? Math.round(quantity) : Math.round(quantity * 100) / 100,
      kcalPerUnit: isGramItem ? Number(kcalPerUnit.toFixed(3)) : Math.round(kcalPerUnit),
      proteinPerUnit: isFree
        ? 0
        : Math.max(0, Number(proteinPerUnit.toFixed(isGramItem ? 4 : 1))),
      carbsPerUnit: isFree
        ? 0
        : Math.max(0, Number(carbsPerUnit.toFixed(isGramItem ? 4 : 1))),
      fatPerUnit: isFree
        ? 0
        : Math.max(0, Number(fatPerUnit.toFixed(isGramItem ? 4 : 1))),
      isFree,
    });
  }
  return sanitized;
}

function normalizeSearchText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function syncLatestWeightToProfile() {
  const latest = db
    .prepare('SELECT weight_kg FROM weights ORDER BY date DESC, id DESC LIMIT 1')
    .get() as { weight_kg: number } | undefined;
  if (latest) {
    db.prepare('UPDATE profile SET current_weight_kg = ?, updated_at = ? WHERE id = 1').run(
      latest.weight_kg,
      new Date().toISOString()
    );
  }
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // GET full application state
  app.get('/api/state', (_req, res) => {
    try {
      res.json(readFullState());
    } catch (err) {
      console.error('Error reading state:', err);
      res.status(500).json({ error: 'Erro ao carregar dados locais.' });
    }
  });

  // Optional deterministic demo seed (used only via ?autostart=1 when DB has no profile)
  app.post('/api/seed-demo', (_req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM profile WHERE id = 1').get();
      if (existing) {
        return res.json(readFullState());
      }

      const now = new Date();
      const isoToday = getTodayIsoDate(now);
      const dayMinus = (days: number) => {
        const d = new Date(now);
        d.setDate(d.getDate() - days);
        return getTodayIsoDate(d);
      };

      const nowIso = now.toISOString();
      db.prepare(`
        INSERT INTO profile (
          id, name, height_cm, current_weight_kg, start_weight_kg, target_weight_kg,
          timeframe_weeks, age, sex, activity_level, manual_daily_kcal,
          daily_adjustment_kcal, adjustment_days_remaining, created_at, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, -60, 2, ?, ?)
      `).run('Carlos', 175, 86.4, 89.0, 78.0, 18, 36, 'masculino', 'leve', nowIso, nowIso);

      // Past weight curve entries
      const seedWeights = [
        { date: dayMinus(21), weight: 89.0, note: 'Peso inicial' },
        { date: dayMinus(14), weight: 88.1, note: 'Semana 1' },
        { date: dayMinus(7), weight: 87.3, note: 'Semana 2' },
        { date: isoToday, weight: 86.4, note: 'Pesagem de hoje' },
      ];
      const insertWeight = db.prepare(
        'INSERT INTO weights (date, weight_kg, note, created_at) VALUES (?, ?, ?, ?)'
      );
      for (const w of seedWeights) {
        insertWeight.run(w.date, w.weight, w.note, nowIso);
      }

      // Past 4 closed days for the deficit/excess chart
      const seedClosures = [
        { date: dayMinus(4), target: 1920, consumed: 1810, balance: -110, adj: 35 },
        { date: dayMinus(3), target: 1955, consumed: 2140, balance: 185, adj: -60 },
        { date: dayMinus(2), target: 1860, consumed: 1790, balance: -70, adj: 25 },
        { date: dayMinus(1), target: 1920, consumed: 2100, balance: 180, adj: -60 },
      ];
      const insertClosure = db.prepare(`
        INSERT INTO daily_closures (date, target_kcal, consumed_kcal, balance_kcal, adjustment_for_next_days_kcal, closed, closed_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
      `);
      for (const c of seedClosures) {
        insertClosure.run(c.date, c.target, c.consumed, c.balance, c.adj, nowIso);
      }

      // One breakfast logged today
      const cafeItems: PlateItem[] = [
        {
          id: 'food_pao_de_forma',
          foodId: 'pao_de_forma',
          name: 'Pão de forma',
          group: 'paes_biscoitos_bolos',
          unitSingular: 'fatia',
          unitPlural: 'fatias',
          quantity: 2,
          kcalPerUnit: 68,
          proteinPerUnit: 2.3,
          carbsPerUnit: 12.5,
          fatPerUnit: 1.0,
        },
        {
          id: 'food_ovos_mexidos',
          foodId: 'ovos_mexidos',
          name: 'Ovos mexidos',
          group: 'carnes_peixes_ovos',
          unitSingular: 'colher de sopa',
          unitPlural: 'colheres de sopa',
          quantity: 3,
          kcalPerUnit: 55,
          proteinPerUnit: 3.6,
          carbsPerUnit: 0.5,
          fatPerUnit: 4.2,
        },
        {
          id: 'food_cafe_com_leite',
          foodId: 'cafe_com_leite',
          name: 'Café com leite',
          group: 'bebidas',
          unitSingular: 'xícara',
          unitPlural: 'xícaras',
          quantity: 1,
          kcalPerUnit: 85,
          proteinPerUnit: 4.2,
          carbsPerUnit: 8.5,
          fatPerUnit: 3.5,
        },
      ];
      const cafeTotals = computePlateTotals(cafeItems);
      db.prepare(`
        INSERT INTO meals (date, meal_type, label, total_kcal, protein_g, carbs_g, fat_g, items_json, created_at, updated_at)
        VALUES (?, 'cafe', 'Café da manhã', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        isoToday,
        cafeTotals.totalKcal,
        cafeTotals.proteinG,
        cafeTotals.carbsG,
        cafeTotals.fatG,
        JSON.stringify(cafeItems),
        nowIso,
        nowIso
      );

      res.json(readFullState());
    } catch (err) {
      console.error('Error seeding demo:', err);
      res.status(500).json({ error: 'Erro ao criar dados iniciais.' });
    }
  });

  // Create or update profile
  app.put('/api/profile', (req, res) => {
    try {
      const body = req.body ?? {};
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
      const heightCm = Number(body.heightCm);
      const currentWeightKg = Number(body.currentWeightKg);
      const targetWeightKg = Number(body.targetWeightKg);
      const timeframeWeeks = Math.round(Number(body.timeframeWeeks));
      const age = Math.round(Number(body.age ?? 32));
      const sex: BiologicalSex = VALID_SEX.has(body.sex) ? body.sex : 'masculino';
      const activityLevel: ActivityLevel = VALID_ACTIVITY.has(body.activityLevel)
        ? body.activityLevel
        : 'leve';

      if (!name) {
        return res.status(400).json({ error: 'Informe seu nome.' });
      }
      if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
        return res.status(400).json({ error: 'Altura deve estar entre 100 e 250 cm.' });
      }
      if (!Number.isFinite(currentWeightKg) || currentWeightKg < 30 || currentWeightKg > 300) {
        return res.status(400).json({ error: 'Peso atual deve estar entre 30 e 300 kg.' });
      }
      if (!Number.isFinite(targetWeightKg) || targetWeightKg < 30 || targetWeightKg > 300) {
        return res.status(400).json({ error: 'Peso desejado deve estar entre 30 e 300 kg.' });
      }
      if (!Number.isFinite(timeframeWeeks) || timeframeWeeks < 1 || timeframeWeeks > 260) {
        return res.status(400).json({ error: 'Prazo deve estar entre 1 e 260 semanas.' });
      }
      if (!Number.isFinite(age) || age < 14 || age > 100) {
        return res.status(400).json({ error: 'Idade deve estar entre 14 e 100 anos.' });
      }

      const nowIso = new Date().toISOString();
      const today = getTodayIsoDate();
      const existing = db.prepare('SELECT * FROM profile WHERE id = 1').get() as
        | ProfileRow
        | undefined;

      if (!existing) {
        db.prepare(`
          INSERT INTO profile (
            id, name, height_cm, current_weight_kg, start_weight_kg, target_weight_kg,
            timeframe_weeks, age, sex, activity_level, manual_daily_kcal,
            daily_adjustment_kcal, adjustment_days_remaining, created_at, updated_at
          ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, ?, ?)
        `).run(
          name,
          heightCm,
          currentWeightKg,
          currentWeightKg,
          targetWeightKg,
          timeframeWeeks,
          age,
          sex,
          activityLevel,
          nowIso,
          nowIso
        );

        const weightCount = db.prepare('SELECT COUNT(*) as c FROM weights').get() as { c: number };
        if (weightCount.c === 0) {
          db.prepare(
            'INSERT INTO weights (date, weight_kg, note, created_at) VALUES (?, ?, ?, ?)'
          ).run(today, currentWeightKg, 'Peso inicial', nowIso);
        }
      } else {
        db.prepare(`
          UPDATE profile
          SET name = ?, height_cm = ?, current_weight_kg = ?, target_weight_kg = ?,
              timeframe_weeks = ?, age = ?, sex = ?, activity_level = ?, updated_at = ?
          WHERE id = 1
        `).run(
          name,
          heightCm,
          currentWeightKg,
          targetWeightKg,
          timeframeWeeks,
          age,
          sex,
          activityLevel,
          nowIso
        );
      }

      res.json(readFullState());
    } catch (err) {
      console.error('Error saving profile:', err);
      res.status(500).json({ error: 'Erro ao salvar perfil.' });
    }
  });

  // Set or clear manual daily calorie target (1000..6000 kcal)
  app.patch('/api/profile/manual-kcal', (req, res) => {
    try {
      const existing = db.prepare('SELECT id FROM profile WHERE id = 1').get();
      if (!existing) {
        return res.status(400).json({ error: 'Cadastre seu perfil primeiro.' });
      }
      const raw = req.body?.manualDailyKcal;
      let nextValue: number | null = null;
      if (raw !== null && raw !== undefined && raw !== '') {
        const parsed = Math.round(Number(raw));
        if (!Number.isFinite(parsed) || parsed < MANUAL_KCAL_MIN || parsed > MANUAL_KCAL_MAX) {
          return res.status(400).json({
            error: `A meta diária manual deve ficar entre ${MANUAL_KCAL_MIN} e ${MANUAL_KCAL_MAX} kcal.`,
          });
        }
        nextValue = parsed;
      }

      db.prepare('UPDATE profile SET manual_daily_kcal = ?, updated_at = ? WHERE id = 1').run(
        nextValue,
        new Date().toISOString()
      );
      res.json(readFullState());
    } catch (err) {
      console.error('Error updating manual kcal:', err);
      res.status(500).json({ error: 'Erro ao atualizar meta manual.' });
    }
  });

  // Create meal log
  app.post('/api/meals', (req, res) => {
    try {
      const body = req.body ?? {};
      const date = typeof body.date === 'string' && ISO_DATE_RE.test(body.date)
        ? body.date
        : getTodayIsoDate();
      const mealType: MealType = VALID_MEAL_TYPES.has(body.mealType)
        ? body.mealType
        : 'fora_do_plano';

      if (isDateClosed(date)) {
        return res.status(409).json({
          error: 'Este dia já foi encerrado e não aceita novos lançamentos.',
        });
      }

      const items = sanitizePlateItems(body.items);
      if (!items) {
        return res.status(400).json({ error: 'Adicione ao menos um item válido ao prato.' });
      }

      const label =
        typeof body.label === 'string' && body.label.trim()
          ? body.label.trim().slice(0, 80)
          : MEAL_TYPE_META[mealType].label;

      const totals = computePlateTotals(items);
      const nowIso = new Date().toISOString();

      db.prepare(`
        INSERT INTO meals (date, meal_type, label, total_kcal, protein_g, carbs_g, fat_g, items_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        date,
        mealType,
        label,
        totals.totalKcal,
        totals.proteinG,
        totals.carbsG,
        totals.fatG,
        JSON.stringify(items),
        nowIso,
        nowIso
      );

      res.status(201).json(readFullState());
    } catch (err) {
      console.error('Error creating meal:', err);
      res.status(500).json({ error: 'Erro ao salvar refeição.' });
    }
  });

  // Update existing meal log
  app.put('/api/meals/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID de refeição inválido.' });
      }

      const existing = db.prepare('SELECT * FROM meals WHERE id = ?').get(id) as
        | MealRow
        | undefined;
      if (!existing) {
        return res.status(404).json({ error: 'Refeição não encontrada.' });
      }
      if (isDateClosed(existing.date)) {
        return res.status(409).json({
          error: 'Este dia já foi encerrado e as refeições não podem mais ser editadas.',
        });
      }

      const items = sanitizePlateItems(req.body?.items);
      if (!items) {
        return res.status(400).json({ error: 'Adicione ao menos um item válido ao prato.' });
      }

      const label =
        typeof req.body?.label === 'string' && req.body.label.trim()
          ? req.body.label.trim().slice(0, 80)
          : existing.label;

      const totals = computePlateTotals(items);
      const nowIso = new Date().toISOString();

      db.prepare(`
        UPDATE meals
        SET label = ?, total_kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?, items_json = ?, updated_at = ?
        WHERE id = ?
      `).run(
        label,
        totals.totalKcal,
        totals.proteinG,
        totals.carbsG,
        totals.fatG,
        JSON.stringify(items),
        nowIso,
        id
      );

      res.json(readFullState());
    } catch (err) {
      console.error('Error updating meal:', err);
      res.status(500).json({ error: 'Erro ao atualizar refeição.' });
    }
  });

  // Delete meal log
  app.delete('/api/meals/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID de refeição inválido.' });
      }

      const existing = db.prepare('SELECT date FROM meals WHERE id = ?').get(id) as
        | { date: string }
        | undefined;
      if (!existing) {
        return res.status(404).json({ error: 'Refeição não encontrada.' });
      }
      if (isDateClosed(existing.date)) {
        return res.status(409).json({
          error: 'Este dia já foi encerrado e as refeições não podem mais ser excluídas.',
        });
      }

      db.prepare('DELETE FROM meals WHERE id = ?').run(id);
      res.json(readFullState());
    } catch (err) {
      console.error('Error deleting meal:', err);
      res.status(500).json({ error: 'Erro ao excluir lançamento.' });
    }
  });

  // Close day, compute deficit/excess, lock edits, and adjust next days calories
  app.post('/api/days/:date/close', (req, res) => {
    try {
      const date = req.params.date;
      if (!ISO_DATE_RE.test(date)) {
        return res.status(400).json({ error: 'Data inválida.' });
      }

      const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get() as
        | ProfileRow
        | undefined;
      const profile = mapProfile(profileRow);
      if (!profile) {
        return res.status(400).json({ error: 'Cadastre seu perfil primeiro.' });
      }

      const plan = calculatePlanMetrics(profile);
      const dayMeals = (
        db.prepare('SELECT * FROM meals WHERE date = ?').all(date) as MealRow[]
      ).map(mapMeal);
      const consumption = computeDayConsumption(plan.effectiveDailyKcal, dayMeals);
      const closure = computeDayClosureAndAdjustment(
        plan.effectiveDailyKcal,
        consumption.consumedKcal,
        plan.minRecommendedKcal
      );
      const nowIso = new Date().toISOString();

      db.prepare(`
        INSERT INTO daily_closures (date, target_kcal, consumed_kcal, balance_kcal, adjustment_for_next_days_kcal, closed, closed_at)
        VALUES (?, ?, ?, ?, ?, 1, ?)
        ON CONFLICT(date) DO UPDATE SET
          target_kcal = excluded.target_kcal,
          consumed_kcal = excluded.consumed_kcal,
          balance_kcal = excluded.balance_kcal,
          adjustment_for_next_days_kcal = excluded.adjustment_for_next_days_kcal,
          closed = 1,
          closed_at = excluded.closed_at
      `).run(
        date,
        plan.effectiveDailyKcal,
        consumption.consumedKcal,
        closure.balanceKcal,
        closure.adjustmentForNextDaysKcal,
        nowIso
      );

      db.prepare(`
        UPDATE profile
        SET daily_adjustment_kcal = ?, adjustment_days_remaining = ?, updated_at = ?
        WHERE id = 1
      `).run(closure.adjustmentForNextDaysKcal, closure.adjustmentDays, nowIso);

      res.json(readFullState());
    } catch (err) {
      console.error('Error closing day:', err);
      res.status(500).json({ error: 'Erro ao encerrar o dia.' });
    }
  });

  // Reopen a closed day so meals can be edited again
  app.post('/api/days/:date/reopen', (req, res) => {
    try {
      const date = req.params.date;
      if (!ISO_DATE_RE.test(date)) {
        return res.status(400).json({ error: 'Data inválida.' });
      }

      const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get() as
        | ProfileRow
        | undefined;
      if (!profileRow) {
        return res.status(400).json({ error: 'Cadastre seu perfil primeiro.' });
      }

      db.prepare('DELETE FROM daily_closures WHERE date = ?').run(date);

      const latestClosure = db
        .prepare(
          'SELECT adjustment_for_next_days_kcal FROM daily_closures WHERE closed = 1 ORDER BY date DESC LIMIT 1'
        )
        .get() as { adjustment_for_next_days_kcal: number } | undefined;

      const nextAdjustment = latestClosure ? Number(latestClosure.adjustment_for_next_days_kcal) || 0 : 0;
      const nextDays = nextAdjustment !== 0 ? 3 : 0;
      const nowIso = new Date().toISOString();

      db.prepare(`
        UPDATE profile
        SET daily_adjustment_kcal = ?, adjustment_days_remaining = ?, updated_at = ?
        WHERE id = 1
      `).run(nextAdjustment, nextDays, nowIso);

      res.json(readFullState());
    } catch (err) {
      console.error('Error reopening day:', err);
      res.status(500).json({ error: 'Erro ao reabrir o dia para edição.' });
    }
  });

  // Add weight measurement
  app.post('/api/weights', (req, res) => {
    try {
      const body = req.body ?? {};
      const weightKg = Number(body.weightKg);
      const date = typeof body.date === 'string' && ISO_DATE_RE.test(body.date)
        ? body.date
        : getTodayIsoDate();
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 120) : '';

      if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300) {
        return res.status(400).json({ error: 'Informe um peso válido entre 30 e 300 kg.' });
      }

      db.prepare('INSERT INTO weights (date, weight_kg, note, created_at) VALUES (?, ?, ?, ?)').run(
        date,
        Number(weightKg.toFixed(1)),
        note || null,
        new Date().toISOString()
      );
      syncLatestWeightToProfile();
      res.status(201).json(readFullState());
    } catch (err) {
      console.error('Error saving weight:', err);
      res.status(500).json({ error: 'Erro ao registrar peso.' });
    }
  });

  // Delete weight measurement
  app.delete('/api/weights/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID inválido.' });
      }
      db.prepare('DELETE FROM weights WHERE id = ?').run(id);
      syncLatestWeightToProfile();
      res.json(readFullState());
    } catch (err) {
      console.error('Error deleting weight:', err);
      res.status(500).json({ error: 'Erro ao excluir registro de peso.' });
    }
  });

  // Save a searched/custom food to the user's SQLite food catalog
  app.post('/api/custom-foods', (req, res) => {
    try {
      const body = req.body ?? {};
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 90) : '';
      const group: FoodGroupId = VALID_GROUPS.has(body.group)
        ? body.group
        : 'paes_biscoitos_bolos';
      const unitSingular =
        typeof body.unitSingular === 'string' && body.unitSingular.trim()
          ? body.unitSingular.trim().slice(0, 40)
          : 'porção';
      const unitPlural =
        typeof body.unitPlural === 'string' && body.unitPlural.trim()
          ? body.unitPlural.trim().slice(0, 40)
          : 'porções';
      const kcalPerUnit = Number(body.kcalPerUnit);
      const proteinPerUnit = Number(body.proteinPerUnit ?? 0);
      const carbsPerUnit = Number(body.carbsPerUnit ?? 0);
      const fatPerUnit = Number(body.fatPerUnit ?? 0);

      if (!name) {
        return res.status(400).json({ error: 'Informe o nome do alimento.' });
      }
      if (!Number.isFinite(kcalPerUnit) || kcalPerUnit < 0 || kcalPerUnit > 3000) {
        return res.status(400).json({ error: 'Informe calorias válidas.' });
      }

      const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      db.prepare(`
        INSERT INTO custom_foods (
          id, name, food_group, unit_singular, unit_plural,
          kcal_per_unit, protein_per_unit, carbs_per_unit, fat_per_unit, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        name,
        group,
        unitSingular,
        unitPlural,
        Math.round(kcalPerUnit),
        Math.max(0, Number(proteinPerUnit.toFixed(1))),
        Math.max(0, Number(carbsPerUnit.toFixed(1))),
        Math.max(0, Number(fatPerUnit.toFixed(1))),
        new Date().toISOString()
      );

      res.status(201).json(readFullState());
    } catch (err) {
      console.error('Error adding custom food:', err);
      res.status(500).json({ error: 'Erro ao salvar alimento personalizado.' });
    }
  });

  // Search miscellaneous foods (local TACO Brasil + public Open Food Facts Brasil web search, zero AI/API keys)
  app.get('/api/food-search', async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    if (!rawQuery) {
      return res.json({
        query: '',
        results: TACO_REFERENCE_CATALOG.slice(0, 12),
        webChecked: false,
      });
    }

    const normQuery = normalizeSearchText(rawQuery);
    const localMatches: FoodSearchResult[] = [];

    // 1. Search built-in BASE_FOODS + TACO Brasil reference table
    for (const f of BASE_FOODS) {
      if (normalizeSearchText(f.name).includes(normQuery)) {
        const isGrams = f.unitSingular === 'g';
        localMatches.push({
          id: `base_${f.id}`,
          name: f.name,
          portionLabel: isGrams
            ? '100 g'
            : `1 ${f.unitSingular}${f.unitHint ? ` (${f.unitHint})` : ''}`,
          unitSingular: isGrams ? 'porção (100 g)' : f.unitSingular,
          unitPlural: isGrams ? 'porções (100 g)' : f.unitPlural,
          kcal: isGrams ? Math.round(f.kcalPerUnit * 100) : f.kcalPerUnit,
          proteinG: isGrams ? Number((f.proteinPerUnit * 100).toFixed(1)) : f.proteinPerUnit,
          carbsG: isGrams ? Number((f.carbsPerUnit * 100).toFixed(1)) : f.carbsPerUnit,
          fatG: isGrams ? Number((f.fatPerUnit * 100).toFixed(1)) : f.fatPerUnit,
          source: 'TACO Brasil',
          group: f.group,
        });
      }
    }

    for (const t of TACO_REFERENCE_CATALOG) {
      if (normalizeSearchText(t.name).includes(normQuery)) {
        if (!localMatches.some((m) => normalizeSearchText(m.name) === normalizeSearchText(t.name))) {
          localMatches.push(t);
        }
      }
    }

    // 2. Public web lookup on br.openfoodfacts.org (hardcoded allowlisted host, no API keys, no AI)
    const webMatches: FoodSearchResult[] = [];
    let webChecked = false;
    try {
      const searchUrl = new URL('https://br.openfoodfacts.org/cgi/search.pl');
      searchUrl.searchParams.set('search_terms', rawQuery);
      searchUrl.searchParams.set('search_simple', '1');
      searchUrl.searchParams.set('action', 'process');
      searchUrl.searchParams.set('json', '1');
      searchUrl.searchParams.set('page_size', '10');
      searchUrl.searchParams.set(
        'fields',
        'code,product_name,brands,nutriments,serving_size'
      );

      const response = await fetch(searchUrl.toString(), {
        headers: {
          'User-Agent': 'PratoCerto/1.0 (https://localhost)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(3500),
      });

      if (response.ok) {
        webChecked = true;
        const data = (await response.json()) as {
          products?: Array<{
            code?: string;
            product_name?: string;
            brands?: string;
            serving_size?: string;
            nutriments?: Record<string, number>;
          }>;
        };

        for (const prod of data.products ?? []) {
          const productName = prod.product_name?.trim();
          const nutriments = prod.nutriments ?? {};
          const kcalServing = nutriments['energy-kcal_serving'];
          const kcal100 = nutriments['energy-kcal_100g'];
          const kcal = Number.isFinite(kcalServing) && kcalServing > 0
            ? Math.round(kcalServing)
            : Number.isFinite(kcal100) && kcal100 > 0
              ? Math.round(kcal100)
              : 0;

          if (!productName || kcal <= 0) continue;

          const useServing = Number.isFinite(kcalServing) && kcalServing > 0;
          const proteinG = Number(
            (useServing ? nutriments.proteins_serving : nutriments.proteins_100g) || 0
          );
          const carbsG = Number(
            (useServing ? nutriments.carbohydrates_serving : nutriments.carbohydrates_100g) || 0
          );
          const fatG = Number(
            (useServing ? nutriments.fat_serving : nutriments.fat_100g) || 0
          );

          webMatches.push({
            id: `off_${prod.code ?? Math.random().toString(36).slice(2, 8)}`,
            name: productName.slice(0, 80),
            brand: prod.brands?.split(',')[0]?.trim().slice(0, 40),
            portionLabel: '1 porção média',
            unitSingular: 'porção',
            unitPlural: 'porções',
            kcal,
            proteinG: Number(proteinG.toFixed(1)),
            carbsG: Number(carbsG.toFixed(1)),
            fatG: Number(fatG.toFixed(1)),
            source: 'Open Food Facts Web',
            group: 'paes_biscoitos_bolos',
          });
        }
      }
    } catch {
      // Offline or timeout — gracefully return local TACO Brasil matches
      webChecked = false;
    }

    const combined = [...localMatches, ...webMatches].slice(0, 20);
    res.json({
      query: rawQuery,
      results: combined,
      webChecked,
    });
  });

  // Export all user data in CSV format for external backup
  app.get('/api/export/csv', (_req, res) => {
    try {
      const state = readFullState();
      const csv = buildCsvBackup(state);
      const filename = `pratocerto-backup-${state.todayDate}.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
    } catch (err) {
      console.error('Error exporting CSV:', err);
      res.status(500).json({ error: 'Erro ao exportar backup CSV.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, engine: SQLITE_ENGINE });
  });

  return app;
}

const app = createApp();

if (IS_PROD) {
  const distDir = resolveDistDir();
  const distIndex = path.join(distDir, 'index.html');
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(distIndex);
  });

  app.listen(PORT, () => {
    console.log(`PratoCerto rodando na porta ${PORT} (SQLite: ${SQLITE_ENGINE})`);
  });
} else {
  (async () => {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    if (typeof PORT === 'number') {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`PratoCerto rodando em http://localhost:${PORT} (SQLite: ${SQLITE_ENGINE})`);
      });
    } else {
      app.listen(PORT, () => {
        console.log(`PratoCerto rodando no socket ${PORT} (SQLite: ${SQLITE_ENGINE})`);
      });
    }
  })().catch((err) => {
    console.error('Erro fatal ao iniciar PratoCerto:', err);
    process.exit(1);
  });
}

export default app;
