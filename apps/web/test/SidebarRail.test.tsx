import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PanelRail } from '../src/sidebar/PanelRail';
import { SidebarPanel } from '../src/sidebar/SidebarPanel';
import {
  DEFAULT_PANEL_WIDTH,
  PANEL_MAX_WIDTH,
  UI_STORAGE_KEY,
  useUiStore,
} from '../src/sidebar/uiStore';

describe('trilho de ícones', () => {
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

  it('mostra tooltip e selo apenas nos comentários abertos', () => {
    render(
      <PanelRail
        openComments={2}
        onOpenHistory={() => undefined}
      />,
    );

    expect(screen.getByRole('button', { name: 'Documentos' })).toHaveAttribute(
      'title',
      'Documentos',
    );
    expect(screen.getByRole('button', { name: 'Imagens' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comentários (2)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Siglas' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Histórico do projeto' })).toBeInTheDocument();
    expect(document.querySelectorAll('.rail__badge')).toHaveLength(1);
  });

  it('abre o painel e recolhe ao clicar de novo no ícone ativo', async () => {
    const user = userEvent.setup();
    render(<PanelRail onOpenHistory={() => undefined} />);

    await user.click(screen.getByRole('button', { name: 'Bibliografia' }));
    expect(useUiStore.getState().activePanel).toBe('bibliography');
    expect(useUiStore.getState().collapsed).toBe(false);
    expect(screen.getByRole('button', { name: 'Bibliografia' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Bibliografia' }));
    expect(useUiStore.getState().collapsed).toBe(true);
    expect(screen.getByRole('button', { name: 'Bibliografia' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('dispara o histórico e alterna o modo foco', async () => {
    const user = userEvent.setup();
    const onOpenHistory = vi.fn();
    render(<PanelRail openComments={0} onOpenHistory={onOpenHistory} />);

    await user.click(screen.getByRole('button', { name: 'Histórico do projeto' }));
    expect(onOpenHistory).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    expect(useUiStore.getState().focusMode).toBe(true);
  });
});

describe('painel redimensionável', () => {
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
