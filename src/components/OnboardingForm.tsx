import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, Calculator, Scale, Upload, Utensils } from 'lucide-react';
import type { ActivityLevel, BiologicalSex, UserProfile } from '../types';
import { calculatePlanMetrics, getBrowserTimeZone } from '../utils/nutrition';

interface OnboardingFormProps {
  onSubmit: (data: {
    name: string;
    heightCm: number;
    currentWeightKg: number;
    targetWeightKg: number;
    timeframeWeeks: number;
    age: number;
    sex: BiologicalSex;
    activityLevel: ActivityLevel;
    timezone?: string;
  }) => Promise<void>;
  onRestoreBackup: (backupPayload: unknown) => Promise<void>;
  saving: boolean;
  error: string | null;
}

export function OnboardingForm({ onSubmit, onRestoreBackup, saving, error }: OnboardingFormProps) {
  const [name, setName] = useState('');
  const [heightCm, setHeightCm] = useState('172');
  const [currentWeightKg, setCurrentWeightKg] = useState('84');
  const [targetWeightKg, setTargetWeightKg] = useState('74');
  const [timeframeWeeks, setTimeframeWeeks] = useState('16');
  const [age, setAge] = useState('32');
  const [sex, setSex] = useState<BiologicalSex>('masculino');
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>('leve');
  const [localError, setLocalError] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  async function handleRestoreFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError(null);
    if (file.size > 2 * 1024 * 1024) {
      setLocalError('O arquivo excede o tamanho máximo permitido (2 MB).');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || parsed.format !== 'pratocerto-backup') {
        setLocalError('Arquivo inválido. Envie um backup .json gerado pelo PratoCerto.');
        return;
      }
      await onRestoreBackup(parsed);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler este backup. Verifique se o arquivo .json está íntegro.'
      );
    }
  }

  const previewMetrics = useMemo(() => {
    const h = Number(heightCm);
    const cw = Number(currentWeightKg);
    const tw = Number(targetWeightKg);
    const wk = Number(timeframeWeeks);
    const ag = Number(age);
    if (
      !Number.isFinite(h) || h < 100 ||
      !Number.isFinite(cw) || cw < 30 ||
      !Number.isFinite(tw) || tw < 30 ||
      !Number.isFinite(wk) || wk < 1 ||
      !Number.isFinite(ag) || ag < 14
    ) {
      return null;
    }
    const fakeProfile: UserProfile = {
      id: 1,
      name: name || 'Você',
      heightCm: h,
      currentWeightKg: cw,
      startWeightKg: cw,
      targetWeightKg: tw,
      timeframeWeeks: wk,
      age: ag,
      sex,
      activityLevel,
      manualDailyKcal: null,
      dailyAdjustmentKcal: 0,
      adjustmentDaysRemaining: 0,
      createdAt: '',
      updatedAt: '',
    };
    return calculatePlanMetrics(fakeProfile);
  }, [name, heightCm, currentWeightKg, targetWeightKg, timeframeWeeks, age, sex, activityLevel]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    const trimmedName = name.trim();
    const h = Number(heightCm.replace(',', '.'));
    const cw = Number(currentWeightKg.replace(',', '.'));
    const tw = Number(targetWeightKg.replace(',', '.'));
    const wk = Math.round(Number(timeframeWeeks));
    const ag = Math.round(Number(age));

    if (!trimmedName) {
      setLocalError('Informe seu nome para começar.');
      return;
    }
    if (!Number.isFinite(h) || h < 100 || h > 250) {
      setLocalError('Informe sua altura em centímetros (entre 100 e 250 cm).');
      return;
    }
    if (!Number.isFinite(cw) || cw < 30 || cw > 300) {
      setLocalError('Informe um peso atual válido (entre 30 e 300 kg).');
      return;
    }
    if (!Number.isFinite(tw) || tw < 30 || tw > 300) {
      setLocalError('Informe um peso desejado válido (entre 30 e 300 kg).');
      return;
    }
    if (!Number.isFinite(wk) || wk < 1 || wk > 260) {
      setLocalError('Informe o prazo em semanas (entre 1 e 260).');
      return;
    }

    await onSubmit({
      name: trimmedName,
      heightCm: h,
      currentWeightKg: cw,
      targetWeightKg: tw,
      timeframeWeeks: wk,
      age: Number.isFinite(ag) && ag >= 14 && ag <= 100 ? ag : 32,
      sex,
      activityLevel,
      timezone: getBrowserTimeZone(),
    });
  }

  return (
    <div className="min-h-screen bg-[#F7F9F7] flex flex-col">
      <header className="border-b border-[#E3E8E4] bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <span className="font-display text-xl font-bold tracking-tight text-[#14532D] whitespace-nowrap">
            PratoCerto
          </span>
          <span className="text-xs text-[#526056]">
            Banco local SQLite · Medidas caseiras
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Left column: Value & live nutrition calculation preview */}
          <div className="lg:col-span-5 space-y-8">
            <div className="space-y-4">
              <p className="text-sm font-medium text-[#166534]">
                Meus dados iniciais
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#141E18] leading-tight [text-wrap:balance]">
                Monte seus pratos em colheres e porções, sem precisar de balança.
              </h1>
              <p className="text-[15px] leading-relaxed text-[#4B5950]">
                Informe seus dados atuais, o peso que deseja alcançar e o prazo. O aplicativo calcula suas calorias diárias divididas em proteínas, carboidratos e gorduras e ajusta seu saldo a cada refeição.
              </p>
            </div>

            {previewMetrics && (
              <div className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-[#EEF2EF] pb-4">
                  <div>
                    <p className="text-xs font-medium text-[#526056]">Meta diária estimada</p>
                    <p className="font-mono tabular-nums text-3xl font-semibold text-[#14532D] mt-1">
                      {previewMetrics.autoDailyKcal} <span className="text-base font-normal text-[#526056]">kcal/dia</span>
                    </p>
                  </div>
                  <Calculator className="w-5 h-5 text-[#166534]" aria-hidden="true" />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <p className="text-xs text-[#526056]">Proteínas</p>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#141E18] mt-0.5">
                      {previewMetrics.macros.proteinG} g
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#526056]">Carboidratos</p>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#141E18] mt-0.5">
                      {previewMetrics.macros.carbsG} g
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#526056]">Gorduras</p>
                    <p className="font-mono tabular-nums text-lg font-semibold text-[#141E18] mt-0.5">
                      {previewMetrics.macros.fatG} g
                    </p>
                  </div>
                </div>

                <div className="text-xs text-[#526056] pt-3 border-t border-[#EEF2EF] flex flex-wrap gap-x-3 gap-y-1">
                  <span>Gasto estimado: <strong className="font-mono tabular-nums text-[#141E18]">{previewMetrics.tdee} kcal</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>A perder: <strong className="font-mono tabular-nums text-[#141E18]">{previewMetrics.kgToLose.toFixed(1).replace('.', ',')} kg</strong></span>
                </div>

                {previewMetrics.warnings.aggressivePace && (
                  <p className="text-xs text-[#9A3412] bg-[#FFF7ED] border border-[#FED7AA] rounded-lg px-3 py-2">
                    Para proteger sua saúde, a meta automática foi mantida no mínimo recomendado de {previewMetrics.minRecommendedKcal} kcal/dia (prazo estimado: ~{previewMetrics.estimatedWeeksToGoal} semanas).
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3 text-sm text-[#4B5950]">
              <div className="flex items-start gap-3">
                <Utensils className="w-4 h-4 text-[#166534] mt-1 shrink-0" aria-hidden="true" />
                <span>Escolha o que tem disponível na cozinha e receba quantidades em colheres, conchas, fatias, porções e unidades.</span>
              </div>
              <div className="flex items-start gap-3">
                <Scale className="w-4 h-4 text-[#166534] mt-1 shrink-0" aria-hidden="true" />
                <span>Acompanhe o saldo de calorias do dia, a curva de peso e o ajuste automático para os próximos dias.</span>
              </div>
            </div>

            <div className="bg-white border border-[#E2E8E3] rounded-2xl p-5 space-y-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#141E18]">
                  Já tem um backup salvo?
                </h2>
                <p className="text-xs text-[#526056] mt-0.5 leading-relaxed">
                  Carregue seu arquivo <strong className="font-mono">.json</strong> do PratoCerto para recuperar todo o seu histórico e continuar o programa de onde parou.
                </p>
              </div>
              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleRestoreFileChange}
                data-testid="onboarding-restore-input"
                className="sr-only"
                aria-label="Restaurar arquivo de backup JSON"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => restoreInputRef.current?.click()}
                data-testid="onboarding-restore-button"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border-2 border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{saving ? 'Restaurando backup...' : 'Restaurar backup (.json)'}</span>
              </button>
            </div>
          </div>

          {/* Right column: Profile form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-6"
            noValidate
          >
            <div className="border-b border-[#EEF2EF] pb-4">
              <h2 className="font-display text-xl font-bold text-[#141E18]">
                Meus dados e meta de peso
              </h2>
              <p className="text-sm text-[#526056] mt-1">
                Seus dados ficam salvos localmente neste dispositivo e podem ser alterados depois na aba Plano.
              </p>
            </div>

            {(localError || error) && (
              <div
                role="alert"
                className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3"
              >
                {localError || error}
              </div>
            )}

            <div className="space-y-5">
              <div>
                <label htmlFor="onb-name" className="block text-sm font-medium text-[#1F2D24] mb-1.5">
                  Nome
                </label>
                <input
                  id="onb-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Como você gostaria de ser chamado(a)?"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="onb-height" className="block text-sm font-medium text-[#1F2D24] mb-1.5">
                    Altura (cm)
                  </label>
                  <input
                    id="onb-height"
                    type="number"
                    inputMode="decimal"
                    min={100}
                    max={250}
                    required
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="onb-current-weight" className="block text-sm font-medium text-[#1F2D24] mb-1.5">
                    Peso atual (kg)
                  </label>
                  <input
                    id="onb-current-weight"
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    min={30}
                    max={300}
                    required
                    value={currentWeightKg}
                    onChange={(e) => setCurrentWeightKg(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#EEF2EF]">
                <div>
                  <label htmlFor="onb-target-weight" className="block text-sm font-medium text-[#1F2D24] mb-1.5">
                    Qual peso você quer chegar? (kg)
                  </label>
                  <input
                    id="onb-target-weight"
                    type="number"
                    step="0.1"
                    inputMode="decimal"
                    min={30}
                    max={300}
                    required
                    value={targetWeightKg}
                    onChange={(e) => setTargetWeightKg(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="onb-weeks" className="block text-sm font-medium text-[#1F2D24] mb-1.5">
                    Em quanto tempo? (semanas)
                  </label>
                  <input
                    id="onb-weeks"
                    type="number"
                    min={1}
                    max={260}
                    required
                    value={timeframeWeeks}
                    onChange={(e) => setTimeframeWeeks(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#EEF2EF]">
                <div>
                  <label htmlFor="onb-age" className="block text-xs font-medium text-[#526056] mb-1.5">
                    Idade (anos)
                  </label>
                  <input
                    id="onb-age"
                    type="number"
                    min={14}
                    max={100}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="onb-sex" className="block text-xs font-medium text-[#526056] mb-1.5">
                    Sexo biológico
                  </label>
                  <select
                    id="onb-sex"
                    value={sex}
                    onChange={(e) => setSex(e.target.value as BiologicalSex)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  >
                    <option value="masculino">Masculino</option>
                    <option value="feminino">Feminino</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="onb-activity" className="block text-xs font-medium text-[#526056] mb-1.5">
                    Rotina diária
                  </label>
                  <select
                    id="onb-activity"
                    value={activityLevel}
                    onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] bg-white text-[#141E18] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                  >
                    <option value="sedentario">Sedentário</option>
                    <option value="leve">Atividade leve</option>
                    <option value="moderado">Moderada</option>
                    <option value="ativo">Muito ativo</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-[#14532D] text-white font-semibold text-sm hover:bg-[#166534] active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
              >
                <span>{saving ? 'Salvando dados...' : 'Definir plano e começar'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
