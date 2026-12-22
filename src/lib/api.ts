import type {
  ActivityLevel,
  AppStatePayload,
  BiologicalSex,
  FoodGroupId,
  FoodSearchResult,
  MealType,
  PlateItem,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Erro de comunicação com o servidor local.');
  }
  return data as T;
}

export const api = {
  getState: (tz?: string) =>
    requestJson<AppStatePayload>(
      tz ? `/api/state?tz=${encodeURIComponent(tz)}` : '/api/state'
    ),

  seedDemo: () => requestJson<AppStatePayload>('/api/seed-demo', { method: 'POST' }),

  saveProfile: (payload: {
    name: string;
    heightCm: number;
    currentWeightKg: number;
    targetWeightKg: number;
    timeframeWeeks: number;
    age: number;
    sex: BiologicalSex;
    activityLevel: ActivityLevel;
    timezone?: string;
  }) =>
    requestJson<AppStatePayload>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateTimezone: (timezone: string) =>
    requestJson<AppStatePayload>('/api/profile/timezone', {
      method: 'PATCH',
      body: JSON.stringify({ timezone }),
    }),

  setManualDailyKcal: (manualDailyKcal: number | null) =>
    requestJson<AppStatePayload>('/api/profile/manual-kcal', {
      method: 'PATCH',
      body: JSON.stringify({ manualDailyKcal }),
    }),

  createMeal: (payload: {
    date: string;
    mealType: MealType;
    label: string;
    items: PlateItem[];
  }) =>
    requestJson<AppStatePayload>('/api/meals', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMeal: (id: number, payload: { label: string; items: PlateItem[] }) =>
    requestJson<AppStatePayload>(`/api/meals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteMeal: (id: number) =>
    requestJson<AppStatePayload>(`/api/meals/${id}`, {
      method: 'DELETE',
    }),

  autoCloseDays: (payload: { todayDate: string; previousDate?: string; timezone?: string }) =>
    requestJson<AppStatePayload & { autoClosedDates: string[] }>('/api/days/auto-close', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  closeDay: (date: string) =>
    requestJson<AppStatePayload>(`/api/days/${encodeURIComponent(date)}/close`, {
      method: 'POST',
    }),

  reopenDay: (date: string) =>
    requestJson<AppStatePayload>(`/api/days/${encodeURIComponent(date)}/reopen`, {
      method: 'POST',
    }),

  restoreBackup: (backupPayload: unknown) =>
    requestJson<AppStatePayload>('/api/backup/restore', {
      method: 'POST',
      body: JSON.stringify(backupPayload),
    }),

  addWeight: (payload: { date: string; weightKg: number; note?: string }) =>
    requestJson<AppStatePayload>('/api/weights', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteWeight: (id: number) =>
    requestJson<AppStatePayload>(`/api/weights/${id}`, {
      method: 'DELETE',
    }),

  addCustomFood: (payload: {
    name: string;
    group: FoodGroupId;
    unitSingular: string;
    unitPlural: string;
    kcalPerUnit: number;
    proteinPerUnit: number;
    carbsPerUnit: number;
    fatPerUnit: number;
  }) =>
    requestJson<AppStatePayload>('/api/custom-foods', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  searchFoods: (q: string) =>
    requestJson<{ query: string; results: FoodSearchResult[]; webChecked: boolean }>(
      `/api/food-search?q=${encodeURIComponent(q)}`
    ),
};
