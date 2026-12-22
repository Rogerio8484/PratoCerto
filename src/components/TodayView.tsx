import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DailyClosure,
  MealLog,
  MealType,
  PlanMetrics,
  UserProfile,
} from '../types';
import { formatQuantityLabel, MEAL_TYPE_META } from '../data/foods';
import {
  addDaysToIsoDate,
  calculateMacrosForCalories,
  computeDayConsumption,
  computeMealTargetKcal,
  getTimeZoneShortLabel,
} from '../utils/nutrition';

interface TodayViewProps {
  profile: UserProfile;
  plan: PlanMetrics;
  todayDate: string;
  realTodayDate: string;
  userTimeZone: string;
  localClockText: string;
  todayMeals: MealLog[];
  closures: DailyClosure[];
  todayClosure: DailyClosure | undefined;
  onStartMeal: (mealType: MealType) => void;
  onEditMeal: (meal: MealLog) => void;
  onCloseDay: () => Promise<void>;
  onReopenDay: () => Promise<void>;
  onNextDay: () => void;
  onSelectDate: (isoDate: string) => void;
  onReturnToToday: () => void;
  onOpenTimezoneSettings: () => void;
  closingDay: boolean;
}

const PLANNED_SLOTS: MealType[] = ['cafe', 'almoco', 'lanche', 'jantar'];

function formatShortBrDate(isoDate: string): string {
  const [, month, day] = isoDate.split('-');
  return `${day}/${month}`;
}

