import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Pencil,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type {
  DailyClosure,
  MealLog,
  PlanMetrics,
  UserProfile,
} from '../types';
import { formatQuantityLabel } from '../data/foods';
import {
  calculateMacrosForCalories,
  computeDayConsumption,
} from '../utils/nutrition';

interface SummaryViewProps {
  profile: UserProfile;
  plan: PlanMetrics;
  todayDate: string;
  allMeals: MealLog[];
  closures: DailyClosure[];
  onCloseDay: (date: string) => Promise<void>;
  onReopenDay: (date: string) => Promise<void>;
  onEditDay: (date: string) => Promise<void>;
  onEditMeal: (date: string, meal: MealLog) => Promise<void>;
  onNextDay: (fromDate: string) => void;
  closingDay: boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatBrDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

export function SummaryView({
  profile,
  plan,
  todayDate,
  allMeals,
  closures,
  onCloseDay,
  onReopenDay,
  onEditDay,
  onEditMeal,
  onNextDay,
  closingDay,
}: SummaryViewProps) {
  const [selectedDate, setSelectedDate] = useState<string>(todayDate);
  const [confirmingClose, setConfirmingClose] = useState(false);

  const closureByDate = useMemo(() => {
    const map = new Map<string, DailyClosure>();
    for (const c of closures) {
      map.set(c.date, c);
    }
    return map;
  }, [closures]);

  // All unique dates (active day + any date with meals or closures), newest first
  const availableDates = useMemo(() => {
    const set = new Set<string>([todayDate]);
    for (const m of allMeals) set.add(m.date);
    for (const c of closures) set.add(c.date);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayDate, allMeals, closures]);

  const activeDate = ISO_DATE_RE.test(selectedDate) ? selectedDate : todayDate;
  const activeClosure = closureByDate.get(activeDate);
  const isTodaySelected = activeDate === todayDate;
  const isClosed = Boolean(activeClosure?.closed);

  const dayMeals = useMemo(
    () => allMeals.filter((m) => m.date === activeDate),
    [allMeals, activeDate]
  );

  const dayTargetKcal = activeClosure?.closed
    ? activeClosure.targetKcal
    : plan.effectiveDailyKcal;

  const dayConsumption = useMemo(
    () => computeDayConsumption(dayTargetKcal, dayMeals),
    [dayTargetKcal, dayMeals]
  );

  const dayBalanceKcal = activeClosure?.closed
    ? activeClosure.balanceKcal
    : Math.round(dayConsumption.consumedKcal - dayTargetKcal);

  const dayMacrosTarget = useMemo(
    () => calculateMacrosForCalories(dayTargetKcal),
    [dayTargetKcal]
  );

  const freeCalories = useMemo(
    () =>
      Math.round(
        dayMeals.reduce(
          (sum, meal) =>
            sum +
            meal.items
              .filter((i) => i.isFree)
              .reduce((s, i) => s + i.kcalPerUnit * i.quantity, 0),
          0
        )
      ),
    [dayMeals]
  );

  const balanceStatus =
    dayBalanceKcal > 40
      ? 'excesso'
      : dayBalanceKcal < -40
        ? 'deficit'
        : 'equilibrio';

  async function handleConfirmClose() {
    await onCloseDay(activeDate);
    setConfirmingClose(false);
  }

  return (
    <div className="space-y-8">
      {/* Header + Day Picker */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18]">
            Resumo do dia
          </h1>
          <p className="text-sm text-[#526056] mt-1">
            Acompanhe o saldo calórico diário, os macronutrientes, as refeições registradas e o ajuste dos próximos dias.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label htmlFor="summary-date-picker" className="sr-only">
            Escolher qualquer data
          </label>
          <input
            id="summary-date-picker"
            data-testid="summary-date-picker"
            type="date"
            value={activeDate}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedDate(e.target.value);
                setConfirmingClose(false);
              }
            }}
            className="h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white font-mono tabular-nums text-sm font-medium text-[#141E18] hover:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
          />
          {availableDates.length > 1 && (
            <>
              <label htmlFor="summary-day-select" className="sr-only">
                Atalho de dias com registro
              </label>
              <select
                id="summary-day-select"
                value={availableDates.includes(activeDate) ? activeDate : ''}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                    setConfirmingClose(false);
                  }
                }}
                className="h-11 px-3 rounded-xl border border-[#D4DDD7] bg-white text-sm font-medium text-[#141E18] hover:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              >
                {!availableDates.includes(activeDate) && (
                  <option value="">{formatBrDate(activeDate)} (sem registros)</option>
                )}
                {availableDates.map((d) => (
                  <option key={d} value={d}>
                    {d === todayDate ? `Dia atual (${formatBrDate(d)})` : formatBrDate(d)}
                    {closureByDate.get(d)?.closed ? ' · Encerrado' : ''}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      {/* Top 4 KPI Summary Strip */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-sm text-[#526056]">Meta do dia</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
              {dayTargetKcal} <span className="text-sm font-normal text-[#526056]">kcal</span>
            </p>
            <p className="text-xs text-[#526056] mt-0.5">
              {isClosed ? 'Meta consolidada no fechamento' : plan.isManual ? 'Meta manual ativa' : 'Cálculo automático'}
            </p>
          </div>

          <div>
            <p className="text-sm text-[#526056]">Total consumido</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
              {dayConsumption.consumedKcal} <span className="text-sm font-normal text-[#526056]">kcal</span>
            </p>
            <p className="text-xs text-[#526056] mt-0.5">
              {dayMeals.length} {dayMeals.length === 1 ? 'lançamento' : 'lançamentos'} no dia
            </p>
          </div>

          <div>
            <p className="text-sm text-[#526056]">Déficit ou excesso</p>
            <p
              data-testid="summary-day-balance"
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 inline-flex items-center gap-1.5 ${
                balanceStatus === 'excesso' ? 'text-[#B91C1C]' : 'text-[#14532D]'
              }`}
            >
              {balanceStatus === 'excesso' ? (
                <TrendingUp className="w-5 h-5 shrink-0" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-5 h-5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {dayBalanceKcal > 0 ? `+${dayBalanceKcal}` : dayBalanceKcal}{' '}
                <span className="text-sm font-normal text-[#526056]">kcal</span>
              </span>
            </p>
            <p className="text-xs text-[#526056] mt-0.5">
              {balanceStatus === 'excesso'
                ? 'Excesso acima da meta'
                : balanceStatus === 'deficit'
                  ? isClosed
                    ? 'Déficit extra consolidado'
                    : 'Ainda abaixo da meta do dia'
                  : 'Equilibrado na meta'}
            </p>
          </div>

          <div>
            <p className="text-sm text-[#526056]">Ajuste nos próximos dias</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
              {activeClosure?.closed
                ? `${activeClosure.adjustmentForNextDaysKcal > 0 ? '+' : ''}${activeClosure.adjustmentForNextDaysKcal}`
                : plan.dailyAdjustmentKcal !== 0
                  ? `${plan.dailyAdjustmentKcal > 0 ? '+' : ''}${plan.dailyAdjustmentKcal}`
                  : '0'}{' '}
              <span className="text-sm font-normal text-[#526056]">kcal/dia</span>
            </p>
            <p className="text-xs text-[#526056] mt-0.5">
              {activeClosure?.closed
                ? 'Aplicado após encerrar o dia'
                : profile.adjustmentDaysRemaining > 0
                  ? `Restam ${profile.adjustmentDaysRemaining} dia(s) de ajuste`
                  : 'Sem compensação pendente'}
            </p>
          </div>
        </div>

        {/* Day Closure / Post-Closure Controls */}
        <div className="pt-5 border-t border-[#EEF2EF]">
          {isClosed ? (
            <div key="summary-closed-actions" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#14532D]">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Dia {formatBrDate(activeDate)} encerrado.</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  key="summary-reopen-btn"
                  type="button"
                  disabled={closingDay}
                  onClick={() => onReopenDay(activeDate)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] inline-flex items-center gap-1.5"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  <span>{closingDay ? 'Reabrindo...' : 'Editar pratos do dia'}</span>
                </button>
                <button
                  key="summary-next-day-btn"
                  type="button"
                  disabled={closingDay}
                  onClick={() => onNextDay(activeDate)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] inline-flex items-center gap-1.5"
                >
                  <span>Pular para o próximo dia</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <div key="summary-open-actions" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-sm text-[#526056]">
                {isTodaySelected
                  ? 'Você pode editar os pratos de hoje ou encerrar o dia para consolidar o saldo e ajustar os próximos dias.'
                  : `Dia ${formatBrDate(activeDate)} em aberto. Você pode editar os pratos deste dia ou encerrá-lo quando terminar.`}
              </p>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  disabled={closingDay}
                  onClick={() => onEditDay(activeDate)}
                  data-testid="summary-edit-day-button"
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] text-sm font-semibold hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                  <span>Editar pratos deste dia</span>
                </button>
                {confirmingClose ? (
                  <>
                    <button
                      type="button"
                      disabled={closingDay}
                      onClick={handleConfirmClose}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] whitespace-nowrap"
                    >
                      {closingDay ? 'Encerrando...' : 'Confirmar encerramento'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingClose(false)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-sm font-medium text-[#1F2D24] hover:bg-[#E9EFEA] whitespace-nowrap"
                    >
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingClose(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#14532D] text-[#14532D] bg-white hover:bg-[#14532D] hover:text-white text-sm font-semibold whitespace-nowrap"
                  >
                    Encerrar o dia agora
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Bottom 2-column detail: Macros of the selected day + Meals breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2EF] pb-3.5">
            <h2 className="font-display text-lg font-bold text-[#141E18]">
              Macros de {isTodaySelected ? 'hoje' : formatBrDate(activeDate)}
            </h2>
            {isClosed && (
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#14532D]">
                <Lock className="w-4 h-4" aria-hidden="true" />
                Encerrado
              </span>
            )}
          </div>

          <div className="space-y-4">
            {[
              {
                label: 'Proteínas',
                current: dayConsumption.proteinG,
                target: dayMacrosTarget.proteinG,
                barClass: 'bg-[#14532D]',
              },
              {
                label: 'Carboidratos',
                current: dayConsumption.carbsG,
                target: dayMacrosTarget.carbsG,
                barClass: 'bg-[#3F6212]',
              },
              {
                label: 'Gorduras',
                current: dayConsumption.fatG,
                target: dayMacrosTarget.fatG,
                barClass: 'bg-[#A16207]',
              },
            ].map((m) => {
              const pct = m.target > 0 ? Math.min(100, Math.round((m.current / m.target) * 100)) : 0;
              return (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-[#1F2D24]">{m.label}</span>
                    <span className="font-mono tabular-nums text-[#4B5950]">
                      <strong className="text-[#141E18]">{m.current}g</strong> / {m.target}g ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#EEF2EF] overflow-hidden">
                    <div className={`h-full rounded-full ${m.barClass}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          {freeCalories > 0 && (
            <p className="text-sm text-[#526056] pt-2 border-t border-[#EEF2EF]">
              Inclui <strong className="font-mono tabular-nums text-[#141E18]">{freeCalories} kcal</strong> em alimentos livres (não contabilizados nos gramas de macros).
            </p>
          )}

          {balanceStatus === 'excesso' ? (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3.5 flex items-start gap-2.5 text-sm text-[#9A3412]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                O consumo ficou <strong className="font-mono tabular-nums">+{dayBalanceKcal} kcal</strong> acima da meta diária.
              </span>
            </div>
          ) : (
            <div className="rounded-xl bg-[#F2F7F3] border border-[#D4E4D8] p-3.5 flex items-start gap-2.5 text-sm text-[#14532D]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {dayBalanceKcal <= 0
                  ? `Consumo dentro da meta, com ${Math.abs(dayBalanceKcal)} kcal de margem.`
                  : 'Consumo equilibrado próximo da meta diária.'}
              </span>
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-2 border-b border-[#EEF2EF] pb-3.5">
            <h2 className="font-display text-lg font-bold text-[#141E18]">
              Refeições registradas no dia
            </h2>
            <span className="font-mono tabular-nums text-sm text-[#526056]">
              {dayConsumption.consumedKcal} kcal no total
            </span>
          </div>

          {dayMeals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] p-8 text-center space-y-3">
              <p className="text-sm text-[#526056]">
                Nenhuma refeição registrada em {isTodaySelected ? 'hoje' : formatBrDate(activeDate)}.
              </p>
              <button
                type="button"
                disabled={closingDay}
                onClick={() => onEditDay(activeDate)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] inline-flex items-center gap-1.5"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
                <span>Adicionar pratos neste dia</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2EF]">
              {dayMeals.map((meal) => (
                <div key={meal.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-base font-semibold text-[#141E18]">
                      {meal.label}
                    </h3>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#14532D] whitespace-nowrap">
                        {Math.round(meal.totalKcal)} kcal
                      </span>
                      <button
                        type="button"
                        disabled={closingDay}
                        onClick={() => onEditMeal(activeDate, meal)}
                        aria-label={`Editar ${meal.label} de ${formatBrDate(activeDate)}`}
                        className="min-h-[36px] px-3 py-1 rounded-lg border border-[#D4DDD7] bg-white text-xs font-semibold text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-[#526056] leading-relaxed">
                    {meal.items.length > 0
                      ? meal.items
                          .map(
                            (i) =>
                              `${formatQuantityLabel(i.quantity, i.unitSingular, i.unitPlural)} de ${i.name}${i.isFree ? ' (livre)' : ''}`
                          )
                          .join(' · ')
                      : 'Registro anterior consolidado'}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#6B7A70]">
                    P {meal.proteinG}g · C {meal.carbsG}g · G {meal.fatG}g
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
