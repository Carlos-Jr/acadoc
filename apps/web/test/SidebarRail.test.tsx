import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PanelRail } from '../src/sidebar/PanelRail';
import { SidebarPanel } from '../src/sidebar/SidebarPanel';
import {
  DEFAULT_PANEL_WIDTH,
  DEFAULT_PREFERENCES,
  PANEL_MAX_WIDTH,
  UI_STORAGE_KEY,
  useUiStore,
} from '../src/sidebar/uiStore';

describe('trilho de ícones', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState({
      ...DEFAULT_PREFERENCES,
      activePanel: 'documents',
      collapsed: false,
      focusMode: false,
    });
  });

  it('tem um painel por assunto, incluindo Verificar', () => {
    render(<PanelRail openComments={0} onOpenHistory={() => undefined} />);

    const tabs = screen.getAllByRole('button').slice(0, 6);
    expect(tabs).toHaveLength(6);
    expect(tabs.map((tab) => tab.getAttribute('aria-label'))).toEqual([
      'Documentos',
      'Estrutura',
      'Recursos (Imagens, referências e siglas)',
      'Comentários',
      'Verificar (Problemas do documento)',
      'Escrita (Notas, frases e estatísticas)',
    ]);
    expect(screen.getByRole('button', { name: 'Documentos' })).toHaveAttribute('title', 'Documentos');
  });

  it('mostra selo apenas nos comentários abertos', () => {
    render(<PanelRail openComments={2} onOpenHistory={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Comentários (2)' })).toBeInTheDocument();
    expect(document.querySelectorAll('.rail__badge')).toHaveLength(1);
  });

  it('não usa selo de contagem nos demais painéis', () => {
    render(<PanelRail openComments={0} onOpenHistory={() => undefined} />);

    expect(document.querySelectorAll('.rail__badge')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Documentos' })).toBeInTheDocument();
    for (const label of [
      'Estrutura',
      'Comentários',
      'Verificar (Problemas do documento)',
      'Escrita (Notas, frases e estatísticas)',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  it('abre o painel e recolhe ao clicar de novo no ícone ativo', async () => {
    const user = userEvent.setup();
    render(<PanelRail onOpenHistory={() => undefined} />);

    await user.click(screen.getByRole('button', { name: /^Recursos/ }));
    expect(useUiStore.getState().activePanel).toBe('resources');
    expect(useUiStore.getState().collapsed).toBe(false);
    expect(screen.getByRole('button', { name: /^Recursos/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: /^Recursos/ }));
    expect(useUiStore.getState().collapsed).toBe(true);
    expect(screen.getByRole('button', { name: /^Recursos/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('dispara o histórico, marca o botão ativo e recolhe ao clicar de novo', async () => {
    const user = userEvent.setup();
    const onOpenHistory = vi.fn(() => useUiStore.setState({ activePanel: 'history', collapsed: false }));
    render(<PanelRail openComments={0} onOpenHistory={onOpenHistory} />);

    const historyButton = screen.getByRole('button', { name: 'Histórico do projeto' });
    expect(historyButton).toHaveAttribute('aria-pressed', 'false');

    await user.click(historyButton);
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
    expect(historyButton).toHaveAttribute('aria-pressed', 'true');

    await user.click(historyButton);
    expect(onOpenHistory).toHaveBeenCalledTimes(1);
    expect(useUiStore.getState().collapsed).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    expect(useUiStore.getState().focusMode).toBe(true);
  });

  it('abre o painel Verificar pelo trilho', async () => {
    const user = userEvent.setup();
    render(<PanelRail openComments={0} onOpenHistory={() => undefined} />);

    await user.click(screen.getByRole('button', { name: /^Verificar/ }));
    expect(useUiStore.getState().activePanel).toBe('review');
    expect(useUiStore.getState().collapsed).toBe(false);
  });

  it('só mostra o Assistente quando ele está disponível', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PanelRail openComments={0} onOpenHistory={() => undefined} />);

    expect(screen.queryByRole('button', { name: /^Assistente/ })).not.toBeInTheDocument();

    rerender(<PanelRail openComments={0} onOpenHistory={() => undefined} showAssistant />);

    const assistant = screen.getByRole('button', {
      name: 'Assistente (Chat com ferramentas no capítulo aberto)',
    });
    await user.click(assistant);
    expect(useUiStore.getState().activePanel).toBe('assistant');
    expect(useUiStore.getState().collapsed).toBe(false);
  });
});

describe('painel redimensionável', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useUiStore.setState({
      ...DEFAULT_PREFERENCES,
      activePanel: 'documents',
      collapsed: false,
    });
  });

  it('ajusta a largura pelo teclado e persiste', async () => {
    const user = userEvent.setup();
    render(
      <SidebarPanel title="Documentos">
        <p>Conteúdo</p>
      </SidebarPanel>,
    );

    const resizer = screen.getByRole('separator', { name: 'Redimensionar painel' });
    resizer.focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');

    expect(useUiStore.getState().panelWidth).toBe(DEFAULT_PANEL_WIDTH + 32);
    expect(window.localStorage.getItem(UI_STORAGE_KEY)).toContain(
      `"panelWidth":${DEFAULT_PANEL_WIDTH + 32}`,
    );
  });

  it('respeita o limite máximo de largura', async () => {
    const user = userEvent.setup();
    useUiStore.setState({ panelWidth: PANEL_MAX_WIDTH - 8 });
    render(
      <SidebarPanel title="Documentos">
        <p>Conteúdo</p>
      </SidebarPanel>,
    );

    screen.getByRole('separator', { name: 'Redimensionar painel' }).focus();
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(useUiStore.getState().panelWidth).toBe(PANEL_MAX_WIDTH);
  });

  it('recolhe o painel pelo botão do cabeçalho', async () => {
    const user = userEvent.setup();
    render(
      <SidebarPanel title="Documentos">
        <p>Conteúdo</p>
      </SidebarPanel>,
    );

    await user.click(screen.getByRole('button', { name: 'Recolher painel' }));
    expect(useUiStore.getState().collapsed).toBe(true);
  });
});
