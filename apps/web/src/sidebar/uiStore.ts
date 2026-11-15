/**
 * Estado de interface do editor: painel lateral ativo, largura, recolhimento,
 * modo foco e modo máquina de escrever.
 *
 * O estado é mantido em uma store zustand para que o editor (fora da árvore da
 * barra lateral, nas NodeViews) também possa lê-lo. As preferências de layout
 * são persistidas em localStorage; qualquer falha de armazenamento é ignorada.
 */
import { create } from 'zustand';

/** Painéis disponíveis no trilho de ícones. */
export type PanelId =
  | 'documents'
  | 'outline'
  | 'images'
  | 'bibliography'
  | 'acronyms'
  | 'comments'
  | 'notes'
  | 'phrases'
  | 'stats';

export const PANEL_IDS: PanelId[] = [
  'documents',
  'outline',
  'images',
  'bibliography',
  'acronyms',
  'comments',
  'notes',
  'phrases',
  'stats',
];

export const PANEL_TITLES: Record<PanelId, string> = {
  documents: 'Documentos',
  outline: 'Estrutura',
  images: 'Imagens',
  bibliography: 'Bibliografia',
  acronyms: 'Siglas',
  comments: 'Comentários',
  notes: 'Notas do capítulo',
  phrases: 'Frases acadêmicas',
  stats: 'Estatísticas',
};

export const PANEL_MIN_WIDTH = 220;
export const PANEL_MAX_WIDTH = 420;
export const DEFAULT_PANEL_WIDTH = 300;

export const READER_MIN_WIDTH = 320;
export const READER_MAX_WIDTH = 760;
export const DEFAULT_READER_WIDTH = 460;

/** Chave das preferências no localStorage. */
export const UI_STORAGE_KEY = 'acadoc.ui.v1';

export interface UiPreferences {
  activePanel: PanelId | null;
  panelWidth: number;
  /** Painel recolhido: o editor ganha a largura do painel. */
  collapsed: boolean;
  typewriter: boolean;
  readerWidth: number;
}

export const DEFAULT_PREFERENCES: UiPreferences = {
  activePanel: 'documents',
  panelWidth: DEFAULT_PANEL_WIDTH,
  collapsed: false,
  typewriter: false,
  readerWidth: DEFAULT_READER_WIDTH,
};

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function clampPanelWidth(width: number): number {
  return clamp(width, PANEL_MIN_WIDTH, PANEL_MAX_WIDTH);
}

export function clampReaderWidth(width: number): number {
  return clamp(width, READER_MIN_WIDTH, READER_MAX_WIDTH);
}

function isPanelId(value: unknown): value is PanelId {
  return typeof value === 'string' && (PANEL_IDS as string[]).includes(value);
}

/** Lê preferências de um JSON já carregado, descartando valores inválidos. */
export function parseUiPreferences(raw: string | null): UiPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }

  if (!data || typeof data !== 'object') return { ...DEFAULT_PREFERENCES };
  const value = data as Record<string, unknown>;

  return {
    activePanel: value.activePanel === null || isPanelId(value.activePanel)
      ? (value.activePanel as PanelId | null)
      : DEFAULT_PREFERENCES.activePanel,
    panelWidth:
      typeof value.panelWidth === 'number'
        ? clampPanelWidth(value.panelWidth)
        : DEFAULT_PREFERENCES.panelWidth,
    collapsed: typeof value.collapsed === 'boolean' ? value.collapsed : DEFAULT_PREFERENCES.collapsed,
    typewriter: typeof value.typewriter === 'boolean' ? value.typewriter : DEFAULT_PREFERENCES.typewriter,
    readerWidth:
      typeof value.readerWidth === 'number'
        ? clampReaderWidth(value.readerWidth)
        : DEFAULT_PREFERENCES.readerWidth,
  };
}

/** Preferências salvas no navegador; nunca lança (armazenamento pode falhar). */
export function loadUiPreferences(): UiPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_PREFERENCES };
    return parseUiPreferences(window.localStorage.getItem(UI_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveUiPreferences(value: UiPreferences): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(UI_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sem armazenamento (modo privado, cota cheia): segue apenas com o estado em memória.
  }
}

export interface UiState extends UiPreferences {
  focusMode: boolean;
  /** Abre o painel; clicar no painel já ativo recolhe. */
  togglePanel: (panel: PanelId) => void;
  openPanel: (panel: PanelId) => void;
  closePanel: () => void;
  setCollapsed: (collapsed: boolean) => void;
  toggleCollapsed: () => void;
  setPanelWidth: (width: number) => void;
  setReaderWidth: (width: number) => void;
  setFocusMode: (on: boolean) => void;
  toggleFocusMode: () => void;
  setTypewriter: (on: boolean) => void;
  /** Volta às preferências padrão (ao sair da conta). */
  reset: () => void;
}

function preferencesOf(state: UiPreferences): UiPreferences {
  return {
    activePanel: state.activePanel,
    panelWidth: state.panelWidth,
    collapsed: state.collapsed,
    typewriter: state.typewriter,
    readerWidth: state.readerWidth,
  };
}

export const useUiStore = create<UiState>((set, get) => {
  const persist = () => saveUiPreferences(preferencesOf(get()));

  return {
    ...loadUiPreferences(),
    focusMode: false,
    togglePanel: (panel) => {
      const open = get().activePanel === panel && !get().collapsed;
      set({ activePanel: open ? get().activePanel : panel, collapsed: open });
      persist();
    },
    openPanel: (panel) => {
      set({ activePanel: panel, collapsed: false });
      persist();
    },
    closePanel: () => {
      set({ collapsed: true });
      persist();
    },
    setCollapsed: (collapsed) => {
      set({ collapsed });
      persist();
    },
    toggleCollapsed: () => {
      set({ collapsed: !get().collapsed });
      persist();
    },
    setPanelWidth: (width) => {
      set({ panelWidth: clampPanelWidth(width) });
      persist();
    },
    setReaderWidth: (width) => {
      set({ readerWidth: clampReaderWidth(width) });
      persist();
    },
    setFocusMode: (on) => set({ focusMode: on }),
    toggleFocusMode: () => set({ focusMode: !get().focusMode }),
    setTypewriter: (on) => {
      set({ typewriter: on });
      persist();
    },
    reset: () => {
      set({ ...DEFAULT_PREFERENCES, focusMode: false });
      persist();
    },
  };
});

/** Restaura as preferências de layout para os valores padrão. */
export function resetUiPreferences(): void {
  useUiStore.getState().reset();
}

/** Painel visível? (existe um painel ativo e ele não está recolhido). */
export function isPanelVisible(state: Pick<UiState, 'activePanel' | 'collapsed'>): boolean {
  return state.activePanel !== null && !state.collapsed;
}

/** Leitura fora do React (eventos, NodeViews do editor). */
export function getUiState(): UiState {
  return useUiStore.getState();
}
