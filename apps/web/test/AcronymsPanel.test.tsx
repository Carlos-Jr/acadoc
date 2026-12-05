import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Acronym } from '@editmytex/shared';
import { queryKeys } from '../src/api/keys';
import { AcronymsPanel } from '../src/sidebar/AcronymsPanel';
import { INSERT_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

const acronyms: Acronym[] = [
  { id: 'a1', projectId: 'p1', key: 'LLM', long: 'Large Language Model', createdAt: '2024-01-01T00:00:00.000Z' },
  { id: 'a2', projectId: 'p1', key: 'IA', long: 'Inteligência Artificial', createdAt: '2024-01-01T00:00:00.000Z' },
];

function setup(canWrite = true, usage = new Map([['LLM', 4]])) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(queryKeys.acronyms('p1'), acronyms);
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AcronymsPanel projectId="p1" usage={usage} canWrite={canWrite} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('painel Siglas', () => {
  it('lista siglas e a forma por extenso com o uso no texto', () => {
    setup();
    expect(screen.getByText('LLM')).toBeInTheDocument();
    expect(screen.getByText('Large Language Model')).toBeInTheDocument();
    expect(screen.getByText('4 usos')).toBeInTheDocument();
    expect(screen.queryByText('não usada')).not.toBeInTheDocument();
  });

  it('avisa sobre siglas que não aparecem no texto', () => {
    setup();
    expect(screen.getByRole('status')).toHaveTextContent('1 sigla não aparece no texto.');
  });

  it('busca pela sigla e pela forma longa', async () => {
    const user = userEvent.setup();
    setup();
    const search = screen.getByRole('searchbox', { name: 'Buscar siglas' });

    await user.type(search, 'large');
    expect(screen.queryByText('IA')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'inteligencia');
    expect(screen.getByText('Inteligência Artificial')).toBeInTheDocument();
    expect(screen.queryByText('Large Language Model')).not.toBeInTheDocument();
  });

  it('insere a sigla no cursor pelo evento combinado com o editor', async () => {
    const user = userEvent.setup();
    setup();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(INSERT_EVENT, listener);

    await user.click(screen.getByRole('button', { name: 'Inserir sigla LLM' }));
    window.removeEventListener(INSERT_EVENT, listener);

    expect(dispatched).toEqual([{ type: 'acronym', attrs: { key: 'LLM' } }]);
  });

  it('abre o formulário de edição e de criação', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Adicionar sigla' }));
    expect(screen.getByRole('dialog', { name: 'Adicionar sigla' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    await user.click(screen.getByRole('button', { name: 'Opções da sigla LLM' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar sigla' }));
    expect(screen.getByLabelText('Sigla')).toHaveValue('LLM');
    expect(screen.getByLabelText('Forma por extenso')).toHaveValue('Large Language Model');
  });

  it('esconde as ações de escrita para revisores', async () => {
    const user = userEvent.setup();
    setup(false);

    expect(screen.queryByRole('button', { name: 'Adicionar sigla' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Opções da sigla LLM' })).not.toBeInTheDocument();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(INSERT_EVENT, listener);
    await user.click(screen.getByRole('button', { name: 'Inserir sigla LLM' }));
    window.removeEventListener(INSERT_EVENT, listener);
    expect(dispatched).toHaveLength(1);
  });
});
