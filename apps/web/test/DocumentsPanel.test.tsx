import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ChapterSummary } from '@editmytex/shared';
import { DocumentsPanel } from '../src/sidebar/DocumentsPanel';
import { OPEN_HISTORY_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

function chapter(
  id: string,
  title: string,
  kind: ChapterSummary['kind'],
  overrides: Partial<ChapterSummary> = {},
): ChapterSummary {
  return {
    id,
    projectId: 'p1',
    title,
    kind,
    position: Number(id.slice(1)) - 1,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const chapters: ChapterSummary[] = [
  chapter('c1', 'Introdução', 'chapter', { wordGoal: 2000 }),
  chapter('c2', 'Fundamentação teórica', 'chapter'),
  chapter('c3', 'Questionário', 'appendix'),
  chapter('c4', 'Instrumento de coleta', 'annex', { included: false }),
];

const wordCounts = new Map([
  ['c1', 1500],
  ['c2', 320],
  ['c3', 40],
  ['c4', 0],
]);

function setup(canWrite = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  const onSelectChapter = vi.fn();
  const onOpenHistory = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <DocumentsPanel
          projectId="p1"
          chapters={chapters}
          activeChapterId="c1"
          onSelectChapter={onSelectChapter}
          wordCounts={wordCounts}
          canWrite={canWrite}
          onOpenHistory={onOpenHistory}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onSelectChapter, onOpenHistory };
}

describe('painel Documentos', () => {
  it('separa capítulos, apêndices e anexos', () => {
    setup();
    expect(screen.getByText('Capítulos')).toBeInTheDocument();
    expect(screen.getByText('Apêndices')).toBeInTheDocument();
    expect(screen.getByText('Anexos')).toBeInTheDocument();
    expect(screen.getByTitle('Introdução')).toBeInTheDocument();
    expect(screen.getByTitle('Questionário')).toBeInTheDocument();
  });

  it('mostra a contagem de palavras e a meta de cada capítulo', () => {
    setup();
    expect(screen.getByText('1.500 palavras de 2.000')).toBeInTheDocument();
    expect(screen.getByText('320 palavras')).toBeInTheDocument();
    const progress = screen.getByRole('progressbar', { name: 'Meta de palavras de Introdução' });
    expect(progress).toHaveAttribute('aria-valuenow', '1500');
    expect(progress).toHaveAttribute('aria-valuemax', '2000');
  });

  it('marca o documento excluído do PDF', () => {
    setup();
    expect(screen.getByLabelText('Excluído do PDF')).toBeInTheDocument();
  });

  it('abre o histórico pelo menu do documento', async () => {
    const user = userEvent.setup();
    const { onOpenHistory } = setup();
    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(OPEN_HISTORY_EVENT, listener);

    await user.click(screen.getByRole('button', { name: 'Opções de Introdução' }));
    await user.click(screen.getByRole('menuitem', { name: 'Histórico' }));

    window.removeEventListener(OPEN_HISTORY_EVENT, listener);
    expect(onOpenHistory).toHaveBeenCalledWith('c1');
    expect(dispatched).toEqual([]);
  });

  it('esconde as ações de escrita para revisores, mantendo o histórico', async () => {
    const user = userEvent.setup();
    setup(false);

    expect(screen.queryByRole('button', { name: 'Adicionar documento' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Opções de Introdução' }));
    expect(screen.queryByRole('menuitem', { name: 'Renomear' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Excluir documento' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Histórico' })).toBeInTheDocument();
  });

  it('cria documento escolhendo o tipo de seção', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Adicionar documento' }));
    expect(screen.getByRole('dialog', { name: 'Adicionar documento' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tipo de seção')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Capítulo (numerado)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Anexo (documento de terceiros)' })).toBeInTheDocument();
  });

  it('permite definir a meta de palavras pelo menu', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: 'Opções de Introdução' }));
    await user.click(screen.getByRole('menuitem', { name: 'Definir meta de palavras' }));

    const dialog = screen.getByRole('dialog', { name: 'Meta de palavras' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByLabelText('Palavras')).toHaveValue(2000);
  });
});
