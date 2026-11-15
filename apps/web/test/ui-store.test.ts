import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PANEL_WIDTH,
  DEFAULT_PREFERENCES,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  UI_STORAGE_KEY,
  clampPanelWidth,
  loadUiPreferences,
  parseUiPreferences,
  saveUiPreferences,
  useUiStore,
} from '../src/sidebar/uiStore';

function storedPreferences() {
  const raw = window.localStorage.getItem(UI_STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

describe('estado da interface', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState({
      activePanel: 'documents',
      panelWidth: DEFAULT_PANEL_WIDTH,
      collapsed: false,
      typewriter: false,
      readerWidth: 460,
      focusMode: false,
    });
  });

  it('usa os padrões quando não há nada salvo ou o JSON é inválido', () => {
    expect(loadUiPreferences()).toEqual(DEFAULT_PREFERENCES);
    expect(parseUiPreferences('{quebrado')).toEqual(DEFAULT_PREFERENCES);
    expect(parseUiPreferences(JSON.stringify({ panelWidth: 'largura' }))).toEqual(
      DEFAULT_PREFERENCES,
    );
  });

  it('limita a largura do painel entre 220 e 420 px', () => {
    expect(clampPanelWidth(100)).toBe(PANEL_MIN_WIDTH);
    expect(clampPanelWidth(999)).toBe(PANEL_MAX_WIDTH);
    expect(clampPanelWidth(300)).toBe(300);
    expect(parseUiPreferences(JSON.stringify({ panelWidth: 1000 })).panelWidth).toBe(
      PANEL_MAX_WIDTH,
    );
  });

  it('grava e relê as preferências no localStorage', () => {
    saveUiPreferences({ ...DEFAULT_PREFERENCES, panelWidth: 340, collapsed: true });
    expect(storedPreferences()).toMatchObject({ panelWidth: 340, collapsed: true });
    expect(loadUiPreferences().panelWidth).toBe(340);
  });

  it('clicar no ícone ativo recolhe o painel e clicar de novo reabre', () => {
    useUiStore.getState().togglePanel('images');
    expect(useUiStore.getState().activePanel).toBe('images');
    expect(useUiStore.getState().collapsed).toBe(false);
    expect(storedPreferences()).toMatchObject({ activePanel: 'images', collapsed: false });

    useUiStore.getState().togglePanel('images');
    expect(useUiStore.getState().collapsed).toBe(true);

    useUiStore.getState().togglePanel('images');
    expect(useUiStore.getState().collapsed).toBe(false);
    expect(useUiStore.getState().activePanel).toBe('images');
  });

  it('Ctrl+\\ recolhe e expande sem trocar o painel ativo', () => {
    useUiStore.getState().togglePanel('bibliography');
    useUiStore.getState().toggleCollapsed();
    expect(useUiStore.getState().collapsed).toBe(true);
    expect(useUiStore.getState().activePanel).toBe('bibliography');

    useUiStore.getState().toggleCollapsed();
    expect(useUiStore.getState().collapsed).toBe(false);
    expect(storedPreferences()?.collapsed).toBe(false);
  });

  it('mantém o painel e a largura ao entrar e sair do modo foco', () => {
    useUiStore.getState().openPanel('outline');
    useUiStore.getState().setPanelWidth(360);
    useUiStore.getState().setFocusMode(true);
    expect(useUiStore.getState().activePanel).toBe('outline');
    expect(useUiStore.getState().panelWidth).toBe(360);

    useUiStore.getState().setFocusMode(false);
    expect(useUiStore.getState().activePanel).toBe('outline');
    expect(useUiStore.getState().panelWidth).toBe(360);
  });

  it('persiste o modo máquina de escrever', () => {
    useUiStore.getState().setTypewriter(true);
    expect(storedPreferences()?.typewriter).toBe(true);
  });

  it('ignora falhas do localStorage ao carregar e salvar', () => {
    const original = window.localStorage.setItem;
    window.localStorage.setItem = () => {
      throw new Error('cota cheia');
    };
    try {
      expect(() => saveUiPreferences(DEFAULT_PREFERENCES)).not.toThrow();
    } finally {
      window.localStorage.setItem = original;
    }
  });
});
