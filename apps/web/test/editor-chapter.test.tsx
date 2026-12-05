import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type Chapter, type Project } from '@editmytex/shared';
import { ChapterEditor } from '../src/editor/ChapterEditor';
import { ToastProvider } from '../src/ui';
import { queryKeys } from '../src/api/keys';

const projectId = 'projeto-1';

const project: Project = {
  id: projectId,
  title: 'Dissertação',
  template: 'dissertacao',
  updatedAt: new Date().toISOString(),
  role: 'owner',
  ownerName: 'Autora',
  createdAt: new Date().toISOString(),
  settings: defaultSettings('dissertacao', 'Dissertação'),
};

function makeChapter(): Chapter {
  return {
    id: 'cap-1',
    projectId,
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: 10,
    notes: '',
    updatedAt: new Date().toISOString(),
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, label: 'sec-introducao' },
          content: [{ type: 'text', text: 'Introdução' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: 'Uma frase com cinco palavras exatas.' }],
        },
      ],
    },
  };
}

function renderChapter(role?: 'owner' | 'reviewer') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(queryKeys.project(projectId), project);

  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ChapterEditor
          projectId={projectId}
          chapter={makeChapter()}
          onStateChange={() => undefined}
          role={role}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('ChapterEditor', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ acronyms: [], comments: [], enabled: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('mostra a barra de ferramentas e a barra de status com a contagem de palavras', async () => {
    renderChapter();

    expect(
      await screen.findByRole('toolbar', { name: 'Formatação do texto' }),
    ).toBeInTheDocument();
    const status = await screen.findByRole('status', { name: 'Estatísticas do capítulo' });
    // "Introdução" + 6 palavras do parágrafo.
    expect(status.textContent).toContain('7');
    expect(status.textContent).toContain('palavras');
    expect(status.textContent).toContain('Meta:');
    // O estado de salvamento aparece só no cabeçalho.
    expect(status.textContent).not.toContain('Salvo');
  });

  it('abre somente leitura para revisores, sem barra de ferramentas', async () => {
    renderChapter('reviewer');

    await screen.findByRole('status', { name: 'Estatísticas do capítulo' });
    expect(
      screen.queryByRole('toolbar', { name: 'Formatação do texto' }),
    ).not.toBeInTheDocument();
    const content = document.querySelector('.editmytex-editor');
    expect(content?.getAttribute('contenteditable')).toBe('false');
  });
});
