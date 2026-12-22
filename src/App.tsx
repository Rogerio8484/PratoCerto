import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarCheck2,
  Clock,
  Download,
  LineChart,
  Search,
  SlidersHorizontal,
  X,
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
import {
  addDaysToIsoDate,
  calculatePlanMetrics,
  formatTimeInTimeZone,
  getBrowserTimeZone,
  getIsoDateInTimeZone,
  getMsUntilNextMidnightInTimeZone,
  isValidTimeZone,
} from './utils/nutrition';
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
const TIMEZONE_STORAGE_KEY = 'pratocerto_timezone';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const NAV_TABS: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'hoje', label: 'Hoje', icon: CalendarCheck2 },
  { id: 'resumo', label: 'Resumo', icon: BarChart3 },
  { id: 'plano', label: 'Plano', icon: SlidersHorizontal },
  { id: 'peso', label: 'Peso', icon: LineChart },
  { id: 'pesquisar', label: 'Pesquisar', icon: Search },
];

function readSavedTimeZone(): string {
  try {
    const saved = window.localStorage.getItem(TIMEZONE_STORAGE_KEY);
    if (isValidTimeZone(saved)) return saved;
  } catch {
    // Ignore storage access errors
  }
  return getBrowserTimeZone();
}

function saveTimeZoneLocally(tz: string) {
  try {
    window.localStorage.setItem(TIMEZONE_STORAGE_KEY, tz);
  } catch {
    // Ignore storage errors
  }
}

function formatBrDayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  if (!month || !day) return isoDate;
  return `${day}/${month}`;
}