export function TodayView({
  profile,
  plan,
  todayDate,
  realTodayDate,
  userTimeZone,
  localClockText,
  todayMeals,
  closures,
  todayClosure,
  onStartMeal,
  onEditMeal,
  onCloseDay,
  onReopenDay,
  onNextDay,
  onSelectDate,
  onReturnToToday,
  onOpenTimezoneSettings,
  closingDay,
}: TodayViewProps) {
  const [confirmingClose, setConfirmingClose] = useState(false);
  const isDifferentDay = todayDate !== realTodayDate;
  const isPastDay = todayDate < realTodayDate;
  const tzShortLabel = getTimeZoneShortLabel(userTimeZone);

  const isClosed = Boolean(todayClosure?.closed);
  const dailyTarget = todayClosure?.closed ? todayClosure.targetKcal : plan.effectiveDailyKcal;
  const displayMacros = useMemo(
    () => (todayClosure?.closed ? calculateMacrosForCalories(todayClosure.targetKcal) : plan.macros),
    [todayClosure, plan.macros]
  );
  const consumption = useMemo(
    () => computeDayConsumption(dailyTarget, todayMeals),
    [dailyTarget, todayMeals]
  );

  const offPlanMeals = useMemo(
    () => todayMeals.filter((m) => m.mealType === 'fora_do_plano'),
    [todayMeals]
  );

  const hasFreeItemsToday = useMemo(
    () => todayMeals.some((m) => m.items.some((i) => i.isFree)),
    [todayMeals]
  );

  const pctConsumed = dailyTarget > 0 ? Math.min(100, Math.round((consumption.consumedKcal / dailyTarget) * 100)) : 0;
  const isOverDailyTarget = consumption.remainingKcal < 0;

  const chartData = useMemo(() => {
    return closures.slice(-10).map((c) => ({
      date: formatShortBrDate(c.date),
      rawDate: c.date,
      saldo: c.balanceKcal,
      consumido: c.consumedKcal,
      meta: c.targetKcal,
      ajuste: c.adjustmentForNextDaysKcal,
    }));
  }, [closures]);

  async function handleConfirmCloseDay() {
    await onCloseDay();
    setConfirmingClose(false);
  }

  return (
    <div className="space-y-8">
      {/* Top Hero Calorie & Macro Balance */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Any-Day Date Selector + Regional Clock Strip */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#EEF2EF]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[#526056]">
            <span>
              Olá, <strong className="font-semibold text-[#141E18]">{profile.name}</strong>
            </span>
            <span aria-hidden="true" className="text-[#C6D2C9]">·</span>
            <button
              type="button"
              onClick={onOpenTimezoneSettings}
              data-testid="regional-clock-button"
              title="Alterar região do relógio"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F7F9F7] border border-[#E2E8E3] hover:bg-[#E4EFE7] hover:border-[#14532D] text-[#1F2D24] text-xs font-medium"
            >
              <Clock className="w-3.5 h-3.5 text-[#14532D]" aria-hidden="true" />
              <span className="font-mono tabular-nums font-semibold">{localClockText}</span>
              <span className="text-[#526056]">({tzShortLabel})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#526056] hidden sm:inline">
              Ver / editar dia:
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectDate(addDaysToIsoDate(todayDate, -1))}
                aria-label="Dia anterior"
                data-testid="prev-day-button"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <label htmlFor="today-date-picker" className="sr-only">
                Escolher data para visualizar ou editar pratos
              </label>
              <input
                id="today-date-picker"
                data-testid="today-date-picker"
                type="date"
                value={todayDate}
                onChange={(e) => {
                  if (e.target.value) {
                    onSelectDate(e.target.value);
                    setConfirmingClose(false);
                  }
                }}
                className="h-[40px] px-3 rounded-xl border border-[#D4DDD7] bg-white font-mono tabular-nums text-sm font-medium text-[#141E18] hover:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
              <button
                type="button"
                onClick={() => onSelectDate(addDaysToIsoDate(todayDate, 1))}
                aria-label="Próximo dia"
                data-testid="next-day-nav-button"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {isDifferentDay && (
              <button
                type="button"
                onClick={onReturnToToday}
                data-testid="return-today-button"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#14532D] bg-[#F2F7F3] hover:bg-[#DCECE0] text-xs font-semibold text-[#14532D] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hoje ({formatShortBrDate(realTodayDate)})</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Primary metric: Remaining calories */}
          <div className="lg:col-span-7 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-sm text-[#526056]">
                  {isDifferentDay
                    ? isPastDay
                      ? `Dia anterior · ${formatShortBrDate(todayDate)}`
                      : `Dia futuro · ${formatShortBrDate(todayDate)}`
                    : `Hoje · ${formatShortBrDate(todayDate)}`}
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18] mt-1">
                  {isOverDailyTarget
                    ? isDifferentDay
                      ? 'Você passou da meta deste dia'
                      : 'Você passou da meta de hoje'
                    : isDifferentDay
                      ? 'Quanto ainda posso consumir neste dia'
                      : 'Quanto ainda posso consumir hoje'}
                </h1>
              </div>
              {isClosed && (
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#14532D]">
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  Dia encerrado
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
              <div className={`font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-tight ${isOverDailyTarget ? 'text-[#B91C1C]' : 'text-[#14532D]'}`}>
                {isOverDailyTarget
                  ? `+${Math.abs(consumption.remainingKcal)}`
                  : consumption.remainingKcal}{' '}
                <span className="text-lg font-normal text-[#526056]">
                  {isOverDailyTarget ? 'kcal acima' : 'kcal restantes'}
                </span>
              </div>
              <div className="text-sm text-[#526056] flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                <span>
                  Consumido:{' '}
                  <strong className="font-mono tabular-nums text-[#141E18]">
                    {consumption.consumedKcal} kcal
                  </strong>
                </span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span>
                  {isDifferentDay ? `Meta de ${formatShortBrDate(todayDate)}:` : 'Meta de hoje:'}{' '}
                  <strong className="font-mono tabular-nums text-[#141E18]">
                    {dailyTarget} kcal
                  </strong>
                </span>
              </div>
            </div>

            {/* Clean progress bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full rounded-full bg-[#E9EFEA] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isOverDailyTarget ? 'bg-[#B91C1C]' : 'bg-[#166534]'
                  }`}
                  style={{ width: `${Math.min(100, pctConsumed)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[#526056] font-mono tabular-nums">
                <span>{pctConsumed}% da meta diária</span>
                {plan.dailyAdjustmentKcal !== 0 && !isClosed && (
                  <span className="font-sans text-[#4B5950]">
                    Ajuste automático ativo: {plan.dailyAdjustmentKcal > 0 ? '+' : ''}
                    {plan.dailyAdjustmentKcal} kcal/dia ({profile.adjustmentDaysRemaining}d)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right column: Macros breakdown + Close day action */}
          <div className="lg:col-span-5 lg:border-l lg:border-[#EEF2EF] lg:pl-8 space-y-5">
            <div>
              <p className="text-sm font-medium text-[#526056] mb-3">
                Macronutrientes do dia (consumido / meta)
              </p>
              <div className="space-y-3">
                {[
                  {
                    label: 'Proteínas',
                    current: consumption.proteinG,
                    target: displayMacros.proteinG,
                    barClass: 'bg-[#14532D]',
                  },
                  {
                    label: 'Carboidratos',
                    current: consumption.carbsG,
                    target: displayMacros.carbsG,
                    barClass: 'bg-[#3F6212]',
                  },
                  {
                    label: 'Gorduras',
                    current: consumption.fatG,
                    target: displayMacros.fatG,
                    barClass: 'bg-[#A16207]',
                  },
                ].map((m) => {
                  const pct = m.target > 0 ? Math.min(100, Math.round((m.current / m.target) * 100)) : 0;
                  return (
                    <div key={m.label} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-[#1F2D24]">{m.label}</span>
                        <span className="font-mono tabular-nums text-[#4B5950]">
                          <strong className="text-[#141E18]">{m.current}g</strong> / {m.target}g
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#EEF2EF] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${m.barClass}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {hasFreeItemsToday && (
                <p className="text-xs text-[#526056] mt-2.5">
                  Itens livres somam nas calorias do dia, sem alterar os gramas de macros.
                </p>
              )}
            </div>

            <div className="pt-4 border-t border-[#EEF2EF]">
              {isClosed ? (
                <div key="day-closed-panel" className="rounded-xl bg-[#F2F7F3] border border-[#D4E4D8] p-4 space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-base font-semibold text-[#14532D]">
                      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Dia encerrado com sucesso</span>
                    </div>
                    <p className="text-sm text-[#4B5950]">
                      Saldo final:{' '}
                      <strong className="font-mono tabular-nums text-[#141E18]">
                        {todayClosure!.balanceKcal > 0 ? '+' : ''}
                        {todayClosure!.balanceKcal} kcal
                      </strong>
                      {todayClosure!.adjustmentForNextDaysKcal !== 0
                        ? ` · Ajuste para os próximos dias: ${todayClosure!.adjustmentForNextDaysKcal > 0 ? '+' : ''}${todayClosure!.adjustmentForNextDaysKcal} kcal/dia.`
                        : ' · Meta dos próximos dias mantida.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      key="btn-reopen-day"
                      type="button"
                      disabled={closingDay}
                      onClick={onReopenDay}
                      data-testid="reopen-day-button"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] hover:shadow-sm inline-flex items-center justify-center gap-2 text-center"
                    >
                      <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{closingDay ? 'Reabrindo...' : 'Editar pratos do dia'}</span>
                    </button>
                    <button
                      key="btn-next-day"
                      type="button"
                      disabled={closingDay}
                      onClick={onNextDay}
                      data-testid="next-day-button"
                      className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center justify-center gap-2 text-center"
                    >
                      <span>Pular para o próximo dia</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ) : confirmingClose ? (
                <div key="day-confirm-close-panel" className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-4 space-y-3">
                  <p className="text-sm text-[#78350F] leading-relaxed">
                    Ao encerrar o dia, somamos todas as refeições, registramos o balanço de déficit ou excesso e ajustamos as calorias dos próximos dias. Se precisar, você poderá reabrir o dia para editar ou pular para o próximo dia.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      key="btn-confirm-close"
                      type="button"
                      disabled={closingDay}
                      onClick={handleConfirmCloseDay}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm"
                    >
                      {closingDay ? 'Encerrando...' : 'Confirmar encerramento'}
                    </button>
                    <button
                      key="btn-cancel-close"
                      type="button"
                      onClick={() => setConfirmingClose(false)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] text-sm font-medium hover:bg-[#E9EFEA]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  key="btn-open-close-day"
                  type="button"
                  onClick={() => setConfirmingClose(true)}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border-2 border-[#14532D] text-[#14532D] bg-white hover:bg-[#14532D] hover:text-white text-sm font-semibold hover:shadow-sm text-center leading-snug"
                >
                  Encerrar o dia e ajustar próximos dias
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main meals + Off-plan side by side on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* 4 Planned Meals */}
        <section className="lg:col-span-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141E18]">
                {isDifferentDay ? `Refeições de ${formatShortBrDate(todayDate)}` : 'Refeições de hoje'}
              </h2>
              <span className="text-xs text-[#526056]">
                Quantidades em colheres, conchas, porções e unidades
              </span>
            </div>
            {isClosed && (
              <button
                type="button"
                disabled={closingDay}
                onClick={onReopenDay}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#14532D] bg-[#F2F7F3] text-[#14532D] text-xs font-semibold hover:bg-[#DCECE0] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Editar pratos deste dia</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PLANNED_SLOTS.map((slot) => {
              const meta = MEAL_TYPE_META[slot];
              const slotMeals = todayMeals.filter((m) => m.mealType === slot);
              const suggestedTarget = computeMealTargetKcal(
                slot,
                dailyTarget,
                consumption.remainingKcal
              );

              return (
                <div
                  key={slot}
                  className="bg-white border border-[#E2E8E3] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-[#141E18]">
                          {meta.label}
                        </h3>
                        <p className="text-sm text-[#526056] mt-0.5">
                          {slotMeals.length > 0
                            ? `${slotMeals.reduce((s, m) => s + m.totalKcal, 0)} kcal registradas`
                            : `Meta sugerida: ~${suggestedTarget} kcal`}
                        </p>
                      </div>
                      {slotMeals.length > 0 && (
                        <span className="font-mono tabular-nums text-sm font-semibold text-[#14532D]">
                          {slotMeals.reduce((s, m) => s + m.totalKcal, 0)} kcal
                        </span>
                      )}
                    </div>

                    {slotMeals.length === 0 ? (
                      <p className="text-sm text-[#526056] leading-relaxed">
                        {meta.subtitle}. Marque o que está disponível para montar seu prato automaticamente.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EEF2EF]">
                        {slotMeals.map((meal) => (
                          <div key={meal.id} className="py-2.5 first:pt-0 last:pb-0 space-y-2">
                            <ul className="text-sm text-[#334239] space-y-1">
                              {meal.items.length > 0 ? (
                                meal.items.map((item) => (
                                  <li key={item.id} className="flex items-baseline justify-between gap-2">
                                    <span className="truncate">
                                      {formatQuantityLabel(
                                        item.quantity,
                                        item.unitSingular,
                                        item.unitPlural
                                      )}{' '}
                                      de {item.name}
                                      {item.isFree ? ' (livre)' : ''}
                                    </span>
                                    <span className="font-mono tabular-nums text-[#526056] shrink-0">
                                      {Math.round(item.kcalPerUnit * item.quantity)} kcal
                                    </span>
                                  </li>
                                ))
                              ) : (
                                <li className="text-[#526056]">
                                  Registro anterior · {meal.totalKcal} kcal
                                </li>
                              )}
                            </ul>

                            <div className="flex items-center justify-between gap-2 pt-1">
                              <span className="text-xs font-mono tabular-nums text-[#526056]">
                                P {meal.proteinG}g · C {meal.carbsG}g · G {meal.fatG}g
                              </span>
                              {!isClosed && (
                                <button
                                  type="button"
                                  onClick={() => onEditMeal(meal)}
                                  aria-label={`Editar ${meal.label}`}
                                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#D4DDD7] bg-white text-sm font-semibold text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  Editar
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {!isClosed && (
                    <div className="pt-2 border-t border-[#EEF2EF]">
                      <button
                        type="button"
                        onClick={() => onStartMeal(slot)}
                        className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap ${
                          slotMeals.length === 0
                            ? 'bg-[#14532D] text-white hover:bg-[#166534] hover:shadow-sm'
                            : 'bg-[#F2F7F3] text-[#14532D] border border-[#C6DBC9] hover:bg-[#DCECE0] hover:border-[#14532D]'
                        }`}
                      >
                        <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {slotMeals.length === 0
                            ? `Montar ${meta.label.toLowerCase()}`
                            : `Adicionar outro prato`}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Off-Plan Card ("Comeu algo fora do plano?") */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display text-lg font-bold text-[#141E18]">
                Comeu algo fora do plano?
              </h2>
              <p className="text-sm text-[#526056] leading-relaxed">
                Lance alimentos da lista ou itens livres para manter o saldo calórico do dia sempre atualizado.
              </p>
            </div>

            {!isClosed ? (
              <button
                type="button"
                onClick={() => onStartMeal('fora_do_plano')}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#1F2D24] text-white text-sm font-semibold hover:bg-[#14532D] hover:shadow-sm inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Lançar alimentos</span>
              </button>
            ) : (
              <p className="text-sm text-[#526056]">
                Dia encerrado — toque em "Editar pratos do dia" acima caso queira alterar algo.
              </p>
            )}

            {offPlanMeals.length > 0 && (
              <div className="pt-3 border-t border-[#EEF2EF] divide-y divide-[#EEF2EF]">
                {offPlanMeals.map((meal) => {
                  const summary =
                    meal.items.length > 0
                      ? meal.items.map((i) => `${i.name}`).join(', ')
                      : meal.label;
                  return (
                    <div
                      key={meal.id}
                      className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#141E18] truncate">
                          {summary}
                        </p>
                        <p className="text-sm font-mono tabular-nums text-[#526056] mt-0.5">
                          {Math.round(meal.totalKcal)} kcal
                        </p>
                      </div>
                      {!isClosed && (
                        <button
                          type="button"
                          onClick={() => onEditMeal(meal)}
                          aria-label={`Editar lançamento fora do plano ${summary}`}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-[#D4DDD7] bg-white text-sm font-semibold text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Editar
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isOverDailyTarget && !isClosed && (
            <div
              role="status"
              className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-4 flex items-start gap-3"
            >
              <AlertTriangle className="w-4 h-4 text-[#B91C1C] mt-0.5 shrink-0" aria-hidden="true" />
              <p className="text-xs text-[#991B1B] leading-relaxed">
                O consumo de hoje está{' '}
                <strong className="font-mono tabular-nums">
                  {Math.abs(consumption.remainingKcal)} kcal
                </strong>{' '}
                acima da meta. Ao encerrar o dia, o app distribui esse ajuste suavemente nos próximos dias.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* End-of-day Deficit / Excess Chart */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[#141E18]">
              Balanço diário: déficit ou excesso
            </h2>
            <p className="text-sm text-[#526056] mt-0.5">
              Valores negativos indicam calorias economizadas abaixo da meta; positivos indicam excesso compensado nos dias seguintes.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#526056]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#166534] inline-block" aria-hidden="true" />
              Déficit extra
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C2410C] inline-block" aria-hidden="true" />
              Excesso
            </span>
          </div>
        </div>

        {chartData.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#1F2D24]">
              Nenhum dia encerrado ainda
            </p>
            <p className="text-xs text-[#526056] max-w-md mx-auto">
              Ao final de cada dia, toque em "Encerrar o dia e ajustar próximos dias" para registrar seu balanço calórico aqui e recalibrar a meta dos dias seguintes.
            </p>
          </div>
        ) : (
          <div className="h-64 w-full" data-testid="deficit-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 12, right: 16, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEA" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12, fill: '#526056' }}
                  axisLine={{ stroke: '#D4DDD7' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[
                    (dataMin: number) => Math.min(-100, Math.floor(dataMin / 100) * 100 - 100),
                    (dataMax: number) => Math.max(100, Math.ceil(dataMax / 100) * 100 + 100),
                  ]}
                  width={68}
                  tick={{ fontSize: 12, fill: '#526056' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v > 0 ? '+' : ''}${v}`}
                />
                <Tooltip
                  formatter={(value) => {
                    const num = Number(value ?? 0);
                    return [
                      `${num > 0 ? '+' : ''}${num} kcal`,
                      num > 0 ? 'Excesso' : 'Déficit extra',
                    ];
                  }}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #D4DDD7',
                    fontSize: '12px',
                  }}
                />
                <ReferenceLine y={0} stroke="#64748B" strokeWidth={1} />
                <Bar dataKey="saldo" radius={[6, 6, 6, 6]} maxBarSize={44} isAnimationActive={false}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.rawDate}
                      fill={entry.saldo > 0 ? '#C2410C' : '#166534'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>
    </div>
  );
}
