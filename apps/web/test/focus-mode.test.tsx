import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  defaultSettings,
  type Chapter,
  type ChapterSummary,
  type Project,
} from '@editmytex/shared';
import { queryKeys } from '../src/api/keys';
import { EditorPage } from '../src/app/EditorPage';
import { FOCUS_MODE_EVENT } from '../src/sidebar/events';
import { DEFAULT_PANEL_WIDTH, useUiStore } from '../src/sidebar/uiStore';
import { ToastProvider } from '../src/ui';

vi.mock('../src/app/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      username: 'ana',
      displayName: 'Ana Souza',
      role: 'user',
      createdAt: '2024-01-01T00:00:00.000Z',
    },
    isLoading: false,
    isAdmin: false,
  }),
}));

vi.mock('../src/editor/ChapterEditor', () => ({
  ChapterEditor: () => null,
}));

const project: Project = {
  id: 'p1',
  title: 'Minha dissertação',
  template: 'dissertacao',
  role: 'owner',
  ownerName: 'Ana Souza',
  updatedAt: '2024-01-02T00:00:00.000Z',
  createdAt: '2024-01-01T00:00:00.000Z',
  settings: defaultSettings('dissertacao', 'Minha dissertação'),
};

const chapter: Chapter = {
  id: 'c1',
  projectId: 'p1',
  title: 'Introdução',
  kind: 'chapter',
  position: 0,
  included: true,
  wordGoal: null,
  notes: '',
  updatedAt: '2024-01-02T00:00:00.000Z',
  content: {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1 },
        content: [{ type: 'text', text: 'Introdução' }],
      },
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Texto com quatro palavras.' }],
      },
    ],
  },
};

const { content: _content, ...summary } = chapter;
const chapterSummary: ChapterSummary = summary;

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(queryKeys.project('p1'), project);
  client.setQueryData(queryKeys.chapters('p1'), [chapterSummary]);
  client.setQueryData(queryKeys.chapter('p1', 'c1'), chapter);
  client.setQueryData(queryKeys.images('p1'), []);
  client.setQueryData(queryKeys.bibliography('p1'), []);
  client.setQueryData(queryKeys.acronyms('p1'), []);
  client.setQueryData([...queryKeys.comments('p1'), 'all'], []);

  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/projeto/p1']}>
          <Routes>
            <Route path="/projeto/:id" element={<EditorPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function page() {
  return document.querySelector('.editor-page');
}

describe('modo foco', () => {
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

  it('mantém o botão de sair no DOM mesmo fora do modo foco', () => {
    setup();
    expect(document.querySelector('.focus-bar__exit')).not.toBeNull();
    expect(document.querySelector('.focus-bar')).toHaveAttribute('data-active', 'false');
    expect(page()).not.toHaveClass('editor-page--focus');
  });

  it('entra e sai pelo botão do trilho', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    expect(page()).toHaveClass('editor-page--focus');
    expect(screen.getByRole('button', { name: 'Sair do modo foco' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sair do modo foco' }));
    expect(page()).not.toHaveClass('editor-page--focus');
  });

  it('alterna com Ctrl+Shift+F e sai com Esc', async () => {
    const user = userEvent.setup();
    setup();

    await user.keyboard('{Control>}{Shift>}F{/Shift}{/Control}');
    expect(page()).toHaveClass('editor-page--focus');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(page()).not.toHaveClass('editor-page--focus'));
  });

  it('respeita o evento editmytex:focus-mode disparado pelo editor', async () => {
    setup();

    window.dispatchEvent(new CustomEvent(FOCUS_MODE_EVENT, { detail: { on: true } }));
    await waitFor(() => expect(page()).toHaveClass('editor-page--focus'));

    window.dispatchEvent(new CustomEvent(FOCUS_MODE_EVENT, { detail: { on: false } }));
    await waitFor(() => expect(page()).not.toHaveClass('editor-page--focus'));
  });

  it('restaura o painel ativo e a largura ao sair', async () => {
    const user = userEvent.setup();
    useUiStore.setState({ activePanel: 'resources', panelWidth: 350, collapsed: false });
    setup();

    expect(screen.getByRole('complementary', { name: 'Painel: Recursos' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    await user.keyboard('{Escape}');

    expect(screen.getByRole('complementary', { name: 'Painel: Recursos' })).toBeInTheDocument();
    expect(useUiStore.getState().panelWidth).toBe(350);
    expect(useUiStore.getState().activePanel).toBe('resources');
  });

  it('mostra o contador de palavras e persiste a linha centralizada', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    expect(document.querySelector('.focus-bar__words')?.textContent).toBe('5 palavras');

    await user.click(screen.getByRole('button', { name: 'Manter a linha atual no centro' }));
    expect(useUiStore.getState().typewriter).toBe(true);
    const stored = window.localStorage.getItem('editmytex.ui.v1');
    expect(stored).toContain('"typewriter":true');
  });

  it('sincroniza as classes do editor (foco e linha centralizada) no body', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Modo foco (Ctrl+Shift+F)' }));
    expect(document.body).toHaveClass('focus-mode');

    await user.click(screen.getByRole('button', { name: 'Manter a linha atual no centro' }));
    expect(document.body).toHaveClass('typewriter');

    await user.keyboard('{Escape}');
    expect(document.body).not.toHaveClass('focus-mode');
  });

  it('recolhe e expande o painel com Ctrl+\\', () => {
    setup();

    expect(screen.getByRole('complementary', { name: 'Painel: Documentos' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true });
    expect(document.querySelector('.panel')).toBeNull();

    fireEvent.keyDown(window, { key: '\\', code: 'Backslash', ctrlKey: true });
    expect(screen.getByRole('complementary', { name: 'Painel: Documentos' })).toBeInTheDocument();
  });
});
