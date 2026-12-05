import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  Plus,
  Search,
} from 'lucide-react';
import type { FoodSearchResult, MealType, PlateItem } from '../types';
import { api } from '../lib/api';
import { formatQuantityLabel, MEAL_TYPE_META } from '../data/foods';

interface FoodSearchViewProps {
  todayDate: string;
  isTodayClosed: boolean;
  onQuickLogFood: (payload: {
    date: string;
    mealType: MealType;
    label: string;
    items: PlateItem[];
  }) => Promise<void>;
  onSaveCustomFood: (food: FoodSearchResult) => Promise<void>;
  saving: boolean;
}

const QUICK_SUGGESTIONS = [
  'Pão de queijo',
  'Tapioca',
  'Açaí',
  'Coxinha',
  'Pizza',
  'Iogurte',
  'Chocolate',
  'Feijoada',
];

export function FoodSearchView({
  todayDate,
  isTodayClosed,
  onQuickLogFood,
  onSaveCustomFood,
  saving,
}: FoodSearchViewProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoodSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [webChecked, setWebChecked] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Inline quick-log drawer per item
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [logMealType, setLogMealType] = useState<MealType>('fora_do_plano');
  const [logQuantity, setLogQuantity] = useState<number>(1);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  async function runSearch(term: string) {
    setLoading(true);
    setSearchError(null);
    try {
      const data = await api.searchFoods(term);
      setResults(data.results);
      setWebChecked(data.webChecked);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Erro ao pesquisar alimentos.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runSearch('');
  }, []);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch(query);
  }

  function handleSuggestion(term: string) {
    setQuery(term);
    runSearch(term);
  }

  function adjustQty(delta: number) {
    setLogQuantity((prev) => Math.max(0.5, Math.round((prev + delta) * 2) / 2));
  }

  async function handleConfirmQuickLog(item: FoodSearchResult) {
    setFeedback(null);
    const plateItem: PlateItem = {
      id: `search_${item.id}_${Date.now()}`,
      name: item.name,
      group: item.group,
      unitSingular: item.unitSingular,
      unitPlural: item.unitPlural,
      quantity: logQuantity,
      kcalPerUnit: item.kcal,
      proteinPerUnit: item.proteinG,
      carbsPerUnit: item.carbsG,
      fatPerUnit: item.fatG,
      isFree: false,
    };
    await onQuickLogFood({
      date: todayDate,
      mealType: logMealType,
      label: MEAL_TYPE_META[logMealType].label,
      items: [plateItem],
    });
    setLoggingId(null);
    setLogQuantity(1);
    setFeedback(
      `${formatQuantityLabel(logQuantity, item.unitSingular, item.unitPlural)} de ${item.name} lançado em ${MEAL_TYPE_META[logMealType].label}.`
    );
  }

  async function handleSaveToCatalog(item: FoodSearchResult) {
    setFeedback(null);
    await onSaveCustomFood(item);
    setSavedIds((prev) => new Set(prev).add(item.id));
    setFeedback(`"${item.name}" foi salvo na sua lista de alimentos para montar pratos.`);
  }

  const trimmedQuery = query.trim();
  const fatSecretUrl = trimmedQuery
    ? `https://www.fatsecret.com.br/calorias-nutri%C3%A7%C3%A3o/search?q=${encodeURIComponent(trimmedQuery)}`
    : 'https://www.fatsecret.com.br/calorias-nutri%C3%A7%C3%A3o/';
  const vitatUrl = trimmedQuery
    ? `https://vitat.com.br/alimentacao/busca-de-alimentos/?q=${encodeURIComponent(trimmedQuery)}`
    : 'https://vitat.com.br/alimentacao/busca-de-alimentos';

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18]">
          Pesquisar alimentos avulsos
        </h1>
        <p className="text-sm text-[#526056] mt-1">
          Consulte calorias e macros em medidas caseiras pela Tabela TACO Brasil e pela busca aberta Open Food Facts na internet (sem uso de IA ou chaves de API).
        </p>
      </div>

      {/* Search form */}
      <section className="bg-white border border-[#E2E8E3] rounded-2xl p-6 space-y-4">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#6B7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Pesquisar alimento na internet"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Digite um alimento (ex: pão de queijo, tapioca, açaí, iogurte...)"
              className="w-full h-12 pl-10 pr-4 rounded-xl border border-[#D4DDD7] text-sm text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors whitespace-nowrap"
          >
            {loading ? 'Pesquisando...' : 'Pesquisar'}
          </button>
        </form>

        {/* Quick suggestions as functional filter buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#526056] mr-1">Sugestões:</span>
          {QUICK_SUGGESTIONS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => handleSuggestion(term)}
              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#F2F7F3] text-[#1F2D24] text-xs font-medium hover:bg-[#E4EFE7] transition-colors whitespace-nowrap"
            >
              {term}
            </button>
          ))}
        </div>

        {/* Direct web search buttons (no API) */}
        <div className="pt-4 border-t border-[#EEF2EF] space-y-2.5">
          <p className="text-xs font-medium text-[#526056]">
            Pesquisar alimentos, calorias e nutrientes direto na web (sem API)
            {trimmedQuery ? ` para "${trimmedQuery}"` : ''}:
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={fatSecretUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#14532D] bg-[#F2F7F3] text-xs font-semibold text-[#14532D] hover:bg-[#E4EFE7] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pesquisar no FatSecret</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href={vitatUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#14532D] bg-[#F2F7F3] text-xs font-semibold text-[#14532D] hover:bg-[#E4EFE7] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Pesquisar no Vitat</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="bg-[#F2F7F3] border border-[#D4E4D8] rounded-xl px-4 py-3 text-sm text-[#14532D] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{feedback}</span>
        </div>
      )}

      {searchError && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 text-sm text-[#991B1B]"
        >
          {searchError}
        </div>
      )}

      {/* Results list */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#141E18]">
            {query.trim() ? `Resultados para "${query.trim()}"` : 'Alimentos populares em medidas caseiras'}
          </h2>
          <span className="text-xs text-[#526056]">
            {results.length} item(ns)
            {query.trim() && (webChecked ? ' · Busca web consultada' : ' · Catálogo TACO local')}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-32 rounded-2xl bg-white border border-[#E2E8E3] animate-pulse p-5"
              />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="bg-white border border-[#E2E8E3] rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-[#141E18]">
              Nenhum resultado encontrado para "{query}".
            </p>
            <p className="text-xs text-[#526056]">
              Use os botões acima (FatSecret ou Vitat) para consultar calorias e nutrientes direto na web e lance o alimento pelo card "Alimento livre" na tela de montar prato.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="search-results-grid">
            {results.map((item) => {
              const isLogging = loggingId === item.id;
              const isSaved = savedIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className="bg-white border border-[#E2E8E3] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[#141E18]">
                          {item.name}
                        </h3>
                        <p className="text-xs text-[#526056]">
                          {item.portionLabel}
                          {item.brand ? ` · ${item.brand}` : ''} · {item.source}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-base font-semibold text-[#14532D] shrink-0">
                        {item.kcal} kcal
                      </span>
                    </div>
                    <p className="text-xs font-mono tabular-nums text-[#526056]">
                      P {item.proteinG}g · C {item.carbsG}g · G {item.fatG}g
                    </p>
                  </div>

                  {isLogging ? (
                    <div className="pt-3 border-t border-[#EEF2EF] space-y-3">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-[#526056] mb-1">
                            Onde lançar
                          </label>
                          <select
                            value={logMealType}
                            onChange={(e) => setLogMealType(e.target.value as MealType)}
                            className="w-full h-9 px-2.5 rounded-lg border border-[#D4DDD7] text-xs bg-white"
                          >
                            <option value="fora_do_plano">Fora do plano</option>
                            <option value="cafe">Café da manhã</option>
                            <option value="almoco">Almoço</option>
                            <option value="lanche">Lanche da tarde</option>
                            <option value="jantar">Jantar</option>
                          </select>
                        </div>
                        <div>
                          <span className="block text-[11px] font-medium text-[#526056] mb-1">
                            Quantidade ({formatQuantityLabel(logQuantity, item.unitSingular, item.unitPlural)})
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => adjustQty(-0.5)}
                              className="h-9 px-2 rounded-lg border border-[#D4DDD7] text-xs font-mono"
                            >
                              −0,5
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustQty(0.5)}
                              className="h-9 px-2 rounded-lg border border-[#D4DDD7] text-xs font-mono"
                            >
                              +0,5
                            </button>
                            <button
                              type="button"
                              onClick={() => adjustQty(1)}
                              className="h-9 px-2 rounded-lg border border-[#14532D] text-xs font-mono text-[#14532D]"
                            >
                              +1
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleConfirmQuickLog(item)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] whitespace-nowrap"
                        >
                          Confirmar ({Math.round(item.kcal * logQuantity)} kcal)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLoggingId(null);
                            setLogQuantity(1);
                          }}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#D4DDD7] text-xs font-medium text-[#1F2D24] whitespace-nowrap"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-[#EEF2EF] flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isTodayClosed || saving}
                        onClick={() => {
                          setLoggingId(item.id);
                          setLogQuantity(1);
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-45 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isTodayClosed ? 'Dia encerrado' : 'Lançar em hoje'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={saving || isSaved}
                        onClick={() => handleSaveToCatalog(item)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] text-xs font-semibold hover:bg-[#F7F9F7] disabled:opacity-55 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isSaved ? 'Salvo na lista' : 'Salvar na minha lista'}</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
