import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChapterContent, ChapterSummary } from '@acadoc/shared';
import { OutlinePanel } from '../src/sidebar/OutlinePanel';
import { REFERENCE_DRAG_TYPE, SCROLL_TO_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

const chapters: ChapterSummary[] = [
  {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'c2',
    projectId: 'p1',
    title: 'Metodologia',
    kind: 'chapter',
    position: 1,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'c3',
    projectId: 'p1',
    title: 'Resultados',
    kind: 'chapter',
    position: 2,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
];

const content: ChapterContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1, label: 'sec-metodologia' }, content: [{ type: 'text', text: 'Metodologia' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] },
    { type: 'heading', attrs: { level: 2, label: 'sec-amostra' }, content: [{ type: 'text', text: 'Amostra' }] },
    { type: 'heading', attrs: { level: 3, label: 'sec-coleta' }, content: [{ type: 'text', text: 'Coleta de dados' }] },
    { type: 'figure', attrs: { imageId: 'i1', caption: 'Fluxo da pesquisa', label: 'fig-fluxo' } },
    { type: 'table', attrs: { caption: 'Perfil da amostra', label: 'tab-perfil' }, content: [] },
    { type: 'mathBlock', attrs: { latex: 'x = 1', label: 'eq-modelo' } },
  ],
};

function setup() {
  render(
    <ToastProvider>
      <OutlinePanel
        chapters={chapters}
        activeChapterId="c2"
        content={content}
        offsets={new Map([['c2', { figure: 1, table: 0, equation: 2 }]])}
      />
    </ToastProvider>,
  );
}

describe('painel Estrutura', () => {
  it('numera os títulos com a numeração global do capítulo', () => {
    setup();
    const numbers = Array.from(document.querySelectorAll('.outline-item__number')).map(
      (node) => node.textContent,
    );
    expect(numbers).toEqual(['2', '2.1', '2.1.1']);
    expect(screen.getByText('Coleta de dados')).toBeInTheDocument();
  });

  it('lista figuras, tabelas e equações com o número do PDF', () => {
    setup();
    const figure = screen.getByText('Figura 2');
    const table = screen.getByText('Tabela 1');
    expect(figure.parentElement?.textContent).toContain('Fluxo da pesquisa');
    expect(table.parentElement?.textContent).toContain('Perfil da amostra');
    expect(screen.getByText('Equação 3')).toBeInTheDocument();
  });

  it('rola o editor até o título e até o elemento clicado', async () => {
    const user = userEvent.setup();
    setup();

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(SCROLL_TO_EVENT, listener);

    await user.click(screen.getByRole('button', { name: 'Ir para Seção 2.1 – Amostra' }));
    await user.click(screen.getByRole('button', { name: 'Ir para Figura 2' }));

    window.removeEventListener(SCROLL_TO_EVENT, listener);
    expect(dispatched).toEqual([{ label: 'sec-amostra' }, { label: 'fig-fluxo' }]);
  });

  it('copia a referência da seção e arrasta o rótulo para o texto', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    setup();

    await user.click(screen.getByRole('button', { name: 'Copiar referência de Amostra' }));
    expect(writeText).toHaveBeenCalledWith('Seção 2.1 – Amostra');

    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(
      screen.getByRole('button', { name: 'Ir para Seção 2.1 – Amostra' }),
      { dataTransfer },
    );
    expect(dataTransfer.setData).toHaveBeenCalledWith(REFERENCE_DRAG_TYPE, 'sec-amostra');
  });

  it('mostra um estado vazio quando não há capítulo aberto', () => {
    render(
      <ToastProvider>
        <OutlinePanel chapters={chapters} activeChapterId={null} content={null} offsets={new Map()} />
      </ToastProvider>,
    );
    expect(screen.getByText('Abra um capítulo com títulos para ver a estrutura.')).toBeInTheDocument();
    expect(
      screen.getByText('Nenhuma figura, tabela ou equação numerada neste capítulo.'),
    ).toBeInTheDocument();
  });
});
