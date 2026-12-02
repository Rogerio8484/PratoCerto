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
import { calculatePlanMetrics } from './utils/nutrition';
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

const NAV_TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'hoje', label: 'Hoje', icon: CalendarCheck2 },
  { id: 'resumo', label: 'Resumo', icon: BarChart3 },
  { id: 'plano', label: 'Plano', icon: SlidersHorizontal },
  { id: 'peso', label: 'Peso', icon: LineChart },
  { id: 'pesquisar', label: 'Pesquisar', icon: Search },
];

export default function App() {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('hoje');
  const [builder, setBuilder] = useState<ActiveBuilder | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getState();
      const params = new URLSearchParams(window.location.search);
      if (!data.profile && params.get('autostart') === '1') {
        const seeded = await api.seedDemo();
        setState(seeded);
      } else {
        setState(data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar ao banco local.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  const allFoods = useMemo(
    () => [...BASE_FOODS, ...(state?.customFoods ?? [])],
    [state?.customFoods]
  );

  const plan = useMemo(
    () => (state?.profile ? calculatePlanMetrics(state.profile) : null),
    [state?.profile]
  );

  const todayMeals = useMemo(() => {
    if (!state) return [];
    return state.meals.filter((m) => m.date === state.todayDate);
  }, [state]);

  const todayClosure = useMemo(() => {
    if (!state) return undefined;
    return state.closures.find((c) => c.date === state.todayDate);
  }, [state]);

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
    if (!state) return;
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
          date: state.todayDate,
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

  async function handleCloseDay() {
    if (!state) return;
    await runMutation(() => api.closeDay(state.todayDate));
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
        <div className="text-sm text-[#526056]">Carregando seus dados locais...</div>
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
    <div className="min-h-screen bg-[#F7F9F7] flex flex-col pb-20 md:pb-10">
      {/* Desktop & Mobile Top Bar (strict 3-zone contract on desktop, compact 52px on mobile) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8E3]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[52px] md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand wordmark */}
          <button
            type="button"
            onClick={() => {
              setBuilder(null);
              setActiveTab('hoje');
            }}
            className="font-display text-xl font-bold tracking-tight text-[#14532D] whitespace-nowrap shrink-0 text-left"
          >
            PratoCerto
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7"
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
                  className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-[#14532D] border-[#14532D] font-semibold'
                      : 'text-[#526056] border-transparent hover:text-[#141E18]'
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
              className="min-h-[38px] md:min-h-[40px] px-3.5 md:px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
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
            todayDate={state.todayDate}
            todayMeals={todayMeals}
            closures={state.closures}
            todayClosure={todayClosure}
            onStartMeal={(mealType) => setBuilder({ mode: mealType, editingMeal: null })}
            onEditMeal={(meal) => setBuilder({ mode: meal.mealType, editingMeal: meal })}
            onCloseDay={handleCloseDay}
            closingDay={saving}
          />
        ) : activeTab === 'resumo' ? (
          <SummaryView
            profile={state.profile}
            plan={plan}
            todayDate={state.todayDate}
            allMeals={state.meals}
            closures={state.closures}
            onCloseToday={handleCloseDay}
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
            todayDate={state.todayDate}
            onAddWeight={handleAddWeight}
            onDeleteWeight={handleDeleteWeight}
            saving={saving}
          />
        ) : (
          <FoodSearchView
            todayDate={state.todayDate}
            isTodayClosed={Boolean(todayClosure?.closed)}
            onQuickLogFood={handleQuickLogFood}
            onSaveCustomFood={handleSaveCustomFood}
            saving={saving}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Tab Bar (64px height; combined mobile sticky = 52 + 64 = 116px < 15% of 844px) */}
      <nav
        aria-label="Navegação inferior"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8E3]"
      >
        <div className="grid grid-cols-5 h-16">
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
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
                  isActive ? 'text-[#14532D] font-semibold' : 'text-[#526056]'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] leading-none whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
