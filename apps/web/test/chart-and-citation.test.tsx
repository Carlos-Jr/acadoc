import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import type { BibEntry } from '@acadoc/shared';
import { EditorHarness } from './editorHarness';
import { nodeNumberAtPosition, referenceTargets } from '../src/editor/numbering';
import { computeNumbering } from '@acadoc/shared';
import { insertTableBlock } from '../src/editor/insert';
import { buildOutlineElements } from '../src/sidebar/outline';
import { citationDisplay } from '../src/lib/citation';
import { CitationList } from '../src/editor/menus/CitationList';
import { isValidLabel, labelKind, swapTablePrefix } from '../src/lib/labels';

const cell = (type: 'tableHeader' | 'tableCell', text: string) => ({
  type,
  content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] }],
});
const grid = (variant: 'table' | 'chart', label: string, caption: string) => ({
  type: 'table',
  attrs: { caption, label, source: '', variant },
  content: [
    { type: 'tableRow', content: [cell('tableHeader', 'A'), cell('tableHeader', 'B')] },
    { type: 'tableRow', content: [cell('tableCell', '1'), cell('tableCell', '2')] },
  ],
});

const docWithBoth = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Ver ' }, { type: 'crossRef', attrs: { target: 'tab-dados', format: 'number' } }] },
    grid('table', 'tab-dados', 'Dados'),
    grid('chart', 'qua-comparativo', 'Comparativo'),
    grid('table', 'tab-outros', 'Outros'),
    grid('chart', 'qua-resumo', 'Resumo'),
  ],
};

function mount(content: unknown) {
  let editor: Editor | null = null;
  render(<EditorHarness content={content as never} onReady={(instance) => (editor = instance)} />);
  return () => editor as unknown as Editor;
}

function tables(editor: Editor) {
  const found: Array<{ pos: number; attrs: Record<string, unknown> }> = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'table') found.push({ pos, attrs: node.attrs as Record<string, unknown> });
    return true;
  });
  return found;
}

