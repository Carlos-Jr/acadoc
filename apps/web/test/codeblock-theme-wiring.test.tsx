import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  defaultSettings,
  type Chapter,
  type ChapterSummary,
  type CodeTheme,
  type Project,
} from '@editmytex/shared';
import { queryKeys } from '../src/api/keys';
import { EditorPage } from '../src/app/EditorPage';
import { useProjectData } from '../src/editor/projectStore';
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

function buildProject(codeTheme: CodeTheme | undefined): Project {
  const settings = defaultSettings('tcc', 'Meu trabalho');
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template: 'tcc',
    role: 'owner',
    ownerName: 'Ana Souza',
    updatedAt: '2024-01-02T00:00:00.000Z',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings: codeTheme ? { ...settings, codeTheme } : { ...settings, codeTheme: undefined as never },
  };
}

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
  content: { type: 'doc', content: [{ type: 'paragraph' }] },
};

const { content: _content, ...summary } = chapter;
const chapterSummary: ChapterSummary = summary;

function setup(project: Project) {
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

beforeEach(() => {
  window.localStorage.clear();
  useProjectData.getState().clear();
  useUiStore.setState({
    activePanel: 'documents',
    panelWidth: DEFAULT_PANEL_WIDTH,
    collapsed: false,
    typewriter: false,
    readerWidth: 460,
    focusMode: false,
  });
});

describe('tema dos blocos de código a partir das configurações', () => {
  it('publica o tema do projeto para os blocos do editor', async () => {
    setup(buildProject('kate'));

    await waitFor(() => expect(useProjectData.getState().codeTheme).toBe('kate'));
  });

  it('usa preto e branco quando o projeto não tem o campo', async () => {
    setup(buildProject(undefined));

    await waitFor(() => expect(useProjectData.getState().projectId).toBe('p1'));
    expect(useProjectData.getState().codeTheme).toBe('monochrome');
  });
});
