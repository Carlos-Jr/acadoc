/**
 * Estado de interface do editor: painel lateral ativo, abas internas, largura,
 * recolhimento, modo foco e modo máquina de escrever.
 *
 * O estado é mantido em uma store zustand para que o editor (fora da árvore da
 * barra lateral, nas NodeViews) também possa lê-lo. As preferências de layout
 * são persistidas em localStorage; qualquer falha de armazenamento é ignorada.
 */
import { create } from 'zustand';
import { t } from '@editmytex/shared';

/**
 * Painéis do trilho (docs/UX-PRINCIPIOS.md, regra 4): cada item trata de um
 * assunto. Recursos e Escrita abrem abas internas; Verificar e Histórico
 * mostram conteúdo que antes vivia em diálogo e em gaveta.
 *
 * Para acrescentar um painel, some o id aqui, o título em PANEL_TITLES, a
 * entrada do trilho em PanelRail e o caso em Sidebar.
 */
export type PanelId =
  | 'documents'
  | 'structure'
  | 'resources'
  | 'comments'
  | 'assistant'
  | 'review'
  | 'writing'
  | 'history';

/** Abas do painel Recursos. */
export type ResourceTab = 'images' | 'bibliography' | 'acronyms';

/** Abas do painel Escrita. */
export type WritingTab = 'notes' | 'phrases' | 'stats';

export const PANEL_IDS: PanelId[] = [
  'documents',
  'structure',
  'resources',
  'comments',
  'assistant',
  'review',
  'writing',
  'history',
];

export const PANEL_TITLES: Record<PanelId, string> = {
  documents: t('Documentos'),
  structure: t('Estrutura'),
  resources: t('Recursos'),
  comments: t('Comentários'),
  assistant: t('Assistente'),
  review: t('Verificar documento'),
  writing: t('Escrita'),
  history: t('Histórico do projeto'),
};

export interface PanelTab<T extends string> {
  id: T;
  label: string;
}

export const RESOURCE_TABS: Array<PanelTab<ResourceTab>> = [
  { id: 'images', label: t('Imagens') },
  { id: 'bibliography', label: t('Referências') },
  { id: 'acronyms', label: t('Siglas') },
];

export const WRITING_TABS: Array<PanelTab<WritingTab>> = [
  { id: 'notes', label: t('Notas') },
  { id: 'phrases', label: t('Frases') },
  { id: 'stats', label: t('Estatísticas') },
];

export const PANEL_MIN_WIDTH = 220;
export const PANEL_MAX_WIDTH = 420;
export const DEFAULT_PANEL_WIDTH = 300;

export const READER_MIN_WIDTH = 320;
export const READER_MAX_WIDTH = 760;
export const DEFAULT_READER_WIDTH = 460;

/** Chave das preferências no localStorage. */
export const UI_STORAGE_KEY = 'editmytex.ui.v1';

export interface UiPreferences {
  activePanel: PanelId | null;
  /** Aba lembrada do painel Recursos. */
  resourceTab: ResourceTab;
  /** Aba lembrada do painel Escrita. */
  writingTab: WritingTab;
  panelWidth: number;
  /** Painel recolhido: o editor ganha a largura do painel. */
  collapsed: boolean;
  typewriter: boolean;
  readerWidth: number;
}

export const DEFAULT_PREFERENCES: UiPreferences = {
  activePanel: 'documents',
  resourceTab: 'images',
  writingTab: 'notes',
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

function isResourceTab(value: unknown): value is ResourceTab {
  return value === 'images' || value === 'bibliography' || value === 'acronyms';
}

function isWritingTab(value: unknown): value is WritingTab {
  return value === 'notes' || value === 'phrases' || value === 'stats';
}

/** Painéis que existiram antes dos cinco itens atuais, com a aba equivalente. */
const LEGACY_PANELS: Record<string, { panel: PanelId; resourceTab?: ResourceTab; writingTab?: WritingTab }> = {
  images: { panel: 'resources', resourceTab: 'images' },
  bibliography: { panel: 'resources', resourceTab: 'bibliography' },
  acronyms: { panel: 'resources', resourceTab: 'acronyms' },
  outline: { panel: 'structure' },
  notes: { panel: 'writing', writingTab: 'notes' },
  phrases: { panel: 'writing', writingTab: 'phrases' },
  stats: { panel: 'writing', writingTab: 'stats' },
};

interface LegacyPanel {
  panel?: PanelId | null;
  resourceTab?: ResourceTab;
  writingTab?: WritingTab;
}

/** Traduz painéis antigos salvos no navegador para o modelo de cinco itens. */
function migratePanel(value: unknown): LegacyPanel {
  if (value === null) return { panel: null };
  if (isPanelId(value)) return { panel: value };
  const legacy = typeof value === 'string' ? LEGACY_PANELS[value] : undefined;
  if (!legacy) return { panel: DEFAULT_PREFERENCES.activePanel };
  return {
    panel: legacy.panel,
    resourceTab: legacy.resourceTab,
    writingTab: legacy.writingTab,
  };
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
  const migrated = migratePanel(value.activePanel);

  return {
    activePanel: migrated.panel === undefined ? DEFAULT_PREFERENCES.activePanel : migrated.panel,
    resourceTab:
      migrated.resourceTab ??
      (isResourceTab(value.resourceTab) ? value.resourceTab : DEFAULT_PREFERENCES.resourceTab),
    writingTab:
      migrated.writingTab ??
      (isWritingTab(value.writingTab) ? value.writingTab : DEFAULT_PREFERENCES.writingTab),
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
  /** Abre Recursos já na aba pedida (Imagens, Referências ou Siglas). */
  openResource: (tab: ResourceTab) => void;
  /** Abre Escrita já na aba pedida (Notas, Frases ou Estatísticas). */
  openWriting: (tab: WritingTab) => void;
  setResourceTab: (tab: ResourceTab) => void;
  setWritingTab: (tab: WritingTab) => void;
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
    resourceTab: state.resourceTab,
    writingTab: state.writingTab,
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
    openResource: (tab) => {
      set({ activePanel: 'resources', resourceTab: tab, collapsed: false });
      persist();
    },
    openWriting: (tab) => {
      set({ activePanel: 'writing', writingTab: tab, collapsed: false });
      persist();
    },
    setResourceTab: (resourceTab) => {
      set({ resourceTab });
      persist();
    },
    setWritingTab: (writingTab) => {
      set({ writingTab });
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
