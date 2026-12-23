import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Globe,
  Home,
  RotateCw,
  Search,
} from 'lucide-react';

const GOOGLE_HOME_URL = 'https://www.google.com/webhp?igu=1&hl=pt-BR&gl=BR';

function buildGoogleSearchUrl(term: string): string {
  const cleaned = term.trim();
  if (!cleaned) return GOOGLE_HOME_URL;
  return `https://www.google.com/search?igu=1&hl=pt-BR&gl=BR&q=${encodeURIComponent(cleaned)}`;
}

function buildExternalUrl(embedUrl: string): string {
  try {
    const parsed = new URL(embedUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'https://www.google.com/?hl=pt-BR&gl=BR';
    }
    parsed.searchParams.delete('igu');
    return parsed.toString();
  } catch {
    return 'https://www.google.com/?hl=pt-BR&gl=BR';
  }
}

function resolveUserNavigationInput(rawInput: string): { url: string; displayValue: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { url: GOOGLE_HOME_URL, displayValue: '' };
  }

  // Only allow safe http/https URLs; everything else goes straight to Google search
  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    (!trimmed.includes(' ') && /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(trimmed));

  if (looksLikeUrl) {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        // Ensure Google URLs include igu=1 so they render inside the embedded browser
        if (parsed.hostname.endsWith('google.com') || parsed.hostname.endsWith('google.com.br')) {
          parsed.searchParams.set('igu', '1');
          parsed.searchParams.set('hl', 'pt-BR');
        }
        return { url: parsed.toString(), displayValue: trimmed };
      }
    } catch {
      // Fall back to Google search below
    }
  }

  return {
    url: buildGoogleSearchUrl(trimmed),
    displayValue: trimmed,
  };
}

interface HistoryEntry {
  url: string;
  label: string;
}

const QUICK_SEARCH_PRESETS = [
  { label: 'Calorias de alimentos', query: 'calorias e nutrientes de ' },
  { label: 'Tabela nutricional TACO', query: 'tabela TACO calorias ' },
  { label: 'Calorias por colher/concha', query: 'quantas calorias tem 1 colher de sopa de ' },
];

export function WebBrowserView() {
  const [history, setHistory] = useState<HistoryEntry[]>([
    { url: GOOGLE_HOME_URL, label: '' },
  ]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [addressInput, setAddressInput] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const addressInputRef = useRef<HTMLInputElement | null>(null);

  const currentEntry = history[historyIndex] ?? history[0];
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;

  function navigateTo(nextUrl: string, displayLabel: string) {
    const nextHistory = history.slice(0, historyIndex + 1);
    nextHistory.push({ url: nextUrl, label: displayLabel });
    setHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    setAddressInput(displayLabel);
    setReloadNonce((n) => n + 1);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const resolved = resolveUserNavigationInput(addressInput);
    navigateTo(resolved.url, resolved.displayValue);
  }

  function handleBack() {
    if (!canGoBack) return;
    const nextIdx = historyIndex - 1;
    setHistoryIndex(nextIdx);
    setAddressInput(history[nextIdx].label);
  }

  function handleForward() {
    if (!canGoForward) return;
    const nextIdx = historyIndex + 1;
    setHistoryIndex(nextIdx);
    setAddressInput(history[nextIdx].label);
  }

  function handleHome() {
    navigateTo(GOOGLE_HOME_URL, '');
  }

  function handleReload() {
    setReloadNonce((n) => n + 1);
  }

  function handleQuickPreset(prefix: string) {
    const base = addressInput.trim();
    const nextQuery = base ? `${prefix}${base}` : prefix;
    setAddressInput(nextQuery);
    if (base) {
      navigateTo(buildGoogleSearchUrl(nextQuery), nextQuery);
    } else {
      addressInputRef.current?.focus();
    }
  }

  const externalHref = buildExternalUrl(currentEntry.url);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#141E18] flex items-center gap-2">
            <Globe className="w-6 h-6 text-[#14532D] shrink-0" aria-hidden="true" />
            <span>Navegador Google</span>
          </h1>
          <p className="text-sm text-[#526056] mt-0.5">
            Pesquise alimentos, calorias e nutrientes diretamente na internet pelo Google sem sair do aplicativo.
          </p>
        </div>

        <a
          href={externalHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#D4DDD7] bg-white text-xs font-semibold text-[#14532D] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto"
        >
          <span>Abrir em nova aba</span>
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
      </div>

      {/* Embedded Browser Window */}
      <section className="bg-white border border-[#D4DDD7] rounded-2xl overflow-hidden shadow-xs">
        {/* Browser Chrome / Toolbar */}
        <div className="bg-[#F2F7F3] border-b border-[#D4DDD7] p-3 space-y-2.5">
          <form onSubmit={handleSubmit} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            {/* Navigation controls */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleBack}
                disabled={!canGoBack}
                aria-label="Voltar página"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] disabled:opacity-40 inline-flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleForward}
                disabled={!canGoForward}
                aria-label="Avançar página"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] disabled:opacity-40 inline-flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleReload}
                aria-label="Recarregar página"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D4DDD7] bg-white text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center justify-center"
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleHome}
                aria-label="Página inicial do Google"
                data-testid="browser-home-button"
                className="min-h-[42px] min-w-[42px] rounded-xl border border-[#D4DDD7] bg-white text-[#14532D] hover:bg-[#E4EFE7] hover:border-[#14532D] inline-flex items-center justify-center"
              >
                <Home className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Search / Address bar */}
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-4 h-4 text-[#6B7A70] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={addressInputRef}
                type="search"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                data-testid="browser-address-input"
                aria-label="Pesquisar no Google ou digitar endereço"
                placeholder="Pesquisar no Google (ex: calorias canja de galinha) ou digite um site..."
                className="w-full h-[42px] pl-10 pr-3.5 rounded-xl border border-[#D4DDD7] bg-white text-sm text-[#141E18] focus:outline-none focus:ring-2 focus:ring-[#14532D]/25 focus:border-[#14532D]"
              />
            </div>

            <button
              type="submit"
              data-testid="browser-go-button"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] hover:shadow-sm whitespace-nowrap shrink-0"
            >
              Pesquisar
            </button>
          </form>

          {/* Helpful quick search shortcuts */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#526056] font-medium">Atalhos:</span>
            {QUICK_SEARCH_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => handleQuickPreset(preset.query)}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white border border-[#D4DDD7] text-[#1F2D24] hover:bg-[#E4EFE7] hover:border-[#14532D] hover:text-[#14532D] font-medium whitespace-nowrap"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Live Google Browser Viewport */}
        <div className="w-full bg-white">
          <iframe
            key={`${currentEntry.url}#${reloadNonce}`}
            src={currentEntry.url}
            title="Navegador Google"
            data-testid="google-browser-iframe"
            referrerPolicy="no-referrer"
            className="w-full h-[70vh] min-h-[540px] border-0 block bg-white"
          />
        </div>

        <div className="px-4 py-2.5 bg-[#F7F9F7] border-t border-[#E2E8E3] text-xs text-[#526056] flex flex-wrap items-center justify-between gap-2">
          <span>
            Dica: se algum site clicado nos resultados não abrir dentro da janela por bloqueio do próprio site, use o botão <strong>Abrir em nova aba</strong> acima.
          </span>
        </div>
      </section>
    </div>
  );
}
