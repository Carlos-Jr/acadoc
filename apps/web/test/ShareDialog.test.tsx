import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProjectMember } from '@editmytex/shared';
import { queryKeys } from '../src/api/keys';
import { ShareDialog } from '../src/dialogs/ShareDialog';
import { ToastProvider } from '../src/ui';

const members: ProjectMember[] = [
  { userId: 'u1', username: 'ana', displayName: 'Ana Souza', role: 'owner' },
  { userId: 'u2', username: 'bruno', displayName: 'Bruno Lima', role: 'editor' },
  { userId: 'u3', username: 'carla', displayName: 'Carla Dias', role: 'reviewer' },
];

function setup(canManage = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(queryKeys.members('p1'), members);
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ShareDialog open projectId="p1" canManage={canManage} onClose={() => undefined} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('diálogo de compartilhamento', () => {
  it('lista os membros com o papel de cada um', () => {
    setup();
    expect(screen.getByText('Ana Souza')).toBeInTheDocument();
    expect(screen.getByText('@bruno')).toBeInTheDocument();
    expect(screen.getByText('Dono')).toBeInTheDocument();
    expect(screen.getAllByRole('combobox', { name: /Papel de/ })).toHaveLength(2);
  });

  it('adiciona membro informando usuário e papel', () => {
    setup();
    expect(screen.getByLabelText('Nome de usuário')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Papel' })).toHaveValue('reviewer');
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeInTheDocument();
  });

  it('altera o papel de um membro pelo seletor', () => {
    setup();
    const select = screen.getByRole('combobox', { name: 'Papel de Bruno Lima' });
    expect(select).toHaveValue('editor');
  });

  it('pede confirmação antes de remover', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Remover Bruno Lima' }));
    expect(screen.getByText(/deixa de acessar o texto imediatamente/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remover' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
  });

  it('não oferece gerenciamento para quem não é dono', () => {
    setup(false);
    expect(screen.getByText('Apenas o dono do projeto pode gerenciar membros.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Nome de usuário')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover Bruno Lima' })).not.toBeInTheDocument();
    expect(screen.getByText('Dono')).toBeInTheDocument();
  });
});