describe('quadro (ABNT) separado de tabela', () => {
  it('numera tabelas e quadros com contadores próprios', async () => {
    const editor = mount(docWithBoth);
    await waitFor(() => expect(editor()).toBeTruthy());
    const [t1, q1, t2, q2] = tables(editor());
    const doc = editor().state.doc;
    expect(nodeNumberAtPosition(doc, t1!.pos, 'table')).toBe(1);
    expect(nodeNumberAtPosition(doc, t2!.pos, 'table')).toBe(2);
    expect(nodeNumberAtPosition(doc, q1!.pos, 'chart')).toBe(1);
    expect(nodeNumberAtPosition(doc, q2!.pos, 'chart')).toBe(2);
    expect(screen.getByText('Quadro 2.')).toBeInTheDocument();
    expect(screen.getByText('Tabela 2.')).toBeInTheDocument();
  });

  it('quadros entram como alvos de referência cruzada e no painel Estrutura', () => {
    const entries = [
      { type: 'table', attrs: { label: 'tab-dados', caption: 'Dados' } },
      { type: 'table', attrs: { label: 'qua-comparativo', caption: 'Comparativo', variant: 'chart' } },
    ];
    const targets = referenceTargets(computeNumbering(entries));
    expect(targets.map((item) => `${item.kind}:${item.number}`)).toEqual(['table:1', 'chart:1']);

    const elements = buildOutlineElements(docWithBoth as never, { figure: 0, table: 0, chart: 3, equation: 0 });
    expect(elements.filter((item) => item.kind === 'chart').map((item) => item.number)).toEqual([4, 5]);
  });

  it('"Converter em quadro" troca o rótulo e atualiza as referências do capítulo', async () => {
    const user = userEvent.setup();
    const editor = mount(docWithBoth);
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Opções da tabela' }).length).toBe(4));
    await user.click(screen.getAllByRole('button', { name: 'Opções da tabela' })[0]!);
    await user.click(screen.getByRole('menuitem', { name: 'Converter em quadro' }));

    const first = tables(editor())[0]!;
    expect(first.attrs.variant).toBe('chart');
    expect(first.attrs.label).toBe('qua-dados');
    let target = '';
    editor().state.doc.descendants((node) => {
      if (node.type.name === 'crossRef') target = String(node.attrs.target);
      return true;
    });
    expect(target).toBe('qua-dados');

    await user.click(screen.getAllByRole('button', { name: 'Opções da tabela' })[0]!);
    await user.click(screen.getByRole('menuitem', { name: 'Converter em tabela' }));
    expect(tables(editor())[0]!.attrs).toMatchObject({ variant: 'table', label: 'tab-dados' });
  });

  it('insere um quadro 3×3 com cabeçalho', async () => {
    const editor = mount({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Texto.' }] }] });
    await waitFor(() => expect(editor()).toBeTruthy());
    editor().commands.setTextSelection(7);
    insertTableBlock(editor(), 'chart');
    const [inserted] = tables(editor());
    expect(inserted?.attrs.variant).toBe('chart');
    let rows = 0;
    editor().state.doc.descendants((node) => {
      if (node.type.name === 'tableRow') rows += 1;
      return true;
    });
    expect(rows).toBe(3);
  });

  it('rótulos de quadro usam o prefixo "qua-"', () => {
    expect(isValidLabel('qua-comparativo')).toBe(true);
    expect(labelKind('qua-comparativo')).toBe('chart');
    expect(swapTablePrefix('tab-dados', 'qua')).toBe('qua-dados');
    expect(swapTablePrefix('qua-dados', 'tab')).toBe('tab-dados');
  });
});

const bib: BibEntry[] = [
  {
    id: '1',
    projectId: 'p',
    key: 'silva2024',
    type: 'article',
    fields: { author: 'Silva, João', title: 'Escrita acadêmica', year: '2024' },
    attachment: null,
    createdAt: '',
  },
  {
    id: '2',
    projectId: 'p',
    key: 'souza2020',
    type: 'book',
    fields: { author: 'Souza, Maria', title: 'Metodologia', year: '2020' },
    attachment: null,
    createdAt: '',
  },
];

describe('citação ABNT numérica e citação direta', () => {
  const numbers = new Map([
    ['souza2020', 1],
    ['silva2024', 2],
  ]);

  it('usa o número da primeira citação: "(2)" e "Silva (2)", com página', () => {
    expect(citationDisplay(['silva2024'], bib, 'parenthetical', null, 'abnt-numeric', numbers).text).toBe('(2)');
    expect(citationDisplay(['silva2024'], bib, 'narrative', null, 'abnt-numeric', numbers).text).toBe('Silva (2)');
    expect(citationDisplay(['silva2024'], bib, 'parenthetical', 'p. 10', 'abnt-numeric', numbers).text).toBe('(2, p. 10)');
    expect(citationDisplay(['souza2020', 'silva2024'], bib, 'parenthetical', null, 'abnt-numeric', numbers).text).toBe('(1, 2)');
    expect(citationDisplay(['silva2024'], bib, 'narrative', 'p. 10', 'abnt', numbers).text).toBe('Silva (2024, p. 10)');
  });

  it('o seletor mostra as duas formas em cada referência e aplica a página', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<CitationList entries={bib} citationStyle="abnt" searchable onSelect={onSelect} />);

    expect(screen.getByRole('button', { name: 'Citar entre parênteses: (Silva, 2024)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Citar no texto: Silva (2024)' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Página ou localização da citação'), 'p. 10');
    const narrative = screen.getByRole('button', { name: 'Citar no texto: Silva (2024, p. 10)' });
    await user.click(narrative);
    expect(onSelect).toHaveBeenCalledWith({ keys: ['silva2024'], mode: 'narrative', locator: 'p. 10' });
  });

  it('Enter cita entre parênteses e Shift+Enter no texto', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<CitationList entries={bib} citationStyle="abnt-numeric" citationNumbers={numbers} searchable onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: 'Citar no texto: Silva (2)' })).toBeInTheDocument();

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith({ keys: ['silva2024'], mode: 'parenthetical', locator: null });
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(onSelect).toHaveBeenLastCalledWith({ keys: ['silva2024'], mode: 'narrative', locator: null });
  });
});
