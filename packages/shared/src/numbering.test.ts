import { describe, expect, it } from 'vitest';
import type { DocNode } from './types.js';
import {
  computeNumbering,
  computeSections,
  formattedReference,
  projectNumbering,
  referenceText,
  walkDoc,
  type ProjectChapterPart,
} from './numbering.js';

function doc(...content: DocNode[]): DocNode {
  return { type: 'doc', content };
}

function heading(level: number, text: string, label: string | null = null): DocNode {
  return { type: 'heading', attrs: { level, label }, content: [{ type: 'text', text }] };
}

function figure(label: string): DocNode {
  return { type: 'figure', attrs: { imageId: 'img-1', caption: 'Arquitetura', label } };
}

function equation(label: string | null): DocNode {
  return { type: 'mathBlock', attrs: { latex: 'E = mc^2', label } };
}

function part(
  chapterId: string,
  content: DocNode,
  kind: ProjectChapterPart['kind'] = 'chapter',
): ProjectChapterPart {
  return { chapterId, chapterTitle: chapterId, content, included: true, kind };
}

describe('numeração do projeto', () => {
  it('numera figuras e todas as equações (com ou sem rótulo) em ordem de documento', () => {
    const numbering = computeNumbering(walkDoc(doc(
      figure('fig-a'),
      equation(null),
      equation('eq-um'),
      figure('fig-b'),
    )));

    expect(numbering.figures.map((item) => item.number)).toEqual([1, 2]);
    // A equação sem rótulo também é numerada (1); só a rotulada é citável (2).
    expect(numbering.equations.map((item) => item.number)).toEqual([2]);
    expect(numbering.byLabel.get('fig-b')?.number).toBe(2);
    expect(numbering.byLabel.has('eq-um')).toBe(true);
  });

  it('numera seções por capítulo, apêndice e anexo', () => {
    const sections = computeSections([
      part('cap-1', doc(heading(1, 'Introdução'), heading(2, 'Contexto'), heading(2, 'Objetivo'))),
      part('cap-2', doc(heading(1, 'Método'), heading(2, 'Coleta'), heading(3, 'Instrumentos'))),
      part('ap-1', doc(heading(1, 'Questionário')), 'appendix'),
      part('an-1', doc(heading(1, 'Documento recebido')), 'annex'),
    ]);

    expect(sections.map((item) => item.numberText)).toEqual([
      '1',
      '1.1',
      '1.2',
      '2',
      '2.1',
      '2.1.1',
      'A',
      'A',
    ]);
    expect(sections.map((item) => item.kind)).toEqual([
      'section',
      'section',
      'section',
      'section',
      'section',
      'section',
      'appendix',
      'annex',
    ]);
  });

  it('junta figuras, tabelas, equações e seções no índice por rótulo', () => {
    const numbering = projectNumbering([
      part('cap-1', doc(heading(1, 'Introdução', 'sec-intro'), figure('fig-a'))),
      part('cap-2', doc(heading(1, 'Método', 'sec-metodo'), heading(2, 'Coleta', 'sec-coleta'))),
      part('cap-excluido', doc(heading(1, 'Fora do PDF', 'sec-fora'), figure('fig-fora')), 'chapter'),
    ].map((item) => ({ ...item, included: item.chapterId !== 'cap-excluido' })));

    expect(numbering.figures.map((item) => item.label)).toEqual(['fig-a']);
    expect(numbering.byLabel.get('sec-coleta')?.numberText).toBe('2.1');
    expect(numbering.byLabel.has('sec-fora')).toBe(false);
    expect(numbering.byLabel.has('fig-fora')).toBe(false);
  });

  it('formata as referências como no editor', () => {
    const numbering = projectNumbering([
      part('cap-3', doc(
        heading(1, 'Resultados', 'sec-resultados'),
        heading(2, 'Análise', 'sec-analise'),
        figure('fig-arquitetura'),
        equation('eq-energia'),
      )),
      part('cap-4', doc(heading(1, 'Outro capítulo'), figure('fig-duas'))),
    ]);

    const section = numbering.byLabel.get('sec-analise')!;
    expect(referenceText(section)).toBe('Seção 1.1');
    expect(formattedReference(section, 'number-title')).toBe('Seção 1.1 – Análise');

    const figureItem = numbering.byLabel.get('fig-duas')!;
    expect(figureItem.number).toBe(2);
    expect(referenceText(figureItem)).toBe('Figura 2');
    expect(referenceText(numbering.byLabel.get('eq-energia')!)).toBe('Equação (1)');
  });
});
