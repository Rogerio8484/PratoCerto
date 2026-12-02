import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Lock,
  TrendingDown,
  TrendingUp,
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
  onCloseToday: () => Promise<void>;
  closingDay: boolean;
}

function formatBrDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

function formatShortBrDate(isoDate: string): string {
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

export function SummaryView({
  profile,
  plan,
  todayDate,
  allMeals,
  closures,
  onCloseToday,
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

  // All unique dates (today + any date with meals or closures), newest first
  const availableDates = useMemo(() => {
    const set = new Set<string>([todayDate]);
    for (const m of allMeals) set.add(m.date);
    for (const c of closures) set.add(c.date);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [todayDate, allMeals, closures]);

  const activeDate = availableDates.includes(selectedDate) ? selectedDate : todayDate;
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

  // Build deficit/excess chart series: all closed days + live today if today is still open
  const chartData = useMemo(() => {
    const entries: Array<{
      rawDate: string;
      label: string;
      saldo: number;
      consumido: number;
      meta: number;
      status: string;
      isOpenToday: boolean;
    }> = closures.map((c) => ({
      rawDate: c.date,
      label: formatShortBrDate(c.date),
      saldo: c.balanceKcal,
      consumido: c.consumedKcal,
      meta: c.targetKcal,
      status: c.balanceKcal > 0 ? 'Excesso' : 'Déficit',
      isOpenToday: false,
    }));

    const todayClosed = closureByDate.get(todayDate)?.closed;
    if (!todayClosed) {
      const todayMealsList = allMeals.filter((m) => m.date === todayDate);
      const todaySummary = computeDayConsumption(plan.effectiveDailyKcal, todayMealsList);
      const liveBalance = Math.round(todaySummary.consumedKcal - plan.effectiveDailyKcal);
      entries.push({
        rawDate: todayDate,
        label: `${formatShortBrDate(todayDate)} (hoje)`,
        saldo: liveBalance,
        consumido: todaySummary.consumedKcal,
        meta: plan.effectiveDailyKcal,
        status: liveBalance > 0 ? 'Excesso parcial' : 'Déficit parcial',
        isOpenToday: true,
      });
    }

    return entries
      .sort((a, b) => a.rawDate.localeCompare(b.rawDate))
      .slice(-14);
  }, [closures, closureByDate, todayDate, allMeals, plan.effectiveDailyKcal]);

  const balanceStatus =
    dayBalanceKcal > 40
      ? 'excesso'
      : dayBalanceKcal < -40
        ? 'deficit'
        : 'equilibrio';

  async function handleConfirmClose() {
    await onCloseToday();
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
            Acompanhe o saldo calórico diário, o gráfico de déficit ou excesso e o ajuste automático dos próximos dias.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Calendar className="w-4 h-4 text-[#526056]" aria-hidden="true" />
          <label htmlFor="summary-day-select" className="sr-only">
            Selecionar dia para ver o resumo
          </label>
          <select
            id="summary-day-select"
            value={activeDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-10 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-sm font-medium text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
          >
            {availableDates.map((d) => (
              <option key={d} value={d}>
                {d === todayDate ? `Hoje (${formatBrDate(d)})` : formatBrDate(d)}
                {closureByDate.get(d)?.closed ? ' · Encerrado' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Top 4 KPI Summary Strip */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <p className="text-xs text-[#526056]">Meta do dia</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
            {dayTargetKcal} <span className="text-sm font-normal text-[#526056]">kcal</span>
          </p>
          <p className="text-[11px] text-[#526056] mt-0.5">
            {isClosed ? 'Meta consolidada no fechamento' : plan.isManual ? 'Meta manual ativa' : 'Cálculo automático'}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#526056]">Total consumido</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
            {dayConsumption.consumedKcal} <span className="text-sm font-normal text-[#526056]">kcal</span>
          </p>
          <p className="text-[11px] text-[#526056] mt-0.5">
            {dayMeals.length} {dayMeals.length === 1 ? 'lançamento' : 'lançamentos'} no dia
          </p>
        </div>

        <div>
          <p className="text-xs text-[#526056]">Déficit ou excesso</p>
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
          <p className="text-[11px] text-[#526056] mt-0.5">
            {balanceStatus === 'excesso'
              ? 'Excesso acima da meta'
              : balanceStatus === 'deficit'
                ? isClosed
                  ? 'Déficit extra consolidado'
                  : 'Ainda abaixo da meta de hoje'
                : 'Equilibrado na meta'}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#526056]">Ajuste nos próximos dias</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
            {activeClosure?.closed
              ? `${activeClosure.adjustmentForNextDaysKcal > 0 ? '+' : ''}${activeClosure.adjustmentForNextDaysKcal}`
              : plan.dailyAdjustmentKcal !== 0
                ? `${plan.dailyAdjustmentKcal > 0 ? '+' : ''}${plan.dailyAdjustmentKcal}`
                : '0'}{' '}
            <span className="text-sm font-normal text-[#526056]">kcal/dia</span>
          </p>
          <p className="text-[11px] text-[#526056] mt-0.5">
            {activeClosure?.closed
              ? 'Aplicado após encerrar o dia'
              : profile.adjustmentDaysRemaining > 0
                ? `Restam ${profile.adjustmentDaysRemaining} dia(s) de ajuste`
                : 'Sem compensação pendente'}
          </p>
        </div>
      </section>

      {/* Main Chart: Deficit or Excess */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[#141E18]">
              Gráfico de déficit ou excesso por dia
            </h2>
            <p className="text-sm text-[#526056] mt-0.5">
              Abaixo de 0 kcal indica déficit (consumo menor que a meta); acima de 0 kcal indica excesso.
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-[#526056]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#166534] inline-block" aria-hidden="true" />
              Déficit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#C2410C] inline-block" aria-hidden="true" />
              Excesso
            </span>
          </div>
        </div>

        <div className="h-72 w-full" data-testid="summary-deficit-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 16, right: 16, left: -4, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEA" vertical={false} />
              <XAxis
                dataKey="label"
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
                formatter={(value, _name, item) => {
                  const num = Number(value ?? 0);
                  const payload = item?.payload as { consumido?: number; meta?: number; status?: string } | undefined;
                  return [
                    `${num > 0 ? '+' : ''}${num} kcal (Consumido: ${payload?.consumido ?? 0} / Meta: ${payload?.meta ?? 0} kcal)`,
                    payload?.status ?? (num > 0 ? 'Excesso' : 'Déficit'),
                  ];
                }}
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #D4DDD7',
                  fontSize: '12px',
                }}
              />
              <ReferenceLine y={0} stroke="#64748B" strokeWidth={1.2} />
              <Bar dataKey="saldo" radius={[6, 6, 6, 6]} maxBarSize={48} isAnimationActive={false}>
                {chartData.map((entry) => (
                  <Cell
                    key={entry.rawDate}
                    fill={entry.saldo > 0 ? '#C2410C' : '#166534'}
                    fillOpacity={entry.isOpenToday ? 0.65 : 1}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {isTodaySelected && !isClosed && (
          <div className="pt-4 border-t border-[#EEF2EF] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-xs text-[#526056]">
              A barra de hoje mostra o saldo parcial em tempo real. Quando terminar todas as refeições, encerre o dia para consolidar o gráfico e ajustar os próximos dias.
            </p>
            {confirmingClose ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={closingDay}
                  onClick={handleConfirmClose}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] whitespace-nowrap"
                >
                  {closingDay ? 'Encerrando...' : 'Confirmar encerramento'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClose(false)}
                  className="min-h-[40px] px-3 py-2 rounded-xl border border-[#D4DDD7] text-xs font-medium text-[#1F2D24] whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClose(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[#14532D] text-[#14532D] bg-white hover:bg-[#F2F7F3] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Encerrar o dia agora
              </button>
            )}
          </div>
        )}
      </section>

      {/* Bottom 2-column detail: Macros of the selected day + Meals breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2EF] pb-3.5">
            <h2 className="font-display text-lg font-bold text-[#141E18]">
              Macros de {isTodaySelected ? 'hoje' : formatBrDate(activeDate)}
            </h2>
            {isClosed && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#14532D]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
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
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1F2D24]">{m.label}</span>
                    <span className="font-mono tabular-nums text-[#4B5950]">
                      <strong className="text-[#141E18]">{m.current}g</strong> / {m.target}g ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EEF2EF] overflow-hidden">
                    <div className={`h-full rounded-full ${m.barClass}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          {freeCalories > 0 && (
            <p className="text-xs text-[#526056] pt-2 border-t border-[#EEF2EF]">
              Inclui <strong className="font-mono tabular-nums text-[#141E18]">{freeCalories} kcal</strong> em alimentos livres (não contabilizados nos gramas de macros).
            </p>
          )}

          {balanceStatus === 'excesso' ? (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3.5 flex items-start gap-2.5 text-xs text-[#9A3412]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                O consumo ficou <strong className="font-mono tabular-nums">+{dayBalanceKcal} kcal</strong> acima da meta diária.
              </span>
            </div>
          ) : (
            <div className="rounded-xl bg-[#F2F7F3] border border-[#D4E4D8] p-3.5 flex items-start gap-2.5 text-xs text-[#14532D]">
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
            <span className="font-mono tabular-nums text-xs text-[#526056]">
              {dayConsumption.consumedKcal} kcal no total
            </span>
          </div>

          {dayMeals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] p-8 text-center text-sm text-[#526056]">
              Nenhuma refeição registrada em {isTodaySelected ? 'hoje' : formatBrDate(activeDate)}.
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2EF]">
              {dayMeals.map((meal) => (
                <div key={meal.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#141E18]">
                      {meal.label}
                    </h3>
                    <span className="font-mono tabular-nums text-sm font-semibold text-[#14532D] whitespace-nowrap">
                      {Math.round(meal.totalKcal)} kcal
                    </span>
                  </div>
                  <p className="text-xs text-[#526056] leading-relaxed">
                    {meal.items.length > 0
                      ? meal.items
                          .map(
                            (i) =>
                              `${formatQuantityLabel(i.quantity, i.unitSingular, i.unitPlural)} de ${i.name}${i.isFree ? ' (livre)' : ''}`
                          )
                          .join(' · ')
                      : 'Registro anterior consolidado'}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-[#6B7A70]">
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
