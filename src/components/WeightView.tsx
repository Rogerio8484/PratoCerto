import React, { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { UserProfile, WeightEntry } from '../types';

interface WeightViewProps {
  profile: UserProfile;
  weights: WeightEntry[];
  todayDate: string;
  onAddWeight: (payload: { date: string; weightKg: number; note?: string }) => Promise<void>;
  onDeleteWeight: (id: number) => Promise<void>;
  saving: boolean;
}

function formatBrDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y.slice(2)}`;
}

export function WeightView({
  profile,
  weights,
  todayDate,
  onAddWeight,
  onDeleteWeight,
  saving,
}: WeightViewProps) {
  const [weightKg, setWeightKg] = useState(String(profile.currentWeightKg));
  const [date, setDate] = useState(todayDate);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const sortedAsc = useMemo(
    () =>
      [...weights].sort((a, b) =>
        a.date === b.date ? a.id - b.id : a.date.localeCompare(b.date)
      ),
    [weights]
  );

  const chartData = useMemo(() => {
    const dateCounts = new Map<string, number>();
    return sortedAsc.map((w) => {
      const base = formatBrDate(w.date);
      const count = (dateCounts.get(base) ?? 0) + 1;
      dateCounts.set(base, count);
      return {
        dateLabel: count > 1 ? `${base} (${count})` : base,
        peso: w.weightKg,
        note: w.note ?? '',
      };
    });
  }, [sortedAsc]);

  const yDomain = useMemo(() => {
    const vals = [...sortedAsc.map((w) => w.weightKg), profile.targetWeightKg];
    const min = Math.floor(Math.min(...vals) - 2);
    const max = Math.ceil(Math.max(...vals) + 2);
    return [Math.max(25, min), max] as [number, number];
  }, [sortedAsc, profile.targetWeightKg]);

  const startWeight = sortedAsc[0]?.weightKg ?? profile.startWeightKg;
  const latestWeight = sortedAsc[sortedAsc.length - 1]?.weightKg ?? profile.currentWeightKg;
  const totalDelta = Number((latestWeight - startWeight).toFixed(1));
  const remainingToGoal = Number((latestWeight - profile.targetWeightKg).toFixed(1));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const val = Number(weightKg.replace(',', '.'));
    if (!Number.isFinite(val) || val < 30 || val > 300) {
      setError('Informe um peso válido entre 30 e 300 kg.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Selecione uma data válida.');
      return;
    }
    await onAddWeight({ date, weightKg: val, note: note.trim() || undefined });
    setNote('');
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18]">
          Evolução de peso
        </h1>
        <p className="text-sm text-[#526056] mt-1">
          Atualize seu peso periodicamente para acompanhar sua curva visual em direção à meta.
        </p>
      </div>

      {/* Top KPI summary row */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 grid grid-cols-2 lg:grid-cols-4 gap-6">
        <div>
          <p className="text-xs text-[#526056]">Peso inicial</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
            {startWeight.toFixed(1).replace('.', ',')} <span className="text-sm font-normal text-[#526056]">kg</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-[#526056]">Peso atual</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#14532D] mt-1">
            {latestWeight.toFixed(1).replace('.', ',')} <span className="text-sm font-normal text-[#526056]">kg</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-[#526056]">Peso desejado</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#141E18] mt-1">
            {profile.targetWeightKg.toFixed(1).replace('.', ',')} <span className="text-sm font-normal text-[#526056]">kg</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-[#526056]">Variação acumulada</p>
          <p
            className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
              totalDelta <= 0 ? 'text-[#14532D]' : 'text-[#B91C1C]'
            }`}
          >
            {totalDelta > 0 ? '+' : ''}
            {totalDelta.toFixed(1).replace('.', ',')}{' '}
            <span className="text-sm font-normal text-[#526056]">kg</span>
          </p>
          <p className="text-[11px] text-[#526056] mt-0.5">
            {remainingToGoal > 0
              ? `Faltam ${remainingToGoal.toFixed(1).replace('.', ',')} kg para a meta`
              : 'Meta atingida!'}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Visual Evolution Curve */}
        <section className="lg:col-span-8 bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141E18]">
                Curva de evolução
              </h2>
              <p className="text-xs text-[#526056]">
                Linha contínua mostra seus registros; linha tracejada marca seu peso desejado ({profile.targetWeightKg} kg).
              </p>
            </div>
          </div>

          {chartData.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] p-10 text-center text-sm text-[#526056]">
              Registre sua primeira pesagem ao lado para iniciar o gráfico de evolução.
            </div>
          ) : (
            <div className="h-72 w-full" data-testid="weight-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 16, right: 20, left: -4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#166534" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#166534" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8EEEA" vertical={false} />
                  <XAxis
                    dataKey="dateLabel"
                    padding={{ left: 24, right: 24 }}
                    tick={{ fontSize: 12, fill: '#526056' }}
                    axisLine={{ stroke: '#D4DDD7' }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={yDomain}
                    tick={{ fontSize: 12, fill: '#526056' }}
                    axisLine={false}
                    tickLine={false}
                    unit=" kg"
                  />
                  <Tooltip
                    formatter={(val) => [`${Number(val ?? 0).toFixed(1).replace('.', ',')} kg`, 'Peso']}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #D4DDD7',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={profile.targetWeightKg}
                    stroke="#0F766E"
                    strokeDasharray="6 4"
                    label={{
                      value: `Meta ${profile.targetWeightKg} kg`,
                      position: 'insideTopRight',
                      fill: '#0F766E',
                      fontSize: 11,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="peso"
                    stroke="#14532D"
                    strokeWidth={2.5}
                    fill="url(#weightFill)"
                    isAnimationActive={false}
                    dot={{ r: 4.5, fill: '#14532D', strokeWidth: 2, stroke: '#FFFFFF' }}
                    activeDot={{ r: 6 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* New Weight Entry Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-4 bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-bold text-[#141E18]">
              Atualizar peso
            </h2>
            <p className="text-xs text-[#526056] mt-0.5">
              Ao registrar uma nova pesagem, seu peso atual no plano é atualizado automaticamente.
            </p>
          </div>

          {error && (
            <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="space-y-3.5">
            <div>
              <label htmlFor="weight-input" className="block text-xs font-medium text-[#526056] mb-1">
                Peso (kg)
              </label>
              <input
                id="weight-input"
                type="number"
                step="0.1"
                inputMode="decimal"
                min={30}
                max={300}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-base font-semibold text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>

            <div>
              <label htmlFor="weight-date" className="block text-xs font-medium text-[#526056] mb-1">
                Data
              </label>
              <input
                id="weight-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] text-sm text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>

            <div>
              <label htmlFor="weight-note" className="block text-xs font-medium text-[#526056] mb-1">
                Observação (opcional)
              </label>
              <input
                id="weight-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex: Em jejum, pós-caminhada..."
                className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Salvando...' : 'Registrar peso'}</span>
          </button>
        </form>
      </div>

      {/* History table */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#141E18]">
          Histórico de pesagens
        </h2>

        {sortedAsc.length === 0 ? (
          <p className="text-sm text-[#526056]">Nenhum registro encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EBE7] text-xs font-medium text-[#526056]">
                  <th className="py-2.5 pr-4">Data</th>
                  <th className="py-2.5 pr-4">Peso</th>
                  <th className="py-2.5 pr-4">Variação</th>
                  <th className="py-2.5 pr-4">Observação</th>
                  <th className="py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EF] text-sm">
                {[...sortedAsc].reverse().map((entry, idx, arr) => {
                  const prev = arr[idx + 1];
                  const delta = prev ? Number((entry.weightKg - prev.weightKg).toFixed(1)) : null;
                  return (
                    <tr key={entry.id} className="hover:bg-[#F7F9F7]">
                      <td className="py-3 pr-4 font-mono tabular-nums text-[#334239] whitespace-nowrap">
                        {formatBrDate(entry.date)}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums font-semibold text-[#141E18] whitespace-nowrap">
                        {entry.weightKg.toFixed(1).replace('.', ',')} kg
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums whitespace-nowrap">
                        {delta === null ? (
                          <span className="text-[#6B7A70]">—</span>
                        ) : (
                          <span className={delta <= 0 ? 'text-[#14532D]' : 'text-[#B91C1C]'}>
                            {delta > 0 ? '+' : ''}
                            {delta.toFixed(1).replace('.', ',')} kg
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-[#526056]">
                        {entry.note || '—'}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          disabled={saving || sortedAsc.length <= 1}
                          onClick={() => onDeleteWeight(entry.id)}
                          aria-label={`Excluir pesagem de ${formatBrDate(entry.date)}`}
                          className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#6B7A70] hover:text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-30 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
