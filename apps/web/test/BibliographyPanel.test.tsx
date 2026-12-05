import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BibEntry } from '@editmytex/shared';
import { BibliographyPanel } from '../src/sidebar/BibliographyPanel';
import {
  CITATION_DRAG_TYPE,
  INSERT_EVENT,
  OPEN_READER_EVENT,
} from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

const entries: BibEntry[] = [
  {
    id: 'b1',
    projectId: 'p1',
    attachment: { filename: 'silva.pdf', size: 2048, uploadedAt: '2024-01-02T00:00:00.000Z' },
    key: 'silva2024',
    type: 'article',
    fields: {
      author: 'Silva, João',
      title: 'Redes neurais aplicadas à educação',
      journal: 'Revista Brasileira de Informática',
      year: '2024',
    },
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'b2',
    projectId: 'p1',
    attachment: null,
    key: 'vaswani2017',
    type: 'inproceedings',
    fields: {
      author: 'Vaswani, Ashish',
      title: 'Attention is all you need',
      booktitle: 'NeurIPS',
      year: '2017',
    },
    createdAt: '2024-03-01T00:00:00.000Z',
  },
];

const counts = new Map([['silva2024', 2]]);

function setup(canWrite = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <BibliographyPanel
          projectId="p1"
          projectTitle="Dissertação"
          entries={entries}
          citationCounts={counts}
          citationStyle="abnt"
          canWrite={canWrite}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('painel Bibliografia', () => {
  it('mostra as duas linhas: autor (ano) em destaque e título abaixo', () => {
    setup();
    expect(document.querySelector('.bib-item__label')?.textContent).toBe('Silva (2024)');
    expect(document.querySelector('.bib-item__title')?.textContent).toBe(
      'Redes neurais aplicadas à educação',
    );
    expect(screen.getByText('citada 2×')).toBeInTheDocument();
    expect(screen.queryByText('não citada')).not.toBeInTheDocument();
  });

  it('busca por autor, título, ano e chave', async () => {
    const user = userEvent.setup();
    setup();
    const search = screen.getByRole('searchbox', { name: 'Buscar referências' });

    await user.type(search, 'vaswani');
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);

    await user.clear(search);
    await user.type(search, 'neurais');
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);

    await user.clear(search);
    await user.type(search, '2017');
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);

    await user.clear(search);
    await user.type(search, 'silva2024');
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);

    await user.clear(search);
    await user.type(search, 'nada');
    expect(screen.getByText('Nenhuma referência encontrada.')).toBeInTheDocument();
  });

  it('filtra citadas e não citadas', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Citadas' }));
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);
    expect(screen.getByText('Silva (2024)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Não citadas' }));
    expect(document.querySelectorAll('.bib-item')).toHaveLength(1);
    expect(screen.getByText('Vaswani (2017)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(document.querySelectorAll('.bib-item')).toHaveLength(2);
  });

  it('ordena por autor, ano e recentes', async () => {
    const user = userEvent.setup();
    setup();
    const sort = screen.getByRole('combobox', { name: 'Ordenar referências' });
    const first = () => document.querySelector('.bib-item__label')?.textContent;

    expect(first()).toBe('Silva (2024)');
    await user.selectOptions(sort, 'year');
    expect(first()).toBe('Silva (2024)');
    await user.selectOptions(sort, 'recent');
    expect(first()).toBe('Vaswani (2017)');
  });

  it('agrupa por tipo de publicação', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Agrupar por tipo' }));
    expect(screen.getByText('Artigo em periódico')).toBeInTheDocument();
    expect(screen.getByText('Trabalho em evento')).toBeInTheDocument();
  });

  it('insere a citação pelo clique e pelo arrasto', async () => {
    const user = userEvent.setup();
    setup();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(INSERT_EVENT, listener);

    await user.click(screen.getByRole('button', { name: 'Citar Silva (2024)' }));
    window.removeEventListener(INSERT_EVENT, listener);

    expect(dispatched).toEqual([
      {
        type: 'citation',
        attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
      },
    ]);

    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(screen.getByRole('button', { name: 'Citar Vaswani (2017)' }), {
      dataTransfer,
    });
    expect(dataTransfer.setData).toHaveBeenCalledWith(CITATION_DRAG_TYPE, 'vaswani2017');
  });

  it('abre o leitor de referência pelo clipe do PDF anexado', async () => {
    const user = userEvent.setup();
    setup();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_READER_EVENT, listener);
    await user.click(screen.getByRole('button', { name: 'Abrir PDF de Silva (2024)' }));
    window.removeEventListener(OPEN_READER_EVENT, listener);

    expect(dispatched).toEqual([{ bibId: 'b1' }]);
  });

  it('oferece anexar, abrir e remover PDF no menu', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Opções da referência silva2024' }));
    expect(screen.getByRole('menuitem', { name: 'Anexar PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Abrir PDF' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Remover PDF' })).toBeInTheDocument();
  });

  it('esconde adição e exclusão para revisores, mantendo a exportação', async () => {
    const user = userEvent.setup();
    setup(false);

    await user.click(screen.getByRole('button', { name: 'Adicionar referência' }));
    expect(screen.queryByRole('menuitem', { name: 'Adicionar manualmente' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Adicionar por DOI' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Exportar .bib' })).toBeInTheDocument();
  });
});
