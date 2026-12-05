import { describe, expect, it } from 'vitest';
import type { DocNode } from '@editmytex/shared';
import {
  chapterOffset,
  computeProjectIndex,
  findReference,
  globalNumber,
  referenceSnippet,
  referenceText,
  type ProjectChapterPart,
} from '../src/editor/numbering';

const figure = (label: string | null, caption = ''): DocNode => ({
  type: 'figure',
  attrs: { imageId: 'img', caption, label, width: 80 },
});

const math = (label: string | null): DocNode => ({
  type: 'mathBlock',
  attrs: { latex: 'E = mc^2', label },
});

const table = (label: string | null): DocNode => ({
  type: 'table',
  attrs: { caption: 'Dados coletados', label },
});

const citation = (keys: string[]): DocNode => ({
  type: 'citation',
  attrs: { keys, mode: 'parenthetical', locator: null },
});

const paragraph = (children: DocNode[]): DocNode => ({ type: 'paragraph', content: children });

function doc(...nodes: DocNode[]): DocNode {
  return { type: 'doc', content: nodes };
}

const chapters: ProjectChapterPart[] = [
  {
    chapterId: 'cap-1',
    chapterTitle: 'Introdução',
    included: true,
    content: doc(
      figure('fig-arquitetura', 'Arquitetura geral do sistema'),
      table('tab-dados'),
      math('eq-energia'),
      paragraph([citation(['vaswani2017'])]),
    ),
  },
  {
    chapterId: 'cap-2',
    chapterTitle: 'Capítulo excluído',
    included: false,
    content: doc(figure('fig-excluida'), table(null), math('eq-excluida'), paragraph([citation(['fora2020'])])),
  },
  {
    chapterId: 'cap-3',
    chapterTitle: 'Resultados',
    included: true,
    content: doc(
      figure(null),
      figure('fig-resultados', 'Resultados obtidos'),
      math('eq-final'),
      paragraph([citation(['vaswani2017', 'silva2024'])]),
    ),
  },
];

describe('índice global do projeto', () => {
  const index = computeProjectIndex(chapters);
  const { numbering } = index;

  it('numera figuras e tabelas de forma contínua entre os capítulos incluídos', () => {
    expect(numbering.figures.map((item) => [item.label, item.number])).toEqual([
      ['fig-arquitetura', 1],
      ['fig-resultados', 3],
    ]);
    expect(numbering.tables.map((item) => [item.label, item.number])).toEqual([['tab-dados', 1]]);
    expect(referenceText(numbering.figures[0]!) as string).toBe('Figura 1');
    expect(referenceText(numbering.figures[1]!) as string).toBe('Figura 3');
  });

  it('numera equações continuamente e ignora as que não têm rótulo', () => {
    expect(numbering.equations.map((item) => [item.label, item.number])).toEqual([
      ['eq-energia', 1],
      ['eq-final', 2],
    ]);
    expect(referenceText(numbering.equations[1]!)).toBe('Equação (2)');
  });

  it('não numera capítulos excluídos', () => {
    expect(findReference(numbering, 'fig-excluida')).toBeNull();
    expect(findReference(numbering, 'eq-excluida')).toBeNull();
    expect(index.offsets.has('cap-2')).toBe(false);
  });

  it('guarda a legenda e o capítulo de cada alvo', () => {
    const figura = findReference(numbering, 'fig-arquitetura');
    expect(figura).toMatchObject({
      kind: 'figure',
      number: 1,
      caption: 'Arquitetura geral do sistema',
      chapterId: 'cap-1',
      chapterTitle: 'Introdução',
    });
    expect(findReference(numbering, 'tab-dados')?.chapterTitle).toBe('Introdução');
  });

  it('registra o deslocamento de cada capítulo incluído', () => {
    expect(chapterOffset(index.offsets, 'cap-1')).toEqual({ figure: 0, table: 0, chart: 0, equation: 0 });
    expect(chapterOffset(index.offsets, 'cap-3')).toEqual({ figure: 1, table: 1, chart: 0, equation: 1 });
    expect(chapterOffset(index.offsets, null)).toEqual({ figure: 0, table: 0, chart: 0, equation: 0 });
    expect(globalNumber(index.offsets, 'cap-3', 'figure', 1)).toBe(2);
    expect(globalNumber(index.offsets, 'cap-3', 'figure', 2)).toBe(3);
    expect(globalNumber(index.offsets, 'cap-3', 'figure', null)).toBeNull();
  });

  it('numera as citações pela ordem da primeira ocorrência', () => {
    expect([...index.citationNumbers.entries()]).toEqual([
      ['vaswani2017', 1],
      ['silva2024', 2],
    ]);
    expect(index.citationNumbers.has('fora2020')).toBe(false);
  });

  it('monta o trecho com número e legenda', () => {
    expect(referenceSnippet(numbering.figures[0]!)).toBe(
      'Figura 1 — Arquitetura geral do sistema',
    );
    expect(referenceSnippet(numbering.equations[0]!)).toBe('Equação (1)');
    expect(
      referenceSnippet({ ...numbering.figures[0]!, caption: 'a'.repeat(80) }, 20),
    ).toBe(`Figura 1 — ${'a'.repeat(19)}…`);
  });
});
