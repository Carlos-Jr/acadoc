import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChapterContent, ChapterSummary } from '@acadoc/shared';
import { OutlinePanel } from '../src/sidebar/OutlinePanel';
import { REFERENCE_DRAG_TYPE, SCROLL_TO_EVENT } from '../src/sidebar/events';
import { ToastProvider } from '../src/ui';

function chapter(id: string, title: string, position: number, extra: Partial<ChapterSummary> = {}): ChapterSummary {
  return {
    id,
    projectId: 'p1',
    title,
    kind: 'chapter',
    position,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
    ...extra,
  };
}

const chapters: ChapterSummary[] = [
  chapter('c1', 'Introdução', 0),
  chapter('ap', 'Questionário', 1, { kind: 'appendix' }),
  chapter('c2', 'Metodologia', 2),
  chapter('rascunho', 'Rascunho', 3, { included: false }),
  chapter('c3', 'Resultados', 4),
];

const heading = (level: number, text: string, label: string) => ({
  type: 'heading',
  attrs: { level, label },
  content: [{ type: 'text', text }],
});

const contents = new Map<string, ChapterContent>([
  [
    'c1',
    {
      type: 'doc',
      content: [
        heading(1, 'Introdução', 'sec-introducao'),
        heading(2, 'Objetivos', 'sec-objetivos'),
        { type: 'figure', attrs: { imageId: 'i0', caption: 'Contexto', label: 'fig-contexto' } },
      ],
    },
  ],
  [
    'c2',
    {
      type: 'doc',
      content: [
        heading(1, 'Metodologia', 'sec-metodologia'),
        { type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] },
        heading(2, 'Amostra', 'sec-amostra'),
        heading(3, 'Coleta de dados', 'sec-coleta'),
        { type: 'figure', attrs: { imageId: 'i1', caption: 'Fluxo da pesquisa', label: 'fig-fluxo' } },
        { type: 'table', attrs: { caption: 'Perfil da amostra', label: 'tab-perfil' }, content: [] },
        { type: 'mathBlock', attrs: { latex: 'x = 1', label: 'eq-modelo' } },
      ],
    },
  ],
  ['c3', { type: 'doc', content: [heading(1, 'Resultados', 'sec-resultados')] }],
  ['ap', { type: 'doc', content: [heading(1, 'Questionário', 'sec-questionario')] }],
  ['rascunho', { type: 'doc', content: [heading(1, 'Rascunho', 'sec-rascunho')] }],
]);

const offsets = new Map([
  ['c1', { figure: 0, table: 0, chart: 0, equation: 0 }],
  ['c2', { figure: 1, table: 0, chart: 0, equation: 2 }],
]);

function setup(activeChapterId: string | null = 'c2') {
  render(
    <ToastProvider>
      <OutlinePanel chapters={chapters} activeChapterId={activeChapterId} contents={contents} offsets={offsets} />
    </ToastProvider>,
  );
}

const numbers = () =>
  Array.from(document.querySelectorAll('.outline-item__number')).map((node) => node.textContent);

describe('painel Estrutura', () => {
  it('mostra a estrutura de todos os capítulos incluídos no PDF, na ordem de leitura', () => {
    setup();
    // capítulos 1, 2, 3; o apêndice vem depois; o capítulo excluído do PDF não aparece
    expect(numbers()).toEqual(['1', '1.1', '2', '2.1', '2.1.1', '3', 'A']);
    expect(screen.queryByText('Rascunho')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ir para Apêndice A – Questionário' })).toBeInTheDocument();
  });

  it('destaca o capítulo aberto', () => {
    setup('c2');
    const current = document.querySelector('[aria-current="true"]');
    expect(current?.textContent).toContain('Metodologia');
  });

  it('lista figuras, tabelas e equações de todo o documento com o número do PDF', () => {
    setup();
    expect(screen.getByText('Figura 1').parentElement?.textContent).toContain('Contexto');
    expect(screen.getByText('Figura 2').parentElement?.textContent).toContain('Fluxo da pesquisa');
    expect(screen.getByText('Tabela 1').parentElement?.textContent).toContain('Perfil da amostra');
    expect(screen.getByText('Equação 3')).toBeInTheDocument();
  });

  it('no capítulo aberto rola até o ponto; em outro capítulo abre o capítulo e vai ao alvo', async () => {
    const user = userEvent.setup();
    setup('c2');
    const scrolled: unknown[] = [];
    const navigated: unknown[] = [];
    const onScroll = (event: Event) => scrolled.push((event as CustomEvent).detail);
    const onNavigate = (event: Event) => navigated.push((event as CustomEvent).detail);
    window.addEventListener(SCROLL_TO_EVENT, onScroll);
    window.addEventListener('acadoc:navigate', onNavigate);

    await user.click(screen.getByRole('button', { name: 'Ir para Seção 2.1 – Amostra' }));
    await user.click(screen.getByRole('button', { name: 'Ir para Figura 2' }));
    await user.click(screen.getByRole('button', { name: 'Ir para Seção 1.1 – Objetivos' }));
    await user.click(screen.getByRole('button', { name: 'Ir para Figura 1' }));

    window.removeEventListener(SCROLL_TO_EVENT, onScroll);
    window.removeEventListener('acadoc:navigate', onNavigate);
    expect(scrolled).toEqual([{ label: 'sec-amostra' }, { label: 'fig-fluxo' }]);
    expect(navigated).toEqual([
      { chapterId: 'c1', target: 'sec-objetivos' },
      { chapterId: 'c1', target: 'fig-contexto' },
    ]);
  });

  it('copia a referência da seção e arrasta o rótulo para o texto', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    setup();

    await user.click(screen.getByRole('button', { name: 'Copiar referência de Amostra' }));
    expect(writeText).toHaveBeenCalledWith('Seção 2.1 – Amostra');

    const dataTransfer = { setData: vi.fn(), effectAllowed: '' };
    fireEvent.dragStart(screen.getByRole('button', { name: 'Ir para Seção 1.1 – Objetivos' }), { dataTransfer });
    expect(dataTransfer.setData).toHaveBeenCalledWith(REFERENCE_DRAG_TYPE, 'sec-objetivos');
  });

  it('mostra estados vazios quando o documento ainda não tem títulos', () => {
    render(
      <ToastProvider>
        <OutlinePanel chapters={chapters} activeChapterId={null} contents={new Map()} offsets={new Map()} />
      </ToastProvider>,
    );
    expect(screen.getByText('Os títulos dos capítulos incluídos no PDF aparecem aqui.')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma figura, tabela ou equação numerada no documento.')).toBeInTheDocument();
  });
});
