import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  Globe,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import type { ActivityLevel, BiologicalSex, PlanMetrics, UserProfile } from '../types';
import {
  calculatePlanMetrics,
  getBrowserTimeZone,
  MANUAL_KCAL_MAX,
  MANUAL_KCAL_MIN,
  TIMEZONE_OPTIONS,
} from '../utils/nutrition';

interface PlanViewProps {
  profile: UserProfile;
  plan: PlanMetrics;
  userTimeZone: string;
  localClockText: string;
  localTodayDate: string;
  onSetManualKcal: (kcal: number | null) => Promise<void>;
  onUpdateTimezone: (timezone: string) => Promise<void>;
  onRestoreBackup: (backupPayload: unknown) => Promise<void>;
  onSaveProfile: (data: {
    name: string;
    heightCm: number;
    currentWeightKg: number;
    targetWeightKg: number;
    timeframeWeeks: number;
    age: number;
    sex: BiologicalSex;
    activityLevel: ActivityLevel;
  }) => Promise<void>;
  saving: boolean;
}

function formatFullBrDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function PlanView({
  profile,
  plan,
  userTimeZone,
  localClockText,
  localTodayDate,
  onSetManualKcal,
  onUpdateTimezone,
  onRestoreBackup,
  onSaveProfile,
  saving,
}: PlanViewProps) {
  // Manual calorie goal state
  const [manualInput, setManualInput] = useState(
    String(profile.manualDailyKcal ?? plan.autoDailyKcal)
  );
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  // Profile edit state
  const [name, setName] = useState(profile.name);
  const [heightCm, setHeightCm] = useState(String(profile.heightCm));
  const [currentWeightKg, setCurrentWeightKg] = useState(String(profile.currentWeightKg));
  const [targetWeightKg, setTargetWeightKg] = useState(String(profile.targetWeightKg));
  const [timeframeWeeks, setTimeframeWeeks] = useState(String(profile.timeframeWeeks));
  const [age, setAge] = useState(String(profile.age));
  const [sex, setSex] = useState<BiologicalSex>(profile.sex);
  const [activityLevel, setActivityLevel] = useState<ActivityLevel>(profile.activityLevel);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  // Regional timezone state
  const [tzFeedback, setTzFeedback] = useState<string | null>(null);

  // Backup restore state
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<{
    payload: unknown;
    fileName: string;
    profileName: string;
    mealsCount: number;
    weightsCount: number;
    closuresCount: number;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);

  const browserTz = useMemo(() => getBrowserTimeZone(), []);
  const timezoneOptions = useMemo(() => {
    const list = [...TIMEZONE_OPTIONS];
    if (!list.some((o) => o.id === browserTz)) {
      list.unshift({
        id: browserTz,
        label: `Região detectada (${browserTz})`,
        shortLabel: browserTz,
      });
    }
    if (!list.some((o) => o.id === userTimeZone)) {
      list.unshift({
        id: userTimeZone,
        label: userTimeZone,
        shortLabel: userTimeZone,
      });
    }
    return list;
  }, [browserTz, userTimeZone]);

  async function handleTimezoneChange(nextTz: string) {
    setTzFeedback(null);
    await onUpdateTimezone(nextTz);
    setTzFeedback('Relógio e fuso horário atualizados para a sua região.');
  }

  async function handleBackupFilePicked(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setRestoreError(null);
    setRestoreFeedback(null);

    if (file.size > 2 * 1024 * 1024) {
      setRestoreError('O arquivo excede o tamanho máximo permitido (2 MB).');
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        parsed.format !== 'pratocerto-backup' ||
        parsed.version !== 1 ||
        !parsed.profile ||
        typeof parsed.profile !== 'object'
      ) {
        setRestoreError('Arquivo inválido. Selecione um backup .json baixado pelo PratoCerto.');
        return;
      }
      const pObj = parsed.profile as Record<string, unknown>;
      setPendingBackup({
        payload: parsed,
        fileName: file.name,
        profileName: typeof pObj.name === 'string' && pObj.name.trim() ? pObj.name.trim() : 'Usuário',
        mealsCount: Array.isArray(parsed.meals) ? parsed.meals.length : 0,
        weightsCount: Array.isArray(parsed.weights) ? parsed.weights.length : 0,
        closuresCount: Array.isArray(parsed.closures) ? parsed.closures.length : 0,
      });
    } catch {
      setRestoreError('Não foi possível ler este arquivo. Verifique se é um arquivo .json válido do PratoCerto.');
    }
  }

  async function handleConfirmRestore() {
    if (!pendingBackup) return;
    setRestoreError(null);
    setRestoreFeedback(null);
    try {
      await onRestoreBackup(pendingBackup.payload);
      setRestoreFeedback(
        `Backup "${pendingBackup.fileName}" restaurado com sucesso! Todos os seus dados foram recuperados para continuar o programa.`
      );
      setPendingBackup(null);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Erro ao restaurar o backup.');
    }
  }

  useEffect(() => {
    setManualInput(String(profile.manualDailyKcal ?? plan.autoDailyKcal));
  }, [profile.manualDailyKcal, plan.autoDailyKcal]);

  useEffect(() => {
    setName(profile.name);
    setHeightCm(String(profile.heightCm));
    setCurrentWeightKg(String(profile.currentWeightKg));
    setTargetWeightKg(String(profile.targetWeightKg));
    setTimeframeWeeks(String(profile.timeframeWeeks));
    setAge(String(profile.age));
    setSex(profile.sex);
    setActivityLevel(profile.activityLevel);
  }, [profile]);

  // Live preview of manual calorie input
  const previewManualPlan = useMemo(() => {
    const parsed = Math.round(Number(manualInput));
    if (!Number.isFinite(parsed) || parsed < MANUAL_KCAL_MIN || parsed > MANUAL_KCAL_MAX) {
      return null;
    }
    return calculatePlanMetrics({
      ...profile,
      manualDailyKcal: parsed,
      dailyAdjustmentKcal: 0,
      adjustmentDaysRemaining: 0,
    });
  }, [manualInput, profile]);

  async function handleApplyManual(e: React.FormEvent) {
    e.preventDefault();
    setManualError(null);
    setManualFeedback(null);
    const parsed = Math.round(Number(manualInput));
    if (!Number.isFinite(parsed) || parsed < MANUAL_KCAL_MIN || parsed > MANUAL_KCAL_MAX) {
      setManualError(`Digite um valor entre ${MANUAL_KCAL_MIN} e ${MANUAL_KCAL_MAX} kcal.`);
      return;
    }
    await onSetManualKcal(parsed);
    setManualFeedback(
      `Meta manual de ${parsed} kcal/dia aplicada. Os macros e a meta de hoje foram atualizados sem apagar seus lançamentos.`
    );
  }

  async function handleRestoreAuto() {
    setManualError(null);
    setManualFeedback(null);
    await onSetManualKcal(null);
    setManualFeedback(
      `Meta restaurada para o cálculo automático do app (${plan.autoDailyKcal} kcal/dia).`
    );
  }

  async function handleSubmitProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileFeedback(null);

    const trimmedName = name.trim();
    const h = Number(heightCm.replace(',', '.'));
    const cw = Number(currentWeightKg.replace(',', '.'));
    const tw = Number(targetWeightKg.replace(',', '.'));
    const wk = Math.round(Number(timeframeWeeks));
    const ag = Math.round(Number(age));

    if (!trimmedName) {
      setProfileError('Informe seu nome.');
      return;
    }
    if (!Number.isFinite(h) || h < 100 || h > 250) {
      setProfileError('Altura deve estar entre 100 e 250 cm.');
      return;
    }
    if (!Number.isFinite(cw) || cw < 30 || cw > 300) {
      setProfileError('Peso atual inválido.');
      return;
    }
    if (!Number.isFinite(tw) || tw < 30 || tw > 300) {
      setProfileError('Peso desejado inválido.');
      return;
    }
    if (!Number.isFinite(wk) || wk < 1 || wk > 260) {
      setProfileError('Prazo deve estar entre 1 e 260 semanas.');
      return;
    }

    await onSaveProfile({
      name: trimmedName,
      heightCm: h,
      currentWeightKg: cw,
      targetWeightKg: tw,
      timeframeWeeks: wk,
      age: Number.isFinite(ag) && ag >= 14 && ag <= 100 ? ag : profile.age,
      sex,
      activityLevel,
    });
    setProfileFeedback('Seus dados foram atualizados com sucesso.');
  }

  const activePreview = previewManualPlan ?? plan;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18]">
            Plano calórico e meus dados
          </h1>
          <p className="text-sm text-[#526056] mt-1">
            Defina sua própria meta diária ou deixe o app calcular automaticamente a partir do seu objetivo de peso.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Manual Daily Calorie Target Card */}
        <section className="lg:col-span-7 bg-white border border-[#E2E8E3] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="border-b border-[#EEF2EF] pb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141E18]">
                Calorias diárias definidas por você
              </h2>
              <p className="text-xs text-[#526056] mt-1">
                Digite um valor entre 1.000 e 6.000 kcal. O app refaz proteínas, carboidratos e gorduras e atualiza hoje sem apagar o que já foi lançado.
              </p>
            </div>
            <span className="text-xs font-semibold text-[#14532D]">
              {plan.isManual ? 'Modo manual ativo' : 'Cálculo automático ativo'}
            </span>
          </div>

          <form onSubmit={handleApplyManual} className="space-y-5">
            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="manual-kcal-input"
                  className="block text-sm font-medium text-[#1F2D24] mb-1.5"
                >
                  Sua meta diária (kcal)
                </label>
                <input
                  id="manual-kcal-input"
                  type="number"
                  inputMode="numeric"
                  min={MANUAL_KCAL_MIN}
                  max={MANUAL_KCAL_MAX}
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-lg font-semibold text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[48px] px-5 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors whitespace-nowrap"
              >
                Aplicar meta diária
              </button>
            </div>

            {manualError && (
              <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3.5 py-2.5">
                {manualError}
              </p>
            )}

            {manualFeedback && (
              <div
                role="status"
                className="text-xs text-[#14532D] bg-[#F2F7F3] border border-[#D4E4D8] rounded-xl px-3.5 py-2.5 flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{manualFeedback}</span>
              </div>
            )}

            {/* Dynamic safety warnings */}
            {activePreview.warnings.belowMinimum && (
              <div
                role="alert"
                className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-[#9A3412]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Atenção: esta meta está abaixo do mínimo recomendado para o seu perfil (
                  <strong className="font-mono tabular-nums">
                    {activePreview.minRecommendedKcal} kcal/dia
                  </strong>
                  ). Metas muito baixas dificultam a adesão e reduzem massa magra.
                </span>
              </div>
            )}

            {activePreview.warnings.noWeightLoss && (
              <div
                role="alert"
                className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-[#991B1B]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Com esta meta diária você não perderia peso, pois ela iguala ou supera seu gasto calórico estimado de{' '}
                  <strong className="font-mono tabular-nums">{activePreview.tdee} kcal/dia</strong>.
                </span>
              </div>
            )}

            {/* Live macro split & time-to-goal preview */}
            <div className="bg-[#F7F9F7] border border-[#E5EBE7] rounded-xl p-5 space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="text-xs text-[#526056]">Proteínas (30%)</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-[#141E18] mt-0.5">
                    {activePreview.macros.proteinG} g
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#526056]">Carboidratos (45%)</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-[#141E18] mt-0.5">
                    {activePreview.macros.carbsG} g
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#526056]">Gorduras (25%)</p>
                  <p className="font-mono tabular-nums text-xl font-semibold text-[#141E18] mt-0.5">
                    {activePreview.macros.fatG} g
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E8E3] text-sm text-[#334239] space-y-1">
                {activePreview.kgToLose <= 0 ? (
                  <p>Você já atingiu ou superou o peso desejado ({profile.targetWeightKg} kg).</p>
                ) : activePreview.estimatedDaysToGoal !== null ? (
                  <p>
                    Nesse ritmo (déficit de{' '}
                    <strong className="font-mono tabular-nums">
                      {activePreview.dailyDeficitKcal} kcal/dia
                    </strong>
                    ), você chega a{' '}
                    <strong className="font-mono tabular-nums">{profile.targetWeightKg} kg</strong> em
                    aproximadamente{' '}
                    <strong className="font-mono tabular-nums text-[#14532D]">
                      {activePreview.estimatedWeeksToGoal} semanas ({activePreview.estimatedDaysToGoal} dias)
                    </strong>
                    .
                  </p>
                ) : (
                  <p className="text-[#991B1B]">
                    Sem previsão de emagrecimento neste valor calórico.
                  </p>
                )}
                <p className="text-xs text-[#526056]">
                  Cálculo automático sugerido pelo app:{' '}
                  <span className="font-mono tabular-nums">{plan.autoDailyKcal} kcal/dia</span> · Gasto
                  diário estimado: <span className="font-mono tabular-nums">{plan.tdee} kcal/dia</span>
                </p>
              </div>
            </div>

            {plan.isManual && (
              <button
                type="button"
                disabled={saving}
                onClick={handleRestoreAuto}
                className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#F2F7F3] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Voltar ao cálculo automático</span>
              </button>
            )}
          </form>
        </section>

        {/* Right column: Regional Clock, Backup & Restore, Profile Summary */}
        <div className="lg:col-span-5 space-y-6">
          {/* Regional Clock & Midnight Auto-Close Card */}
          <section
            id="plan-timezone-section"
            className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2EF] pb-3.5">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141E18] flex items-center gap-2">
                  <Clock className="w-5 h-5 text-[#14532D] shrink-0" aria-hidden="true" />
                  <span>Relógio da sua região</span>
                </h2>
                <p className="text-xs text-[#526056] mt-1 leading-relaxed">
                  Às <strong>00:00</strong> deste horário, o dia atual é encerrado automaticamente e o próximo dia é iniciado.
                </p>
              </div>
              <div className="text-right shrink-0">
                <p
                  data-testid="plan-live-clock"
                  className="font-mono tabular-nums text-xl font-bold text-[#14532D]"
                >
                  {localClockText}
                </p>
                <p className="font-mono tabular-nums text-xs text-[#526056]">
                  {formatFullBrDate(localTodayDate)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="plan-timezone-select"
                  className="block text-xs font-medium text-[#526056] mb-1.5"
                >
                  Fuso horário / região
                </label>
                <select
                  id="plan-timezone-select"
                  data-testid="plan-timezone-select"
                  value={userTimeZone}
                  disabled={saving}
                  onChange={(e) => handleTimezoneChange(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#D4DDD7] bg-white text-sm font-medium text-[#141E18] hover:border-[#14532D] focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                >
                  {timezoneOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {userTimeZone !== browserTz && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleTimezoneChange(browserTz)}
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] hover:bg-[#E4EFE7] hover:border-[#14532D] text-xs font-semibold text-[#14532D] inline-flex items-center justify-center gap-1.5"
                >
                  <Globe className="w-4 h-4" aria-hidden="true" />
                  <span>Usar região automática do dispositivo ({browserTz})</span>
                </button>
              )}

              {tzFeedback && (
                <p
                  role="status"
                  className="text-xs text-[#14532D] bg-[#F2F7F3] border border-[#D4E4D8] rounded-xl px-3 py-2 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{tzFeedback}</span>
                </p>
              )}
            </div>
          </section>

          {/* Complete Backup & Restore card */}
          <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#141E18] flex items-center gap-2">
                <FileJson className="w-5 h-5 text-[#14532D] shrink-0" aria-hidden="true" />
                <span>Backup e restauração</span>
              </h2>
              <p className="text-xs text-[#526056] mt-1 leading-relaxed">
                Baixe um backup completo com seu perfil, refeições, fechamentos e histórico de peso. Você pode carregar esse arquivo a qualquer momento para recuperar seus dados e continuar o programa.
              </p>
            </div>

            <div className="space-y-2.5">
              <a
                href={`/api/backup/export?tz=${encodeURIComponent(userTimeZone)}`}
                download
                data-testid="download-json-backup-link"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Baixar backup completo (.json)</span>
              </a>

              <input
                ref={restoreInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleBackupFilePicked}
                data-testid="plan-restore-input"
                className="sr-only"
                aria-label="Selecionar arquivo de backup JSON para restaurar"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => restoreInputRef.current?.click()}
                data-testid="plan-restore-button"
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] hover:shadow-sm inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Restaurar backup (.json)</span>
              </button>

              {pendingBackup && (
                <div
                  data-testid="restore-confirm-box"
                  className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-4 space-y-3"
                >
                  <div className="space-y-1 text-xs text-[#78350F]">
                    <p className="font-semibold text-sm">Confirmar restauração do backup?</p>
                    <p>
                      Arquivo: <strong>{pendingBackup.fileName}</strong>
                    </p>
                    <p>
                      Perfil: <strong>{pendingBackup.profileName}</strong> · {pendingBackup.mealsCount} refeições · {pendingBackup.closuresCount} fechamentos · {pendingBackup.weightsCount} pesagens
                    </p>
                    <p>
                      Os dados atuais serão substituídos pelos dados deste arquivo para continuar de onde parou.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleConfirmRestore}
                      data-testid="confirm-restore-button"
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534]"
                    >
                      {saving ? 'Restaurando...' : 'Confirmar e continuar programa'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingBackup(null)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-xs font-medium text-[#1F2D24] hover:bg-[#E9EFEA]"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {restoreError && (
                <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3 py-2">
                  {restoreError}
                </p>
              )}

              {restoreFeedback && (
                <p
                  role="status"
                  data-testid="restore-success-banner"
                  className="text-xs text-[#14532D] bg-[#F2F7F3] border border-[#D4E4D8] rounded-xl px-3 py-2 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{restoreFeedback}</span>
                </p>
              )}

              <div className="pt-2 border-t border-[#EEF2EF]">
                <a
                  href={`/api/export/csv?tz=${encodeURIComponent(userTimeZone)}`}
                  download
                  className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#1F2D24] text-white text-xs font-semibold hover:bg-[#2F4136] inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Exportar planilha em CSV (Excel)</span>
                </a>
              </div>
            </div>
          </section>

          {/* Edit personal data */}
          <form
            onSubmit={handleSubmitProfile}
            className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4"
          >
            <div className="border-b border-[#EEF2EF] pb-3">
              <h2 className="font-display text-lg font-bold text-[#141E18]">
                Meus dados
              </h2>
              <p className="text-xs text-[#526056] mt-0.5">
                Atualize seus dados pessoais ou o prazo do objetivo.
              </p>
            </div>

            {profileError && (
              <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {profileError}
              </p>
            )}
            {profileFeedback && (
              <p role="status" className="text-xs text-[#14532D] bg-[#F2F7F3] border border-[#D4E4D8] rounded-lg px-3 py-2">
                {profileFeedback}
              </p>
            )}

            <div className="space-y-3.5">
              <div>
                <label htmlFor="plan-name" className="block text-xs font-medium text-[#526056] mb-1">
                  Nome
                </label>
                <input
                  id="plan-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-height" className="block text-xs font-medium text-[#526056] mb-1">
                    Altura (cm)
                  </label>
                  <input
                    id="plan-height"
                    type="number"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="plan-current" className="block text-xs font-medium text-[#526056] mb-1">
                    Peso atual (kg)
                  </label>
                  <input
                    id="plan-current"
                    type="number"
                    step="0.1"
                    value={currentWeightKg}
                    onChange={(e) => setCurrentWeightKg(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plan-target" className="block text-xs font-medium text-[#526056] mb-1">
                    Peso desejado (kg)
                  </label>
                  <input
                    id="plan-target"
                    type="number"
                    step="0.1"
                    value={targetWeightKg}
                    onChange={(e) => setTargetWeightKg(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
                <div>
                  <label htmlFor="plan-weeks" className="block text-xs font-medium text-[#526056] mb-1">
                    Prazo (semanas)
                  </label>
                  <input
                    id="plan-weeks"
                    type="number"
                    value={timeframeWeeks}
                    onChange={(e) => setTimeframeWeeks(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="plan-age" className="block text-xs font-medium text-[#526056] mb-1">
                    Idade
                  </label>
                  <input
                    id="plan-age"
                    type="number"
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full h-10 px-2.5 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="plan-sex" className="block text-xs font-medium text-[#526056] mb-1">
                    Sexo
                  </label>
                  <select
                    id="plan-sex"
                    value={sex}
                    onChange={(e) => setSex(e.target.value as BiologicalSex)}
                    className="w-full h-10 px-2 rounded-xl border border-[#D4DDD7] text-sm bg-white"
                  >
                    <option value="masculino">Masc.</option>
                    <option value="feminino">Fem.</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="plan-activity" className="block text-xs font-medium text-[#526056] mb-1">
                    Rotina
                  </label>
                  <select
                    id="plan-activity"
                    value={activityLevel}
                    onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
                    className="w-full h-10 px-2 rounded-xl border border-[#D4DDD7] text-sm bg-white"
                  >
                    <option value="sedentario">Sedent.</option>
                    <option value="leve">Leve</option>
                    <option value="moderado">Moderada</option>
                    <option value="ativo">Ativa</option>
                  </select>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#14532D] text-[#14532D] bg-white hover:bg-[#F2F7F3] text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
              <span>Salvar alterações dos dados</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
