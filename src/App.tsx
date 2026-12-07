import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarCheck2,
  Download,
  LineChart,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ActivityLevel,
  AppStatePayload,
  BiologicalSex,
  FoodSearchResult,
  MealLog,
  MealType,
  PlateItem,
} from './types';
import { api } from './lib/api';
import { BASE_FOODS } from './data/foods';
import { addDaysToIsoDate, calculatePlanMetrics } from './utils/nutrition';
import { OnboardingForm } from './components/OnboardingForm';
import { TodayView } from './components/TodayView';
import { MealBuilderView } from './components/MealBuilderView';
import { PlanView } from './components/PlanView';
import { WeightView } from './components/WeightView';
import { FoodSearchView } from './components/FoodSearchView';
import { SummaryView } from './components/SummaryView';

type TabId = 'hoje' | 'resumo' | 'plano' | 'peso' | 'pesquisar';

interface ActiveBuilder {
  mode: MealType;
  editingMeal: MealLog | null;
}

const ACTIVE_DATE_STORAGE_KEY = 'pratocerto_active_date';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const NAV_TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'hoje', label: 'Hoje', icon: CalendarCheck2 },
  { id: 'resumo', label: 'Resumo', icon: BarChart3 },
  { id: 'plano', label: 'Plano', icon: SlidersHorizontal },
  { id: 'peso', label: 'Peso', icon: LineChart },
  { id: 'pesquisar', label: 'Pesquisar', icon: Search },
];

