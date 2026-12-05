import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type Chapter, type PresenceUser, type Project } from '@editmytex/shared';
import type { Editor } from '@tiptap/core';
import { ChapterEditor } from '../src/editor/ChapterEditor';
import {
  presenceBlockMarks,
  usePresenceStore,
  type PresenceBlockMark,
} from '../src/presence';
import { ToastProvider } from '../src/ui';
import { queryKeys } from '../src/api/keys';

const projectId = 'projeto-1';

const project: Project = {
  id: projectId,
  title: 'Dissertação',
  template: 'dissertacao',
  updatedAt: '2026-03-01T10:00:00.000Z',
  role: 'owner',
  ownerName: 'Autora',
  createdAt: '2026-03-01T10:00:00.000Z',
  settings: defaultSettings('dissertacao', 'Dissertação'),
};

const chapter: Chapter = {
  id: 'cap-1',
  projectId,
  title: 'Introdução',
  kind: 'chapter',
  position: 0,
  included: true,
  wordGoal: null,
  notes: '',
  updatedAt: '2026-03-01T10:00:00.000Z',
  content: {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, label: 'sec-introducao' },
        content: [{ type: 'text', text: 'Introdução' }],
      },
      { type: 'paragraph', content: [{ type: 'text', text: 'Texto inicial.' }] },
    ],
  },
};

function peer(overrides: Partial<PresenceUser> = {}): PresenceUser {
  return {
    userId: 'u2',
    displayName: 'Maria Souza',
    color: '#0f766e',
    sessionKey: 'sessao-maria',
    chapterId: 'cap-1',
    blockIndex: 1,
    lastSeenAt: '2026-03-01T10:00:00.000Z',
    ...overrides,
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

function renderEditor(onReady: (editor: Editor | null) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.project(projectId), project);
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ChapterEditor
          projectId={projectId}
          chapter={chapter}
          onStateChange={() => undefined}
          onEditorReady={onReady}
          presence={{ editable: false, holder: null, notice: null }}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('marcadores de presença no texto', () => {
  beforeEach(() => {
    usePresenceStore.getState().clear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ acronyms: [], comments: [], enabled: false })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    usePresenceStore.getState().clear();
  });

  it('agrupa as pessoas por bloco e ignora quem está em outro capítulo', () => {
    const marks: PresenceBlockMark[] = presenceBlockMarks(
      [
        peer({ sessionKey: 'a', displayName: 'Maria Souza', blockIndex: 2 }),
        peer({ sessionKey: 'b', displayName: 'João Lima', blockIndex: 2, color: '#1d4ed8' }),
        peer({ sessionKey: 'c', displayName: 'Ana Paula', blockIndex: 0, color: '#b45309' }),
        peer({ sessionKey: 'd', displayName: 'Outro capítulo', chapterId: 'cap-9' }),
        peer({ sessionKey: 'e', displayName: 'Sem cursor', blockIndex: null }),
      ],
      'cap-1',
    );

    expect(marks).toEqual([
      { blockIndex: 0, names: 'Ana Paula', initials: 'AP', color: '#b45309' },
      { blockIndex: 2, names: 'Maria Souza · João Lima', initials: 'MS', color: '#0f766e' },
    ]);
    expect(presenceBlockMarks([peer()], null)).toEqual([]);
  });

  it('decora o bloco onde a outra pessoa está e atualiza a cada heartbeat', async () => {
    const { container } = renderEditor(() => undefined);
    const paragraph = await waitFor(() => {
      const node = container.querySelector('.editmytex-editor p');
      expect(node).not.toBeNull();
      return node as HTMLElement;
    });

    expect(container.querySelector('.presence-block')).toBeNull();

    act(() => {
      usePresenceStore.getState().setSnapshot({
        sessionKey: 'minha-sessao',
        currentUserId: 'u1',
        state: { others: [peer()], locks: [], lockGranted: false },
      });
    });

    await waitFor(() => expect(container.querySelector('.presence-block')).not.toBeNull());
    expect(paragraph).toHaveClass('presence-block');
    expect(paragraph).toHaveAttribute('data-presence-name', 'Maria Souza');
    expect(paragraph.getAttribute('style')).toContain('--presence-color: #0f766e');

    // Na margem: avatar circular com as iniciais; o nome completo fica no tooltip.
    const marker = paragraph.querySelector('.presence-marker');
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute('title', 'Maria Souza');
    expect(marker).toHaveAttribute('aria-label', 'Presença: Maria Souza');
    expect(marker?.querySelector('.presence-marker__avatar')?.textContent).toBe('MS');
    expect(marker?.getAttribute('style')).toContain('--presence-color: #0f766e');
    // O nome não é escrito na vertical nem ocupa o corpo do bloco.
    expect(paragraph.textContent).not.toContain('Maria Souza');

    // O heartbeat seguinte move a pessoa para outro bloco (o título).
    act(() => {
      usePresenceStore.getState().setSnapshot({
        sessionKey: 'minha-sessao',
        currentUserId: 'u1',
        state: { others: [peer({ blockIndex: 0 })], locks: [], lockGranted: false },
      });
    });

    await waitFor(() => {
      const heading = container.querySelector('.editmytex-editor h1');
      expect(heading).toHaveClass('presence-block');
      expect(heading).toHaveAttribute('data-presence-name', 'Maria Souza');
      expect(heading?.querySelector('.presence-marker__avatar')?.textContent).toBe('MS');
    });
    expect(paragraph).not.toHaveClass('presence-block');
    expect(paragraph.querySelector('.presence-marker')).toBeNull();
  });

  it('não mostra marcador para a própria pessoa', async () => {
    const { container } = renderEditor(() => undefined);
    await waitFor(() => expect(container.querySelector('.editmytex-editor p')).not.toBeNull());

    act(() => {
      usePresenceStore.getState().setSnapshot({
        sessionKey: 'minha-sessao',
        currentUserId: 'u1',
        state: {
          others: [peer({ userId: 'u1', displayName: 'Eu mesma', sessionKey: 'outra-aba' })],
          locks: [],
          lockGranted: false,
        },
      });
    });

    await waitFor(() => expect(usePresenceStore.getState().others).toHaveLength(0));
    expect(container.querySelector('.presence-block')).toBeNull();
  });
});
