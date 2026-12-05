import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ExternalLink,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { FoodItem, MealLog, MealType, PlateItem } from '../types';
import { FOOD_GROUPS, formatQuantityLabel, isGramUnit, MEAL_TYPE_META } from '../data/foods';
import {
  addFreeFoodToPlate,
  addManualFoodsToPlate,
  adjustPlateItemQuantity,
  assembleMealPlate,
  assemblePlateWithAllSelected,
  computePlateTotals,
  normalizeLegacyMealItems,
} from '../utils/mealBuilder';
import { computeDayConsumption, computeMealTargetKcal } from '../utils/nutrition';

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

  const [plate, setPlate] = useState<PlateItem[]>(initialPlate);
  const [selectedFoodIds, setSelectedFoodIds] = useState<string[]>(() =>
    initialPlate.map((i) => i.foodId).filter((id): id is string => Boolean(id))
  );
  const [variationSeed, setVariationSeed] = useState(0);
  const [filterText, setFilterText] = useState('');

  // Free food ("Alimento livre") form state
  const [freeName, setFreeName] = useState('');
  const [freeKcal, setFreeKcal] = useState('');
  const [freeError, setFreeError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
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

  const filteredByGroup = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return FOOD_GROUPS.map((group) => ({
      ...group,
      foods: allFoods.filter(
        (f) =>
          f.group === group.id &&
          (!q || f.name.toLowerCase().includes(q))
      ),
    })).filter((g) => g.foods.length > 0);
  }, [allFoods, filterText]);

  function toggleFoodSelection(foodId: string) {
    // Pure state update without touching scroll position
    setSelectedFoodIds((prev) =>
      prev.includes(foodId) ? prev.filter((id) => id !== foodId) : [...prev, foodId]
    );
  }

  function handleBuildOrVaryPlate(vary: boolean) {
    setSaveError(null);
    if (selectedFoods.length === 0) {
      setSaveError('Marque ao menos um alimento disponível para montar o prato.');
      return;
    }
    const nextSeed = vary ? variationSeed + 1 : 0;
    setVariationSeed(nextSeed);
    const assembled = assembleMealPlate(selectedFoods, mealTargetKcal, nextSeed);
    // Preserve any free foods the user already added to this plate
    const existingFreeItems = plate.filter((item) => item.isFree);
    setPlate([...assembled, ...existingFreeItems]);
  }

  function handleBuildAllSelectedPlate() {
    setSaveError(null);
    if (selectedFoods.length === 0) {
      setSaveError('Marque ao menos um alimento disponível para montar o prato.');
      return;
    }
    const assembledAll = assemblePlateWithAllSelected(selectedFoods, mealTargetKcal);
    const existingFreeItems = plate.filter((item) => item.isFree);
    setPlate([...assembledAll, ...existingFreeItems]);
  }

  function handleAddManualOffPlan() {
    setSaveError(null);
    if (selectedFoods.length === 0) {
      setSaveError('Marque ao menos um alimento para adicionar ao prato.');
      return;
    }
    setPlate((prev) => addManualFoodsToPlate(prev, selectedFoods));
  }

  function handleAdjustQty(itemId: string, delta: number) {
    // Pure state update; reaching 0 removes item automatically without scrolling to top
    setPlate((prev) => adjustPlateItemQuantity(prev, itemId, delta));
  }

  function handleAddFreeFood(e: React.FormEvent) {
    e.preventDefault();
    setFreeError(null);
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
    setSaveError(null);
    if (plate.length === 0) {
      setSaveError('Adicione pelo menos um alimento ao prato antes de salvar.');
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

  const plateFoodIds = useMemo(
    () => new Set(plate.map((item) => item.foodId).filter(Boolean)),
    [plate]
  );

  const missingSelectedCount = useMemo(
    () => selectedFoods.filter((food) => !plateFoodIds.has(food.id)).length,
    [selectedFoods, plateFoodIds]
  );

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

  return (
    <div className="space-y-6">
      {/* Top context bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-sm font-medium text-[#1F2D24] hover:bg-[#F2F7F3] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Voltar</span>
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#141E18]">
              {title}
            </h1>
            <p className="text-xs text-[#526056]">
              {isOffPlan
                ? 'Marque o que comeu e toque em Adicionar ao prato (1 unidade por item, ajustável por 0,5 e 1).'
                : 'Marque os alimentos disponíveis e monte o prato em colheres, conchas, porções e unidades.'}
            </p>
          </div>
        </div>
      </div>

      {/* Live calorie status strip */}
      <div className="bg-white border border-[#E2E8E3] rounded-2xl p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-xs text-[#526056]">Prato atual</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#141E18] mt-0.5">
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

      {exceedsMealTarget && (
        <div
          role="alert"
          className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl px-4 py-3 flex items-start gap-2.5 text-sm text-[#9A3412]"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Este prato passou em{' '}
            <strong className="font-mono tabular-nums">{excessOverMeal} kcal</strong> da meta sugerida para esta refeição ({mealTargetKcal} kcal). Você pode reduzir porções por 0,5 ou 1, ou salvar assim mesmo.
          </span>
        </div>
      )}

      {/* Main 2-column workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Food checklist + Alimento Livre */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141E18]">
                  Alimentos disponíveis
                </h2>
                <p className="text-xs text-[#526056]">
                  {selectedFoodIds.length} selecionado(s) · Estimativas médias por porção caseira
                </p>
              </div>
              <div className="relative w-full sm:w-56">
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
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#D4DDD7] text-sm bg-[#F7F9F7] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>
            </div>

            {/* Action buttons for building or adding */}
            <div className="flex flex-wrap items-center gap-2.5 pb-4 border-b border-[#EEF2EF]">
              {isOffPlan ? (
                <button
                  type="button"
                  onClick={handleAddManualOffPlan}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Adicionar ao prato</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleBuildOrVaryPlate(false)}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Utensils className="w-4 h-4" aria-hidden="true" />
                    <span>Montar prato</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBuildAllSelectedPlate}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#14532D] bg-[#F2F7F3] text-[#14532D] text-sm font-semibold hover:bg-[#E4EFE7] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <ListChecks className="w-4 h-4" aria-hidden="true" />
                    <span>
                      Prato com todos os escolhidos
                      {selectedFoodIds.length > 0 ? ` (${selectedFoodIds.length})` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBuildOrVaryPlate(true)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] text-sm font-semibold hover:bg-[#F7F9F7] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Variar o prato</span>
                  </button>
                </>
              )}
            </div>

            {/* Food groups */}
            <div className="space-y-6">
              {filteredByGroup.map((group) => (
                <div key={group.id} className="space-y-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-[#141E18]">{group.label}</h3>
                    <p className="text-xs text-[#6B7A70]">{group.description}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                          className={`min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2.5 ${
                            checked
                              ? 'border-[#14532D] bg-[#F1F7F3]'
                              : 'border-[#E5EBE7] bg-white hover:border-[#C5D3C9]'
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
                              <p className="text-sm font-medium text-[#141E18] truncate">
                                {food.name}
                              </p>
                              <p className="text-[11px] text-[#526056] truncate">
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
          </div>

          {/* Alimento Livre Card (always present in every meal builder view) */}
          <form
            onSubmit={handleAddFreeFood}
            className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#141E18]">
                Alimento livre
              </h2>
              <p className="text-xs text-[#526056] mt-0.5">
                Adicione qualquer alimento fora da lista pelo nome e calorias. Itens livres entram nas calorias do dia, mas não nos gramas de proteína, carboidrato e gordura.
              </p>
            </div>

            {freeError && (
              <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {freeError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-7">
                <label htmlFor="free-food-name" className="block text-xs font-medium text-[#526056] mb-1">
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
                <label htmlFor="free-food-kcal" className="block text-xs font-medium text-[#526056] mb-1">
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
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#1F2D24] bg-white text-[#1F2D24] text-sm font-semibold hover:bg-[#F7F9F7] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Lançar alimento livre</span>
              </button>
            </div>

            {/* Direct web lookup for calories and nutrients (zero API) */}
            <div className="pt-4 border-t border-[#EEF2EF] space-y-2.5">
              <p className="text-xs font-medium text-[#526056]">
                Pesquisar calorias e nutrientes na web (sem API)
                {webSearchTerm ? ` para "${webSearchTerm}"` : ''}:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={fatSecretUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] text-xs font-semibold text-[#14532D] hover:bg-[#EAF3ED] hover:border-[#14532D]/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pesquisar no FatSecret</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                <a
                  href={vitatUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-[#F7F9F7] text-xs font-semibold text-[#14532D] hover:bg-[#EAF3ED] hover:border-[#14532D]/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Pesquisar no Vitat</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </form>
        </div>

        {/* Right: Current Plate + Quantity +/- 0.5 & 1 + Save Button below plate */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-[#E2E8E3] rounded-2xl p-5 sm:p-6 flex flex-col gap-4 lg:max-h-[calc(100vh-6rem)]">
            <div className="flex items-start justify-between gap-3 border-b border-[#EEF2EF] pb-3.5 shrink-0">
              <div>
                <h2 className="font-display text-lg font-bold text-[#141E18]">
                  Prato montado
                </h2>
                <p className="text-xs text-[#526056]">
                  Ajuste cada item com os botões abaixo. Chegando a zero, o item sai do prato.
                </p>
              </div>
              <span className="font-mono tabular-nums text-base font-semibold text-[#14532D] whitespace-nowrap shrink-0">
                {plateTotals.totalKcal} kcal
              </span>
            </div>

            {!isOffPlan && plate.length > 0 && selectedFoods.length > 0 && (
              <div className="rounded-xl bg-[#F2F7F3] border border-[#D4E4D8] p-3 space-y-2 shrink-0">
                <p className="text-xs text-[#1F2D24]">
                  {missingSelectedCount > 0
                    ? `A sugestão automática exibiu ${selectedFoods.length - missingSelectedCount} de ${selectedFoods.length} alimentos marcados.`
                    : `Todos os ${selectedFoods.length} alimentos escolhidos estão no prato pré-montado.`}
                </p>
                <button
                  type="button"
                  onClick={handleBuildAllSelectedPlate}
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-[#E4EFE7] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <ListChecks className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Prato pré-montado com todos ({selectedFoods.length})
                  </span>
                </button>
              </div>
            )}

            {plate.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D4DDD7] bg-[#F7F9F7] px-4 py-8 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#1F2D24]">
                  Seu prato ainda está vazio
                </p>
                <p className="text-xs text-[#526056]">
                  {isOffPlan
                    ? 'Marque os alimentos consumidos e clique em "Adicionar ao prato", ou lance um Alimento livre.'
                    : 'Marque o que está disponível ao lado e toque em "Montar prato" ou "Prato com todos os escolhidos".'}
                </p>
              </div>
            ) : (
              <div
                className="divide-y divide-[#EEF2EF] lg:overflow-y-auto lg:pr-1 min-h-0"
                data-testid="plate-items-list"
              >
                {plate.map((item) => {
                  const itemKcal = Math.round(item.kcalPerUnit * item.quantity);
                  const isGrams = isGramUnit(item.unitSingular);
                  const bigStep = isGrams ? 50 : 1;
                  const smallStep = isGrams ? 10 : 0.5;
                  return (
                    <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#141E18]">
                            {item.name}
                            {item.isFree && (
                              <span className="text-xs font-normal text-[#526056]"> · Alimento livre</span>
                            )}
                          </p>
                          <p className="text-xs text-[#526056] mt-0.5">
                            {formatQuantityLabel(item.quantity, item.unitSingular, item.unitPlural)}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-sm font-semibold text-[#141E18] shrink-0">
                          {itemKcal} kcal
                        </span>
                      </div>

                      {/* Manual quantity controls: -1/-0,5/+0,5/+1 or -50g/-10g/+10g/+50g */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustQty(item.id, -bigStep)}
                            aria-label={
                              isGrams
                                ? `Diminuir 50 g de ${item.name}`
                                : `Diminuir 1 de ${item.name}`
                            }
                            className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg border border-[#D4DDD7] bg-white text-xs font-mono font-semibold text-[#1F2D24] hover:bg-[#F7F9F7] active:scale-95 transition-all"
                          >
                            {isGrams ? '−50g' : '−1'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdjustQty(item.id, -smallStep)}
                            aria-label={
                              isGrams
                                ? `Diminuir 10 g de ${item.name}`
                                : `Diminuir 0,5 de ${item.name}`
                            }
                            className="min-h-[40px] min-w-[48px] px-2.5 rounded-lg border border-[#D4DDD7] bg-white text-xs font-mono font-semibold text-[#1F2D24] hover:bg-[#F7F9F7] active:scale-95 transition-all"
                          >
                            {isGrams ? '−10g' : '−0,5'}
                          </button>
                        </div>

                        <span className="font-mono tabular-nums text-sm font-semibold text-[#141E18]">
                          {isGrams
                            ? `${Math.round(item.quantity)} g`
                            : Number.isInteger(item.quantity)
                              ? item.quantity
                              : item.quantity.toFixed(1).replace('.', ',')}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustQty(item.id, smallStep)}
                            aria-label={
                              isGrams
                                ? `Aumentar 10 g de ${item.name}`
                                : `Aumentar 0,5 de ${item.name}`
                            }
                            className="min-h-[40px] min-w-[48px] px-2.5 rounded-lg border border-[#D4DDD7] bg-white text-xs font-mono font-semibold text-[#14532D] hover:bg-[#F2F7F3] active:scale-95 transition-all"
                          >
                            {isGrams ? '+10g' : '+0,5'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdjustQty(item.id, bigStep)}
                            aria-label={
                              isGrams
                                ? `Aumentar 50 g de ${item.name}`
                                : `Aumentar 1 de ${item.name}`
                            }
                            className="min-h-[40px] min-w-[44px] px-2.5 rounded-lg border border-[#14532D] bg-[#F2F7F3] text-xs font-mono font-semibold text-[#14532D] hover:bg-[#E4EFE7] active:scale-95 transition-all"
                          >
                            {isGrams ? '+50g' : '+1'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Plate macros summary */}
            <div className="pt-4 border-t border-[#EEF2EF] space-y-2">
              <div className="grid grid-cols-3 gap-2 text-center bg-[#F7F9F7] rounded-xl p-3">
                <div>
                  <p className="text-[11px] text-[#526056]">Proteínas</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-[#141E18]">
                    {plateTotals.proteinG} g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526056]">Carboidratos</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-[#141E18]">
                    {plateTotals.carbsG} g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#526056]">Gorduras</p>
                  <p className="font-mono tabular-nums text-sm font-semibold text-[#141E18]">
                    {plateTotals.fatG} g
                  </p>
                </div>
              </div>
              {plateTotals.freeKcal > 0 && (
                <p className="text-[11px] text-[#526056]">
                  Inclui <strong className="font-mono tabular-nums">{plateTotals.freeKcal} kcal</strong> de alimentos livres (fora da soma de macros).
                </p>
              )}
            </div>

            {saveError && (
              <p role="alert" className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3 py-2">
                {saveError}
              </p>
            )}

            {/* Primary Save Button directly below the plate */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={saving || plate.length === 0}
                onClick={handleSaveMeal}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] active:scale-[0.99] transition-all disabled:opacity-50 whitespace-nowrap"
              >
                {saving
                  ? 'Salvando...'
                  : isEditing
                    ? 'Salvar alterações e voltar ao menu'
                    : 'Salvar refeição e voltar ao menu'}
              </button>

              {isEditing && onDelete && (
                confirmingDelete ? (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 space-y-2">
                    <p className="text-xs text-[#991B1B]">
                      Tem certeza que deseja excluir este lançamento por inteiro?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleDeleteMeal}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] whitespace-nowrap"
                      >
                        Sim, excluir
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDelete(false)}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[#D4DDD7] bg-white text-[#1F2D24] text-xs font-medium whitespace-nowrap"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(true)}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#FECACA] bg-white text-[#B91C1C] text-xs font-semibold hover:bg-[#FEF2F2] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Excluir este lançamento</span>
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