export default function App() {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [activeDate, setActiveDate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('hoje');
  const [builder, setBuilder] = useState<ActiveBuilder | null>(null);

  const syncInitialActiveDate = useCallback((todayIso: string) => {
    try {
      const saved = window.localStorage.getItem(ACTIVE_DATE_STORAGE_KEY);
      if (saved && ISO_DATE_RE.test(saved) && saved >= todayIso) {
        setActiveDate(saved);
        return;
      }
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    setActiveDate(todayIso);
  }, []);

  const updateActiveDate = useCallback((nextDate: string) => {
    setActiveDate(nextDate);
    try {
      window.localStorage.setItem(ACTIVE_DATE_STORAGE_KEY, nextDate);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getState();
      const params = new URLSearchParams(window.location.search);
      if (!data.profile && params.get('autostart') === '1') {
        const seeded = await api.seedDemo();
        setState(seeded);
        syncInitialActiveDate(seeded.todayDate);
      } else {
        setState(data);
        syncInitialActiveDate(data.todayDate);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar ao banco local.');
    } finally {
      setLoading(false);
    }
  }, [syncInitialActiveDate]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const currentWorkingDate = activeDate || state?.todayDate || '';

  const allFoods = useMemo(
    () => [...BASE_FOODS, ...(state?.customFoods ?? [])],
    [state?.customFoods]
  );

  const plan = useMemo(
    () => (state?.profile ? calculatePlanMetrics(state.profile) : null),
    [state?.profile]
  );

  const todayMeals = useMemo(() => {
    if (!state || !currentWorkingDate) return [];
    return state.meals.filter((m) => m.date === currentWorkingDate);
  }, [state, currentWorkingDate]);

  const todayClosure = useMemo(() => {
    if (!state || !currentWorkingDate) return undefined;
    return state.closures.find((c) => c.date === currentWorkingDate);
  }, [state, currentWorkingDate]);

  async function runMutation(fn: () => Promise<AppStatePayload>) {
    setSaving(true);
    setError(null);
    try {
      const next = await fn();
      setState(next);
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar alteração.');
      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveProfile(payload: {
    name: string;
    heightCm: number;
    currentWeightKg: number;
    targetWeightKg: number;
    timeframeWeeks: number;
    age: number;
    sex: BiologicalSex;
    activityLevel: ActivityLevel;
  }) {
    await runMutation(() => api.saveProfile(payload));
  }

  async function handleSetManualKcal(kcal: number | null) {
    await runMutation(() => api.setManualDailyKcal(kcal));
  }

  async function handleSaveMeal(payload: {
    editingMealId?: number;
    mealType: MealType;
    label: string;
    items: PlateItem[];
  }) {
    if (!state || !currentWorkingDate) return;
    if (payload.editingMealId) {
      await runMutation(() =>
        api.updateMeal(payload.editingMealId!, {
          label: payload.label,
          items: payload.items,
        })
      );
    } else {
      await runMutation(() =>
        api.createMeal({
          date: currentWorkingDate,
          mealType: payload.mealType,
          label: payload.label,
          items: payload.items,
        })
      );
    }
    setBuilder(null);
    setActiveTab('hoje');
  }

  async function handleDeleteMeal(mealId: number) {
    await runMutation(() => api.deleteMeal(mealId));
    setBuilder(null);
    setActiveTab('hoje');
  }

  async function handleCloseDay(dateOverride?: string) {
    if (!state || !currentWorkingDate) return;
    const targetDate = dateOverride || currentWorkingDate;
    await runMutation(() => api.closeDay(targetDate));
  }

  async function handleReopenDay(dateOverride?: string) {
    if (!state || !currentWorkingDate) return;
    const targetDate = dateOverride || currentWorkingDate;
    await runMutation(() => api.reopenDay(targetDate));
    if (targetDate !== currentWorkingDate) {
      updateActiveDate(targetDate);
    }
    setBuilder(null);
    setActiveTab('hoje');
  }

  function handleNextDay(fromDate?: string) {
    if (!currentWorkingDate) return;
    const baseDate = fromDate || currentWorkingDate;
    const nextDate = addDaysToIsoDate(baseDate, 1);
    updateActiveDate(nextDate);
    setBuilder(null);
    setActiveTab('hoje');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleReturnToRealToday() {
    if (!state) return;
    updateActiveDate(state.todayDate);
    setBuilder(null);
    setActiveTab('hoje');
  }

  async function handleAddWeight(payload: { date: string; weightKg: number; note?: string }) {
    await runMutation(() => api.addWeight(payload));
  }

  async function handleDeleteWeight(id: number) {
    await runMutation(() => api.deleteWeight(id));
  }

  async function handleQuickLogFood(payload: {
    date: string;
    mealType: MealType;
    label: string;
    items: PlateItem[];
  }) {
    await runMutation(() => api.createMeal(payload));
  }

  async function handleSaveCustomFood(item: FoodSearchResult) {
    await runMutation(() =>
      api.addCustomFood({
        name: item.name,
        group: item.group,
        unitSingular: item.unitSingular,
        unitPlural: item.unitPlural,
        kcalPerUnit: item.kcal,
        proteinPerUnit: item.proteinG,
        carbsPerUnit: item.carbsG,
        fatPerUnit: item.fatG,
      })
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9F7] flex items-center justify-center p-6">
        <div className="text-base text-[#526056]">Carregando seus dados locais...</div>
      </div>
    );
  }

  if (!state?.profile || !plan) {
    return (
      <OnboardingForm
        onSubmit={handleSaveProfile}
        saving={saving}
        error={error}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F9F7] flex flex-col pb-24 md:pb-10">
      {/* Non-fixed Top Header (scrolls naturally with page) */}
      <header className="bg-white border-b border-[#E2E8E3]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setBuilder(null);
              setActiveTab('hoje');
            }}
            className="font-display text-2xl font-bold tracking-tight text-[#14532D] hover:text-[#166534] rounded-lg px-1.5 py-1 -ml-1.5 hover:bg-[#F2F7F3] whitespace-nowrap shrink-0 text-left"
          >
            PratoCerto
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-2"
          >
            {NAV_TABS.map((tab) => {
              const isActive = !builder && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setBuilder(null);
                    setActiveTab(tab.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`px-3.5 py-2 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-[#14532D] bg-[#F2F7F3] border-[#14532D] font-semibold'
                      : 'text-[#526056] border-transparent hover:text-[#141E18] hover:bg-[#F2F7F3]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <a
              href="/api/export/csv"
              download
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Exportar CSV</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {error && (
          <div
            role="alert"
            className="mb-6 bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {builder ? (
          <MealBuilderView
            mode={builder.mode}
            editingMeal={builder.editingMeal}
            allFoods={allFoods}
            todayMeals={todayMeals}
            dailyTargetKcal={plan.effectiveDailyKcal}
            onSave={handleSaveMeal}
            onDelete={builder.editingMeal ? handleDeleteMeal : undefined}
            onCancel={() => setBuilder(null)}
            saving={saving}
          />
        ) : activeTab === 'hoje' ? (
          <TodayView
            profile={state.profile}
            plan={plan}
            todayDate={currentWorkingDate}
            realTodayDate={state.todayDate}
            todayMeals={todayMeals}
            closures={state.closures}
            todayClosure={todayClosure}
            onStartMeal={(mealType) => setBuilder({ mode: mealType, editingMeal: null })}
            onEditMeal={(meal) => setBuilder({ mode: meal.mealType, editingMeal: meal })}
            onCloseDay={() => handleCloseDay(currentWorkingDate)}
            onReopenDay={() => handleReopenDay(currentWorkingDate)}
            onNextDay={() => handleNextDay(currentWorkingDate)}
            onReturnToToday={handleReturnToRealToday}
            closingDay={saving}
          />
        ) : activeTab === 'resumo' ? (
          <SummaryView
            profile={state.profile}
            plan={plan}
            todayDate={currentWorkingDate}
            allMeals={state.meals}
            closures={state.closures}
            onCloseDay={handleCloseDay}
            onReopenDay={handleReopenDay}
            onNextDay={handleNextDay}
            closingDay={saving}
          />
        ) : activeTab === 'plano' ? (
          <PlanView
            profile={state.profile}
            plan={plan}
            onSetManualKcal={handleSetManualKcal}
            onSaveProfile={handleSaveProfile}
            saving={saving}
          />
        ) : activeTab === 'peso' ? (
          <WeightView
            profile={state.profile}
            weights={state.weights}
            todayDate={currentWorkingDate}
            onAddWeight={handleAddWeight}
            onDeleteWeight={handleDeleteWeight}
            saving={saving}
          />
        ) : (
          <FoodSearchView
            todayDate={currentWorkingDate}
            isTodayClosed={Boolean(todayClosure?.closed)}
            onQuickLogFood={handleQuickLogFood}
            onSaveCustomFood={handleSaveCustomFood}
            saving={saving}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Menu (mobile/responsive) */}
      <nav
        aria-label="Navegação inferior"
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 backdrop-blur-md border-t border-[#D4DDD7] shadow-[0_-4px_16px_rgba(20,30,24,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-[68px]">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = !builder && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setBuilder(null);
                  setActiveTab(tab.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[48px] px-1 hover:bg-[#F2F7F3] active:bg-[#E4EFE7] ${
                  isActive
                    ? 'text-[#14532D] font-bold bg-[#F2F7F3]/70'
                    : 'text-[#526056] font-medium'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-xs leading-none whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