export default function App() {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [userTimeZone, setUserTimeZone] = useState<string>(() => readSavedTimeZone());
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [activeDate, setActiveDate] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [midnightNotice, setMidnightNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('hoje');
  const [builder, setBuilder] = useState<ActiveBuilder | null>(null);

  const lastKnownTodayRef = useRef<string>('');
  const rolloverBusyRef = useRef(false);

  const localTodayDate = useMemo(
    () => getIsoDateInTimeZone(userTimeZone, nowTick),
    [userTimeZone, nowTick]
  );

  const localClockText = useMemo(
    () => formatTimeInTimeZone(userTimeZone, nowTick),
    [userTimeZone, nowTick]
  );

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
      const initialTz = readSavedTimeZone();
      const data = await api.getState(initialTz);
      const params = new URLSearchParams(window.location.search);

      let workingState = data;
      if (!data.profile && params.get('autostart') === '1') {
        workingState = await api.seedDemo();
      }

      const resolvedTz =
        workingState.profile?.timezone && isValidTimeZone(workingState.profile.timezone)
          ? workingState.profile.timezone
          : initialTz;
      setUserTimeZone(resolvedTz);
      saveTimeZoneLocally(resolvedTz);

      const resolvedToday = getIsoDateInTimeZone(resolvedTz);
      lastKnownTodayRef.current = resolvedToday;

      // Auto-close any open past days that crossed midnight (00:00) while app was closed
      if (workingState.profile) {
        try {
          const autoClosed = await api.autoCloseDays({
            todayDate: resolvedToday,
            timezone: resolvedTz,
          });
          workingState = autoClosed;
          if (autoClosed.autoClosedDates.length > 0) {
            const lastClosed = autoClosed.autoClosedDates[autoClosed.autoClosedDates.length - 1];
            setMidnightNotice(
              `Virada automática (00:00): o dia ${formatBrDayMonth(lastClosed)} foi encerrado automaticamente e hoje (${formatBrDayMonth(resolvedToday)}) foi iniciado.`
            );
          }
        } catch {
          // Non-blocking on initial boot
        }
      }

      setState(workingState);
      syncInitialActiveDate(resolvedToday);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar ao banco local.');
    } finally {
      setLoading(false);
    }
  }, [syncInitialActiveDate]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Keep live regional clock updated every 15s
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowTick(new Date());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Trigger automatic midnight rollover right at 00:00 in user's selected region
  const triggerMidnightRollover = useCallback(
    async (prevToday: string, nextToday: string, tz: string) => {
      if (rolloverBusyRef.current) return;
      rolloverBusyRef.current = true;
      try {
        const res = await api.autoCloseDays({
          todayDate: nextToday,
          previousDate: prevToday,
          timezone: tz,
        });
        setState(res);
        updateActiveDate(nextToday);
        setBuilder(null);
        setMidnightNotice(
          `Meia-noite (00:00): o dia ${formatBrDayMonth(prevToday)} foi encerrado automaticamente e o dia ${formatBrDayMonth(nextToday)} foi iniciado.`
        );
      } catch {
        // Retry on next tick if transient network error
      } finally {
        rolloverBusyRef.current = false;
      }
    },
    [updateActiveDate]
  );

  // Detect midnight rollover both from 15s clock tick and exact timeout to 00:00:01
  useEffect(() => {
    if (!state?.profile) return;

    const prevKnown = lastKnownTodayRef.current;
    if (prevKnown && localTodayDate > prevKnown) {
      lastKnownTodayRef.current = localTodayDate;
      void triggerMidnightRollover(prevKnown, localTodayDate, userTimeZone);
    } else if (!prevKnown) {
      lastKnownTodayRef.current = localTodayDate;
    }

    const msToMidnight = getMsUntilNextMidnightInTimeZone(userTimeZone, new Date());
    const timeoutId = window.setTimeout(() => {
      const now = new Date();
      setNowTick(now);
      const nextIso = getIsoDateInTimeZone(userTimeZone, now);
      const previousIso = lastKnownTodayRef.current;
      if (previousIso && nextIso > previousIso) {
        lastKnownTodayRef.current = nextIso;
        void triggerMidnightRollover(previousIso, nextIso, userTimeZone);
      }
    }, Math.min(msToMidnight, 2_147_483_647));

    return () => window.clearTimeout(timeoutId);
  }, [state?.profile, localTodayDate, userTimeZone, triggerMidnightRollover]);

  const currentWorkingDate = activeDate || localTodayDate || state?.todayDate || '';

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
    timezone?: string;
  }) {
    const tzToUse = payload.timezone && isValidTimeZone(payload.timezone)
      ? payload.timezone
      : userTimeZone;
    const next = await runMutation(() => api.saveProfile({ ...payload, timezone: tzToUse }));
    if (next.profile?.timezone && isValidTimeZone(next.profile.timezone)) {
      setUserTimeZone(next.profile.timezone);
      saveTimeZoneLocally(next.profile.timezone);
      const nextToday = getIsoDateInTimeZone(next.profile.timezone);
      lastKnownTodayRef.current = nextToday;
      if (!activeDate) {
        updateActiveDate(nextToday);
      }
    }
  }

  async function handleUpdateTimezone(nextTimezone: string) {
    if (!isValidTimeZone(nextTimezone)) return;
    const prevToday = getIsoDateInTimeZone(userTimeZone);
    const nextToday = getIsoDateInTimeZone(nextTimezone);
    setUserTimeZone(nextTimezone);
    saveTimeZoneLocally(nextTimezone);
    setNowTick(new Date());
    await runMutation(() => api.updateTimezone(nextTimezone));
    lastKnownTodayRef.current = nextToday;
    if (activeDate === prevToday) {
      updateActiveDate(nextToday);
    }
  }

  async function handleRestoreBackup(backupPayload: unknown) {
    const next = await runMutation(() => api.restoreBackup(backupPayload));
    const restoredTz =
      next.profile?.timezone && isValidTimeZone(next.profile.timezone)
        ? next.profile.timezone
        : userTimeZone;
    setUserTimeZone(restoredTz);
    saveTimeZoneLocally(restoredTz);
    const restoredToday = getIsoDateInTimeZone(restoredTz);
    lastKnownTodayRef.current = restoredToday;
    updateActiveDate(restoredToday);
    setBuilder(null);
    setMidnightNotice(null);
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

  async function handleEditDayFromSummary(date: string) {
    if (!state) return;
    const isDateClosed = Boolean(state.closures.find((c) => c.date === date)?.closed);
    if (isDateClosed) {
      await runMutation(() => api.reopenDay(date));
    }
    updateActiveDate(date);
    setBuilder(null);
    setActiveTab('hoje');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function handleEditMealFromSummary(date: string, meal: MealLog) {
    if (!state) return;
    const isDateClosed = Boolean(state.closures.find((c) => c.date === date)?.closed);
    if (isDateClosed) {
      await runMutation(() => api.reopenDay(date));
    }
    updateActiveDate(date);
    setBuilder({ mode: meal.mealType, editingMeal: meal });
    setActiveTab('hoje');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function handleSelectDate(isoDate: string) {
    if (!ISO_DATE_RE.test(isoDate)) return;
    updateActiveDate(isoDate);
    setBuilder(null);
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
    updateActiveDate(localTodayDate);
    setBuilder(null);
    setActiveTab('hoje');
  }

  function handleOpenTimezoneSettings() {
    setBuilder(null);
    setActiveTab('plano');
    window.setTimeout(() => {
      document.getElementById('plan-timezone-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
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
        onRestoreBackup={handleRestoreBackup}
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

          {/* Zone 3: Single primary action (download full JSON backup) */}
          <div className="flex items-center shrink-0">
            <a
              href={`/api/backup/export?tz=${encodeURIComponent(userTimeZone)}`}
              download
              data-testid="header-backup-link"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Baixar backup</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {midnightNotice && (
          <div
            role="status"
            data-testid="midnight-rollover-banner"
            className="mb-6 bg-[#F2F7F3] border border-[#C6DBC9] rounded-xl px-4 py-3 text-sm text-[#14532D] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{midnightNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setMidnightNotice(null)}
              aria-label="Fechar aviso"
              className="p-1 rounded-lg hover:bg-[#DCECE0] text-[#14532D] shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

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
            realTodayDate={localTodayDate}
            userTimeZone={userTimeZone}
            localClockText={localClockText}
            todayMeals={todayMeals}
            closures={state.closures}
            todayClosure={todayClosure}
            onStartMeal={(mealType) => setBuilder({ mode: mealType, editingMeal: null })}
            onEditMeal={(meal) => setBuilder({ mode: meal.mealType, editingMeal: meal })}
            onCloseDay={() => handleCloseDay(currentWorkingDate)}
            onReopenDay={() => handleReopenDay(currentWorkingDate)}
            onNextDay={() => handleNextDay(currentWorkingDate)}
            onSelectDate={handleSelectDate}
            onReturnToToday={handleReturnToRealToday}
            onOpenTimezoneSettings={handleOpenTimezoneSettings}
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
            onEditDay={handleEditDayFromSummary}
            onEditMeal={handleEditMealFromSummary}
            onNextDay={handleNextDay}
            closingDay={saving}
          />
        ) : activeTab === 'plano' ? (
          <PlanView
            profile={state.profile}
            plan={plan}
            userTimeZone={userTimeZone}
            localClockText={localClockText}
            localTodayDate={localTodayDate}
            onSetManualKcal={handleSetManualKcal}
            onUpdateTimezone={handleUpdateTimezone}
            onRestoreBackup={handleRestoreBackup}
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
