import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Minus,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { FoodItem, MealLog, MealType, PlateItem } from '../types';
import { FOOD_GROUPS, formatQuantityLabel, isGramUnit, MEAL_TYPE_META } from '../data/foods';
import {
  addFreeFoodToPlate,
  addManualFoodsToPlate,
  adjustPlateItemQuantity,
  assemblePlateWithAllSelected,
  computePlateTotals,
  normalizeLegacyMealItems,
  parseQuantityInput,
  setPlateItemQuantity,
} from '../utils/mealBuilder';
import { computeDayConsumption, computeMealTargetKcal } from '../utils/nutrition';

type BuilderTab = 'alimentos' | 'ajuste' | 'prato';

interface MealBuilderViewProps {
  mode: MealType;
  editingMeal: MealLog | null;
  allFoods: FoodItem[];
  todayMeals: MealLog[];
  dailyTargetKcal: number;
  onSave: (payload: {
    editingMealId?: number;
    mealType: MealType;
    label: string;
    items: PlateItem[];
  }) => Promise<void>;
  onDelete?: (mealId: number) => Promise<void>;
  onCancel: () => void;
  saving: boolean;
}

function formatEditableQuantity(quantity: number, isGrams: boolean): string {
  if (isGrams) {
    return String(Math.round(quantity));
  }
  const rounded = Math.round(quantity * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

export function MealBuilderView({
  mode,
  editingMeal,
  allFoods,
  todayMeals,
  dailyTargetKcal,
  onSave,
  onDelete,
  onCancel,
  saving,
}: MealBuilderViewProps) {
  const isOffPlan = mode === 'fora_do_plano';
  const isEditing = Boolean(editingMeal);

  const initialPlate = useMemo(
    () => (editingMeal ? normalizeLegacyMealItems(editingMeal) : []),
    [editingMeal]
  );

  const [activeTab, setActiveTab] = useState<BuilderTab>(isEditing ? 'ajuste' : 'alimentos');
  const [plate, setPlate] = useState<PlateItem[]>(initialPlate);
  const [selectedFoodIds, setSelectedFoodIds] = useState<string[]>(() =>
    initialPlate.map((i) => i.foodId).filter((id): id is string => Boolean(id))
  );
  const [filterText, setFilterText] = useState('');

  // Local draft strings while the user is typing a number/decimal (e.g. "0,5" or "0,3")
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});

  // Free food ("Alimento livre") form state
  const [freeName, setFreeName] = useState('');
  const [freeKcal, setFreeKcal] = useState('');
  const [freeError, setFreeError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Exclude old version of the meal being edited so remaining calories never double count
  const dayWithoutCurrent = useMemo(
    () => computeDayConsumption(dailyTargetKcal, todayMeals, editingMeal?.id ?? null),
    [dailyTargetKcal, todayMeals, editingMeal]
  );

  const mealTargetKcal = useMemo(
    () => computeMealTargetKcal(mode, dailyTargetKcal, dayWithoutCurrent.remainingKcal),
    [mode, dailyTargetKcal, dayWithoutCurrent.remainingKcal]
  );

  const plateTotals = useMemo(() => computePlateTotals(plate), [plate]);

  // Real-time remaining calories for today including current plate
  const liveRemainingToday = Math.round(
    dayWithoutCurrent.remainingKcal - plateTotals.totalKcal
  );

  const exceedsMealTarget = !isOffPlan && plateTotals.totalKcal > mealTargetKcal;
  const excessOverMeal = plateTotals.totalKcal - mealTargetKcal;

  const selectedFoods = useMemo(() => {
    const idSet = new Set(selectedFoodIds);
    return allFoods.filter((f) => idSet.has(f.id));
  }, [allFoods, selectedFoodIds]);

  const freePlateItems = useMemo(() => plate.filter((item) => item.isFree), [plate]);

  const filteredByGroup = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return FOOD_GROUPS.map((group) => ({
      ...group,
      foods: allFoods.filter(
        (f) => f.group === group.id && (!q || f.name.toLowerCase().includes(q))
      ),
    })).filter((g) => g.foods.length > 0);
  }, [allFoods, filterText]);

  function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function toggleFoodSelection(foodId: string) {
    setStepError(null);
    setSelectedFoodIds((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [...prev, foodId]
    );
  }

  /**
   * Builds proportional whole-integer quantities for all selected foods
   * (or 1 integer unit per item in off-plan mode), preserving free foods.
   */
  function buildProportionalPlate(preserveExistingIfUnchanged: boolean): boolean {
    setStepError(null);
    const existingFree = plate.filter((item) => item.isFree);

    if (selectedFoods.length === 0 && existingFree.length === 0) {
      setStepError('Marque ao menos um alimento ou lance um alimento livre antes de continuar.');
      return false;
    }

    if (selectedFoods.length === 0) {
      // Only free foods exist on the plate
      setPlate(existingFree);
      setQuantityDrafts({});
      return true;
    }

    const currentFoodIds = plate
      .filter((item) => !item.isFree && item.foodId)
      .map((item) => item.foodId!);

    const selectionMatchesPlate =
      currentFoodIds.length === selectedFoods.length &&
      selectedFoods.every((food) => currentFoodIds.includes(food.id));

    if (preserveExistingIfUnchanged && selectionMatchesPlate) {
      return true;
    }

    if (isOffPlan) {
      const existingByFoodId = new Map(
        plate.filter((i) => !i.isFree && i.foodId).map((i) => [i.foodId!, i])
      );
      const nextFoods = selectedFoods.map(
        (food) => existingByFoodId.get(food.id) ?? addManualFoodsToPlate([], [food])[0]
      );
      setPlate([...nextFoods, ...existingFree]);
      setQuantityDrafts({});
      return true;
    }

    const freeKcalTotal = existingFree.reduce(
      (sum, item) => sum + item.kcalPerUnit * item.quantity,
      0
    );
    const budgetForSelected = Math.max(150, Math.round(mealTargetKcal - freeKcalTotal));
    const assembled = assemblePlateWithAllSelected(selectedFoods, budgetForSelected);
    setPlate([...assembled, ...existingFree]);
    setQuantityDrafts({});
    return true;
  }

  function handleBuildPlateFromTop() {
    if (buildProportionalPlate(false)) {
      setActiveTab('ajuste');
      scrollToTop();
    }
  }

  function handleOpenAdjustTab() {
    if (buildProportionalPlate(true)) {
      setActiveTab('ajuste');
      scrollToTop();
    }
  }

  function handleRecalculateProportional() {
    buildProportionalPlate(false);
  }

  function handleOpenFinalPlateTab() {
    setStepError(null);
    if (plate.length === 0) {
      setStepError('Adicione pelo menos um alimento ao prato antes de avançar.');
      return;
    }
    setActiveTab('prato');
    scrollToTop();
  }

  function handleAdjustQty(itemId: string, delta: number) {
    setQuantityDrafts((prev) => {
      if (!(itemId in prev)) return prev;
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
    setPlate((prev) => {
      const updated = adjustPlateItemQuantity(prev, itemId, delta);
      const removed = prev.find((i) => i.id === itemId && !updated.some((u) => u.id === itemId));
      if (removed?.foodId) {
        setSelectedFoodIds((ids) => ids.filter((id) => id !== removed.foodId));
      }
      return updated;
    });
  }

  function handleRemoveItem(itemId: string) {
    setQuantityDrafts((prev) => {
      if (!(itemId in prev)) return prev;
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
    setPlate((prev) => {
      const target = prev.find((i) => i.id === itemId);
      if (target?.foodId) {
        setSelectedFoodIds((ids) => ids.filter((id) => id !== target.foodId));
      }
      return prev.filter((i) => i.id !== itemId);
    });
  }

  function handleQuantityInputChange(item: PlateItem, rawValue: string) {
    // Allow digits, comma, or dot while typing
    const cleaned = rawValue.replace(/[^0-9.,]/g, '');
    setQuantityDrafts((prev) => ({ ...prev, [item.id]: cleaned }));

    const parsed = parseQuantityInput(cleaned);
    if (parsed !== null && parsed > 0) {
      setPlate((prev) => setPlateItemQuantity(prev, item.id, parsed));
    }
  }

  function handleQuantityInputCommit(item: PlateItem) {
    const draft = quantityDrafts[item.id];
    setQuantityDrafts((prev) => {
      if (!(item.id in prev)) return prev;
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });

    if (draft === undefined) return;
    const parsed = parseQuantityInput(draft);
    if (parsed === null) {
      return;
    }
    if (parsed === 0) {
      handleRemoveItem(item.id);
      return;
    }
    setPlate((prev) => setPlateItemQuantity(prev, item.id, parsed));
  }

  function handleAddFreeFood(e: React.FormEvent) {
    e.preventDefault();
    setFreeError(null);
    setStepError(null);
    const trimmed = freeName.trim();
    const kcal = Math.round(Number(freeKcal.replace(',', '.')));
    if (!trimmed) {
      setFreeError('Informe o nome do alimento livre.');
      return;
    }
    if (!Number.isFinite(kcal) || kcal <= 0 || kcal > 5000) {
      setFreeError('Informe as calorias (entre 1 e 5.000 kcal).');
      return;
    }
    setPlate((prev) => addFreeFoodToPlate(prev, trimmed, kcal));
    setFreeName('');
    setFreeKcal('');
  }

  async function handleSaveMeal() {
    setStepError(null);
    if (plate.length === 0) {
      setStepError('Adicione pelo menos um alimento ao prato antes de salvar.');
      return;
    }
    await onSave({
      editingMealId: editingMeal?.id,
      mealType: mode,
      label: editingMeal?.label ?? MEAL_TYPE_META[mode].label,
      items: plate,
    });
  }

  async function handleDeleteMeal() {
    if (!editingMeal || !onDelete) return;
    await onDelete(editingMeal.id);
  }

  const webSearchTerm = freeName.trim() || filterText.trim();
  const fatSecretUrl = webSearchTerm
    ? `https://www.fatsecret.com.br/calorias-nutri%C3%A7%C3%A3o/search?q=${encodeURIComponent(webSearchTerm)}`
    : 'https://www.fatsecret.com.br/calorias-nutri%C3%A7%C3%A3o/';
  const vitatUrl = webSearchTerm
    ? `https://vitat.com.br/alimentacao/busca-de-alimentos/?q=${encodeURIComponent(webSearchTerm)}`
    : 'https://vitat.com.br/alimentacao/busca-de-alimentos';

  const title = isEditing
    ? `Editar ${editingMeal!.label}`
    : isOffPlan
      ? 'Comeu algo fora do plano?'
      : `Montar ${MEAL_TYPE_META[mode].label}`;

  const totalChosenCount = selectedFoodIds.length + freePlateItems.length;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Top context bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-sm font-semibold text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Voltar</span>
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#141E18]">
              {title}
            </h1>
            <p className="text-sm text-[#526056]">
              {isOffPlan
                ? 'Escolha os alimentos consumidos, ajuste as quantidades e salve.'
                : 'Escolha os alimentos e deixe o app calcular as quantidades proporcionais à meta.'}
            </p>
          </div>
        </div>
      </div>

      {/* Live calorie status strip */}
      <div className="bg-white border border-[#E2E8E3] rounded-2xl p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs text-[#526056]">Prato atual</p>
          <p
            data-testid="plate-total-kcal"
            className="font-mono tabular-nums text-xl font-semibold text-[#141E18] mt-0.5"
          >
            {plateTotals.totalKcal} kcal
          </p>
        </div>
        {!isOffPlan && (
          <div>
            <p className="text-xs text-[#526056]">Meta desta refeição</p>
            <p className="font-mono tabular-nums text-xl font-semibold text-[#14532D] mt-0.5">
              {mealTargetKcal} kcal
            </p>
          </div>
        )}
        <div className={isOffPlan ? '' : 'col-span-2 sm:col-span-1'}>
          <p className="text-xs text-[#526056]">Ainda posso consumir hoje</p>
          <p
            data-testid="live-remaining-kcal"
            className={`font-mono tabular-nums text-xl font-semibold mt-0.5 ${
              liveRemainingToday < 0 ? 'text-[#B91C1C]' : 'text-[#14532D]'
            }`}
          >
            {liveRemainingToday} kcal
          </p>
        </div>
      </div>

      {/* 3-Step Intuitive Tab Bar */}
      <div
        role="tablist"
        aria-label="Etapas de montagem do prato"
        className="grid grid-cols-3 gap-2 bg-white border border-[#E2E8E3] rounded-2xl p-1.5"
      >
        {[
          { id: 'alimentos' as BuilderTab, step: '1', label: 'Alimentos' },
          { id: 'ajuste' as BuilderTab, step: '2', label: 'Ajuste as quantidades' },
          { id: 'prato' as BuilderTab, step: '3', label: 'Prato montado' },
        ].map((tab) => {
          const isCurrent = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => {
                if (tab.id === 'alimentos') {
                  setStepError(null);
                  setActiveTab('alimentos');
                } else if (tab.id === 'ajuste') {
                  handleOpenAdjustTab();
                } else {
                  if (plate.length === 0 && totalChosenCount > 0) {
                    if (buildProportionalPlate(true)) {
                      setActiveTab('prato');
                    }
                  } else {
                    handleOpenFinalPlateTab();
                  }
                }
              }}
              className={`min-h-[46px] px-2.5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-center leading-tight flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 ${
                isCurrent
                  ? 'bg-[#14532D] text-white shadow-xs'
                  : 'bg-transparent text-[#526056] hover:bg-[#F2F7F3] hover:text-[#141E18]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full text-xs font-mono inline-flex items-center justify-center shrink-0 ${
                  isCurrent ? 'bg-white/20 text-white' : 'bg-[#EEF2EF] text-[#14532D]'
                }`}
              >
                {tab.step}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {stepError && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-sm text-[#991B1B]"
        >
          {stepError}
        </div>
      )}

      {exceedsMealTarget && activeTab !== 'alimentos' && (
        <div
          role="alert"
          className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm text-[#9A3412]"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Este prato passou em{' '}
            <strong className="font-mono tabular-nums">{excessOverMeal} kcal</strong> da meta sugerida ({mealTargetKcal} kcal). Você pode reduzir alguma quantidade (inclusive digitando decimais como 0,5 ou 0,3) ou salvar assim mesmo.
          </span>
        </div>
      )}

      {/* TAB 1: Escolher alimentos + Alimento Livre + Botão "Ajuste as quantidades" no final */}
      {activeTab === 'alimentos' && (
        <div className="space-y-6">
          <section className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141E18]">
                  Alimentos disponíveis
                </h2>
                <p className="text-sm text-[#526056]">
                  {selectedFoodIds.length} selecionado(s) · Estimativas médias por porção caseira
                </p>
              </div>
              <div className="relative w-full sm:w-60">
                <Search
                  className="w-4 h-4 text-[#6B7A70] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Filtrar alimentos da lista"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Filtrar lista..."
                  className="w-full h-11 pl-9 pr-3 rounded-xl border border-[#D4DDD7] text-sm bg-[#F7F9F7] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>
            </div>

            {/* Primary "Montar prato" button at the top, just as requested */}
            <div className="pb-4 border-b border-[#EEF2EF]">
              <button
                type="button"
                onClick={handleBuildPlateFromTop}
                data-testid="build-plate-top-btn"
                className="w-full sm:w-auto min-h-[48px] px-6 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center justify-center gap-2"
              >
                <Utensils className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Montar prato
                  {selectedFoodIds.length > 0 ? ` (${selectedFoodIds.length})` : ''}
                </span>
              </button>
            </div>

            {/* Food groups */}
            <div className="space-y-6">
              {filteredByGroup.map((group) => (
                <div key={group.id} className="space-y-2.5">
                  <div>
                    <h3 className="text-base font-bold text-[#141E18]">{group.label}</h3>
                    <p className="text-xs text-[#6B7A70]">{group.description}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {group.foods.map((food) => {
                      const checked = selectedFoodIds.includes(food.id);
                      const isGrams = isGramUnit(food.unitSingular);
                      const referenceLabel = isGrams
                        ? '100 g'
                        : `1 ${food.unitSingular}${food.unitHint ? ` (${food.unitHint})` : ''}`;
                      const referenceKcal = isGrams
                        ? Math.round(food.kcalPerUnit * 100)
                        : food.kcalPerUnit;
                      return (
                        <button
                          key={food.id}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => toggleFoodSelection(food.id)}
                          className={`min-h-[54px] text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-2.5 ${
                            checked
                              ? 'border-[#14532D] bg-[#EBF5EE] hover:bg-[#DCECE0]'
                              : 'border-[#E5EBE7] bg-white hover:bg-[#F4F8F5] hover:border-[#94B49F]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                checked
                                  ? 'bg-[#14532D] border-[#14532D] text-white'
                                  : 'border-[#C5D3C9] bg-white'
                              }`}
                              aria-hidden="true"
                            >
                              {checked && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#141E18] truncate">
                                {food.name}
                              </p>
                              <p className="text-xs text-[#526056] truncate">
                                {referenceLabel} ·{' '}
                                <span className="font-mono tabular-nums">{referenceKcal} kcal</span>
                              </p>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Alimento Livre Card */}
          <form
            onSubmit={handleAddFreeFood}
            className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#141E18]">
                Alimento livre
              </h2>
              <p className="text-sm text-[#526056] mt-0.5">
                Adicione qualquer alimento fora da lista pelo nome e calorias. Itens livres entram nas calorias do dia, mas não nos gramas de proteína, carboidrato e gordura.
              </p>
            </div>

            {freeError && (
              <p role="alert" className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {freeError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7">
                <label htmlFor="free-food-name" className="block text-sm font-medium text-[#526056] mb-1">
                  Nome do alimento
                </label>
                <input
                  id="free-food-name"
                  type="text"
                  value={freeName}
                  onChange={(e) => setFreeName(e.target.value)}
                  placeholder="Ex: Pão de queijo, fatia de pizza..."
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>
              <div className="sm:col-span-5">
                <label htmlFor="free-food-kcal" className="block text-sm font-medium text-[#526056] mb-1">
                  Calorias (kcal)
                </label>
                <input
                  id="free-food-kcal"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={5000}
                  value={freeKcal}
                  onChange={(e) => setFreeKcal(e.target.value)}
                  placeholder="Ex: 180"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#D4DDD7] font-mono tabular-nums text-sm focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                className="min-h-[46px] px-5 py-2.5 rounded-xl border-2 border-[#1F2D24] bg-white text-[#1F2D24] text-sm font-semibold hover:bg-[#1F2D24] hover:text-white inline-flex items-center gap-2"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Lançar alimento livre</span>
              </button>
            </div>

            {freePlateItems.length > 0 && (
              <div className="rounded-xl bg-[#F2F7F3] border border-[#D4E4D8] p-3.5 space-y-2">
                <p className="text-xs font-semibold text-[#14532D]">
                  Alimentos livres adicionados ({freePlateItems.length}):
                </p>
                <ul className="space-y-1.5 text-sm text-[#1F2D24]">
                  {freePlateItems.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2">
                      <span>
                        {item.name} ·{' '}
                        <strong className="font-mono tabular-nums">
                          {Math.round(item.kcalPerUnit * item.quantity)} kcal
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        className="text-xs font-semibold text-[#B91C1C] hover:underline px-2 py-1 rounded-lg hover:bg-[#FEF2F2]"
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Direct web lookup for calories and nutrients (zero API) */}
            <div className="pt-4 border-t border-[#EEF2EF] space-y-2.5">
              <p className="text-sm font-medium text-[#526056]">
                Pesquisar calorias e nutrientes na web (sem API)
                {webSearchTerm ? ` para "${webSearchTerm}"` : ''}:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={fatSecretUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] text-sm font-semibold text-[#14532D] hover:bg-[#EAF3ED] hover:border-[#14532D] inline-flex items-center gap-1.5"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Pesquisar no FatSecret</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <a
                  href={vitatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] text-sm font-semibold text-[#14532D] hover:bg-[#EAF3ED] hover:border-[#14532D] inline-flex items-center gap-1.5"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Pesquisar no Vitat</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </form>

          {/* Bottom CTA right after "Alimento livre": "Ajuste as quantidades" */}
          <div className="bg-white border border-[#D4E4D8] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="font-display text-base font-bold text-[#141E18]">
                Pronto para conferir as porções?
              </p>
              <p className="text-sm text-[#526056]">
                {totalChosenCount > 0
                  ? `${totalChosenCount} item(ns) selecionado(s) para calcular proporcionalmente às calorias.`
                  : 'Marque os alimentos acima ou lance um alimento livre.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleOpenAdjustTab}
              data-testid="open-adjust-quantities-btn"
              className="w-full sm:w-auto min-h-[50px] px-6 py-3 rounded-xl bg-[#14532D] text-white text-base font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center justify-center gap-2 shrink-0"
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Ajuste as quantidades</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: Ajuste as quantidades (inteiros + clicar para digitar decimal 0,5 / 0,3 + botão "Prato montado" no final) */}
      {activeTab === 'ajuste' && (
        <section className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#EEF2EF] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141E18]">
                Ajuste as quantidades
              </h2>
              <p className="text-sm text-[#526056] mt-1">
                Quantidades proporcionais à meta em números inteiros. Use <strong>−</strong> e <strong>+</strong> ou clique no número para digitar decimal (ex: <strong>0,5</strong> ou <strong>0,3</strong>).
              </p>
            </div>
            {!isOffPlan && selectedFoods.length > 0 && (
              <button
                type="button"
                onClick={handleRecalculateProportional}
                className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] text-sm font-semibold text-[#14532D] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Recalcular proporcional</span>
              </button>
            )}
          </div>

          {plate.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] px-5 py-10 text-center space-y-3">
              <p className="text-base font-semibold text-[#1F2D24]">
                Nenhum alimento no prato ainda
              </p>
              <p className="text-sm text-[#526056]">
                Volte para a aba de alimentos, marque o que vai comer e clique em "Montar prato" ou "Ajuste as quantidades".
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('alimentos')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Escolher alimentos</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF2EF]" data-testid="adjust-quantities-list">
              {plate.map((item) => {
                const itemKcal = Math.round(item.kcalPerUnit * item.quantity);
                const isGrams = isGramUnit(item.unitSingular);
                const step = isGrams ? 10 : 1;
                const displayValue =
                  quantityDrafts[item.id] ?? formatEditableQuantity(item.quantity, isGrams);

                return (
                  <div key={item.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[#141E18]">
                          {item.name}
                          {item.isFree && (
                            <span className="text-xs font-normal text-[#526056]"> · Alimento livre</span>
                          )}
                        </p>
                        <p className="text-sm text-[#526056] mt-0.5">
                          {formatQuantityLabel(item.quantity, item.unitSingular, item.unitPlural)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-base font-semibold text-[#14532D]">
                          {itemKcal} kcal
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Remover ${item.name} do prato`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Simple integer − / editable decimal input / + control */}
                    <div className="flex items-center justify-between gap-3 bg-[#F7F9F7] rounded-xl p-2.5 border border-[#E5EBE7]">
                      <button
                        type="button"
                        onClick={() => handleAdjustQty(item.id, -step)}
                        aria-label={
                          isGrams
                            ? `Diminuir 10 g de ${item.name}`
                            : `Diminuir 1 de ${item.name}`
                        }
                        className="min-h-[44px] min-w-[52px] px-3 rounded-xl border border-[#D4DDD7] bg-white text-base font-mono font-bold text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center justify-center gap-1"
                      >
                        <Minus className="w-4 h-4" aria-hidden="true" />
                        <span>{isGrams ? '10g' : '1'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <label htmlFor={`qty-input-${item.id}`} className="sr-only">
                          Quantidade de {item.name} (digite inteiro ou decimal como 0,5 ou 0,3)
                        </label>
                        <input
                          id={`qty-input-${item.id}`}
                          data-testid={`qty-input-${item.foodId ?? item.id}`}
                          type="text"
                          inputMode="decimal"
                          value={displayValue}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => handleQuantityInputChange(item, e.target.value)}
                          onBlur={() => handleQuantityInputCommit(item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.currentTarget.blur();
                            }
                          }}
                          aria-label={`Quantidade de ${item.name}`}
                          className="w-24 h-11 px-2 rounded-xl border-2 border-[#C5D3C9] bg-white text-center font-mono tabular-nums text-base font-bold text-[#141E18] focus:outline-none focus:border-[#14532D] focus:ring-2 focus:ring-[#14532D]/20"
                        />
                        <span className="text-xs font-medium text-[#526056] hidden sm:inline">
                          {isGrams
                            ? 'g'
                            : item.quantity === 1
                              ? item.unitSingular
                              : item.unitPlural}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAdjustQty(item.id, step)}
                        aria-label={
                          isGrams
                            ? `Aumentar 10 g de ${item.name}`
                            : `Aumentar 1 de ${item.name}`
                        }
                        className="min-h-[44px] min-w-[52px] px-3 rounded-xl border border-[#14532D] bg-[#EBF5EE] text-base font-mono font-bold text-[#14532D] hover:bg-[#DCECE0] inline-flex items-center justify-center gap-1"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        <span>{isGrams ? '10g' : '1'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bottom of "Ajuste as quantidades": Button "Prato montado" */}
          {plate.length > 0 && (
            <div className="pt-5 border-t border-[#EEF2EF] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('alimentos');
                  scrollToTop();
                }}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#D4DDD7] bg-white text-sm font-semibold text-[#1F2D24] hover:bg-[#F2F7F3] inline-flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>Voltar aos alimentos</span>
              </button>

              <button
                type="button"
                onClick={handleOpenFinalPlateTab}
                data-testid="open-final-plate-btn"
                className="min-h-[50px] px-6 py-3 rounded-xl bg-[#14532D] text-white text-base font-semibold hover:bg-[#166534] hover:shadow-sm inline-flex items-center justify-center gap-2"
              >
                <Utensils className="w-4 h-4" aria-hidden="true" />
                <span>Prato montado</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Prato montado (resumo final + salvar refeição) */}
      {activeTab === 'prato' && (
        <section
          className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-5"
          data-testid="final-plate-view"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[#EEF2EF] pb-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#141E18]">
                Prato montado
              </h2>
              <p className="text-sm text-[#526056] mt-0.5">
                Confira os alimentos e as quantidades finais antes de salvar no seu dia.
              </p>
            </div>
            <span className="font-mono tabular-nums text-lg font-bold text-[#14532D] whitespace-nowrap shrink-0">
              {plateTotals.totalKcal} kcal
            </span>
          </div>

          {plate.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] px-5 py-8 text-center space-y-3">
              <p className="text-base font-medium text-[#1F2D24]">
                Seu prato ainda está vazio
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('alimentos')}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534]"
              >
                Escolher alimentos
              </button>
            </div>
          ) : (
            <>
              <ul className="divide-y divide-[#EEF2EF]" data-testid="plate-items-list">
                {plate.map((item) => {
                  const itemKcal = Math.round(item.kcalPerUnit * item.quantity);
                  return (
                    <li
                      key={item.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-baseline justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-[#141E18]">
                          {item.name}
                          {item.isFree && (
                            <span className="text-xs font-normal text-[#526056]"> · Alimento livre</span>
                          )}
                        </p>
                        <p className="text-sm text-[#526056] mt-0.5">
                          {formatQuantityLabel(item.quantity, item.unitSingular, item.unitPlural)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-base font-semibold text-[#141E18] shrink-0">
                        {itemKcal} kcal
                      </span>
                    </li>
                  );
                })}
              </ul>

              {/* Plate macros summary */}
              <div className="pt-4 border-t border-[#EEF2EF] space-y-2">
                <div className="grid grid-cols-3 gap-2.5 text-center bg-[#F7F9F7] rounded-xl p-3.5">
                  <div>
                    <p className="text-xs text-[#526056]">Proteínas</p>
                    <p className="font-mono tabular-nums text-base font-semibold text-[#141E18]">
                      {plateTotals.proteinG} g
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#526056]">Carboidratos</p>
                    <p className="font-mono tabular-nums text-base font-semibold text-[#141E18]">
                      {plateTotals.carbsG} g
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#526056]">Gorduras</p>
                    <p className="font-mono tabular-nums text-base font-semibold text-[#141E18]">
                      {plateTotals.fatG} g
                    </p>
                  </div>
                </div>
                {plateTotals.freeKcal > 0 && (
                  <p className="text-xs text-[#526056]">
                    Inclui <strong className="font-mono tabular-nums">{plateTotals.freeKcal} kcal</strong> de alimentos livres (fora da soma de macros).
                  </p>
                )}
              </div>

              {/* Save + Back to Adjust + Optional Delete */}
              <div className="space-y-3 pt-2">
                <button
                  type="button"
                  disabled={saving || plate.length === 0}
                  onClick={handleSaveMeal}
                  data-testid="save-meal-btn"
                  className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#14532D] text-white text-base font-semibold hover:bg-[#166534] hover:shadow-sm disabled:opacity-50 text-center leading-snug"
                >
                  {saving
                    ? 'Salvando...'
                    : isEditing
                      ? 'Salvar alterações e voltar ao menu'
                      : 'Salvar refeição e voltar ao menu'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('ajuste');
                    scrollToTop();
                  }}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border-2 border-[#14532D] bg-white text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] inline-flex items-center justify-center gap-2"
                >
                  <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                  <span>Voltar para ajustar quantidades</span>
                </button>

                {isEditing && onDelete && (
                  confirmingDelete ? (
                    <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 space-y-2.5">
                      <p className="text-sm text-[#991B1B]">
                        Tem certeza que deseja excluir este lançamento por inteiro?
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleDeleteMeal}
                          className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B]"
                        >
                          Sim, excluir
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingDelete(false)}
                          className="min-h-[40px] px-4 py-1.5 rounded-lg border border-[#D4DDD7] bg-white text-[#1F2D24] text-sm font-medium hover:bg-[#F7F9F7]"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDelete(true)}
                      className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-[#FECACA] bg-white text-[#B91C1C] text-sm font-semibold hover:bg-[#FEF2F2] inline-flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>Excluir este lançamento</span>
                    </button>
                  )
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
