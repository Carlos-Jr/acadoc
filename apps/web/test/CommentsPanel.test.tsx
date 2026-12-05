import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Comment } from '@editmytex/shared';
import { CommentsPanel } from '../src/sidebar/CommentsPanel';
import { SCROLL_TO_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

const comments: Comment[] = [
  {
    id: 'k1',
    projectId: 'p1',
    chapterId: 'c1',
    authorId: 'u2',
    authorName: 'Orientador',
    anchor: { quote: 'trecho comentado', prefix: 'antes ', suffix: ' depois' },
    body: 'Precisa de uma referência aqui.',
    resolved: false,
    replies: [
      {
        id: 'r1',
        authorId: 'u1',
        authorName: 'Ana',
        body: 'Vou incluir.',
        createdAt: '2024-02-02T10:00:00.000Z',
      },
    ],
    createdAt: '2024-02-01T10:00:00.000Z',
  },
  {
    id: 'k2',
    projectId: 'p1',
    chapterId: 'c1',
    authorId: 'u1',
    authorName: 'Ana',
    anchor: { quote: 'outro trecho', prefix: '', suffix: '' },
    body: 'Rever o parágrafo.',
    resolved: true,
    replies: [],
    createdAt: '2024-02-03T10:00:00.000Z',
  },
  {
    id: 'k3',
    projectId: 'p1',
    chapterId: 'c2',
    authorId: 'u2',
    authorName: 'Orientador',
    anchor: { quote: 'de outro capítulo', prefix: '', suffix: '' },
    body: 'Comentário de outro capítulo.',
    resolved: false,
    replies: [],
    createdAt: '2024-02-04T10:00:00.000Z',
  },
];

function setup(currentUserId = 'u1', canModerate = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <CommentsPanel
          projectId="p1"
          chapterId="c1"
          comments={comments}
          currentUserId={currentUserId}
          canModerate={canModerate}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('painel Comentários', () => {
  it('lista apenas os comentários do capítulo aberto e filtra abertos/resolvidos', async () => {
    const user = userEvent.setup();
    setup();

    expect(screen.getByText('Precisa de uma referência aqui.')).toBeInTheDocument();
    expect(screen.queryByText('Comentário de outro capítulo.')).not.toBeInTheDocument();
    expect(screen.queryByText('Rever o parágrafo.')).not.toBeInTheDocument();
    expect(screen.getByText('1 aberto')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Resolvidos' }));
    expect(screen.getByText('Rever o parágrafo.')).toBeInTheDocument();
    expect(screen.queryByText('Precisa de uma referência aqui.')).not.toBeInTheDocument();
  });

  it('navega até o trecho comentado no editor', async () => {
    const user = userEvent.setup();
    setup();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(SCROLL_TO_EVENT, listener);

    await user.click(screen.getByRole('button', { name: '“trecho comentado”' }));
    window.removeEventListener(SCROLL_TO_EVENT, listener);

    expect(dispatched).toEqual([
      {
        quote: 'trecho comentado',
        prefix: 'antes ',
        suffix: ' depois',
        commentId: 'k1',
      },
    ]);
  });

  it('mostra as respostas e habilita a resposta ao digitar', async () => {
    const user = userEvent.setup();
    setup();

    expect(screen.getByText('Vou incluir.')).toBeInTheDocument();
    const send = screen.getByRole('button', { name: 'Enviar resposta' });
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText('Responder a Orientador'), 'Obrigada!');
    expect(send).toBeEnabled();
  });

  it('permite resolver e reabrir', async () => {
    const user = userEvent.setup();
    setup();

    expect(screen.getByRole('button', { name: 'Resolver' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Resolvidos' }));
    expect(screen.getByRole('button', { name: 'Reabrir' })).toBeInTheDocument();
  });

  it('mostra excluir só para o autor ou para o dono do projeto', async () => {
    const user = userEvent.setup();
    setup('u1', false);
    expect(screen.queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Resolvidos' }));
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
  });
});
