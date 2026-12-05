import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ChapterLock, ChapterSummary, PresenceUser } from '@editmytex/shared';
import { PresenceAvatars } from '../src/presence';
import { DocumentsPanel } from '../src/sidebar/DocumentsPanel';
import { ToastProvider } from '../src/ui';

function peer(index: number, overrides: Partial<PresenceUser> = {}): PresenceUser {
  return {
    userId: `u${index + 1}`,
    displayName: ['Maria Souza', 'João Lima', 'Ana Paula', 'Pedro Alves', 'Rita Gomes'][index] ?? `Pessoa ${index}`,
    color: ['#0f766e', '#1d4ed8', '#b45309', '#7e22ce', '#b91c1c'][index] ?? '#5b4bdb',
    sessionKey: `aba-${index}`,
    chapterId: 'c1',
    blockIndex: 1,
    lastSeenAt: '2026-03-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('avatares de presença no cabeçalho', () => {
  it('mostra no máximo três pessoas e soma o restante em "+N"', () => {
    const others = [peer(0), peer(1), peer(2), peer(3), peer(4)];
    render(
      <PresenceAvatars
        others={others}
        chapterTitle={(id) => (id === 'c1' ? 'Introdução' : null)}
      />,
    );

    expect(screen.getByText('MS')).toHaveAttribute('title', 'Maria Souza — Introdução');
    expect(screen.getByText('JL')).toBeInTheDocument();
    expect(screen.getByText('AP')).toBeInTheDocument();
    expect(screen.queryByText('PA')).toBeNull();
    expect(screen.getByText('+2')).toHaveAttribute('title', 'Pedro Alves — Introdução; Rita Gomes — Introdução');
    expect(
      screen.getByRole('group', { name: /Outras pessoas no projeto/ }),
    ).toHaveTextContent('+2');
  });

  it('não renderiza nada sem outras pessoas', () => {
    const { container } = render(<PresenceAvatars others={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

function chapter(id: string, title: string, position: number): ChapterSummary {
  return {
    id,
    projectId: 'p1',
    title,
    kind: 'chapter',
    position,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2026-03-01T10:00:00.000Z',
  };
}

const chapters = [chapter('c1', 'Introdução', 0), chapter('c2', 'Metodologia', 1)];

const locks: ChapterLock[] = [
  {
    chapterId: 'c2',
    userId: 'u2',
    displayName: 'João Lima',
    sessionKey: 'aba-1',
    since: '2026-03-01T10:00:00.000Z',
  },
];

function renderDocuments(presence: PresenceUser[], chapterLocks: ChapterLock[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <DocumentsPanel
          projectId="p1"
          chapters={chapters}
          activeChapterId="c1"
          onSelectChapter={vi.fn()}
          wordCounts={new Map([['c1', 10], ['c2', 20]])}
          canWrite
          onOpenHistory={vi.fn()}
          presence={presence}
          locks={chapterLocks}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('presença na lista de documentos', () => {
  it('mostra quem está em cada capítulo e um cadeado no capítulo bloqueado', () => {
    const { container } = renderDocuments(
      [peer(0, { chapterId: 'c1' }), peer(1, { chapterId: 'c2' })],
      locks,
    );

    expect(screen.getByLabelText('Maria Souza está neste capítulo')).toHaveTextContent('MS');
    expect(screen.getByLabelText('João Lima está neste capítulo')).toHaveTextContent('JL');
    expect(screen.getByLabelText('João Lima está editando este capítulo')).toBeInTheDocument();
    expect(container.querySelectorAll('.doc-item__presence')).toHaveLength(2);
  });

  it('sem presença, a lista fica como antes', () => {
    const { container } = renderDocuments([]);
    expect(container.querySelector('.doc-item__presence')).toBeNull();
  });
});
