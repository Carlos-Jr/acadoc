import { describe, expect, it } from 'vitest';
import type { DocNode } from '@editmytex/shared';
import {
  computeNumberingFromDoc,
  findReference,
  nodeNumberAtPosition,
  referenceTargets,
  referenceText,
  walkDoc,
} from '../src/editor/numbering';
import { computeNumberingFromEditorDoc } from '../src/editor/numbering';
import { getSchema } from '@tiptap/core';
import { createEditorExtensions } from '../src/editor/extensions';
import { citationDisplay, citationLabel } from '../src/lib/citation';
import {
  ensureLabelPrefix,
  isValidLabel,
  labelFromFilename,
  labelKind,
  slugLabel,
} from '../src/lib/labels';

const figure = (label: string, imageId = 'img-1'): DocNode => ({
  type: 'figure',
  attrs: { imageId, caption: `Figura ${label}`, label, width: 80 },
});

const math = (latex: string, label: string | null): DocNode => ({
  type: 'mathBlock',
  attrs: { latex, label },
});

const table = (label: string | null): DocNode => ({
  type: 'table',
  attrs: { caption: 'Tabela', label },
  content: [
    {
      type: 'tableRow',
      content: [
        {
          type: 'tableHeader',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A' }] }],
        },
      ],
    },
  ],
});

function paragraphWith(children: DocNode[]): DocNode {
  return { type: 'paragraph', content: children };
}

const doc: DocNode = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
    paragraphWith([{ type: 'text', text: 'Antes da primeira figura.' }]),
    figure('fig-arquitetura'),
    math('E = mc^2', 'eq-energia'),
    math('x + y', null),
    figure('fig-resultados'),
    table('tab-dados'),
    paragraphWith([
      { type: 'crossRef', attrs: { target: 'fig-resultados' } },
      { type: 'text', text: ' e ' },
      { type: 'crossRef', attrs: { target: 'eq-energia' } },
      { type: 'text', text: ' e ' },
      { type: 'crossRef', attrs: { target: 'tab-dados' } },
    ]),
  ],
};

describe('numeração de figuras, tabelas e equações', () => {
  it('percorre o JSON em ordem de documento', () => {
    const entries = walkDoc(doc);
    const figures = entries.filter((entry) => entry.type === 'figure');
    expect(figures).toHaveLength(2);
  });

  it('numera figuras e tabelas pela ordem e equações apenas quando têm rótulo', () => {
    const numbering = computeNumberingFromDoc(doc);
    expect(numbering.figures.map((item) => item.number)).toEqual([1, 2]);
    expect(numbering.tables.map((item) => item.number)).toEqual([1]);
    expect(numbering.equations).toHaveLength(1);
    expect(numbering.equations[0]?.number).toBe(1);
    expect(referenceText(numbering.figures[1]!)).toBe('Figura 2');
    expect(referenceText(numbering.equations[0]!)).toBe('Equação (1)');
    expect(referenceText(numbering.tables[0]!)).toBe('Tabela 1');
  });

  it('resolve referências cruzadas e marca alvos inexistentes', () => {
    const numbering = computeNumberingFromDoc(doc);
    const found = findReference(numbering, 'fig-resultados');
    expect(found?.kind).toBe('figure');
    expect(found ? referenceText(found) : null).toBe('Figura 2');
    expect(findReference(numbering, 'fig-inexistente')).toBeNull();
    expect(findReference(numbering, 'EQ-ENERGIA')?.number).toBe(1);
  });

  it('lista todos os alvos na ordem figuras, tabelas e equações', () => {
    const numbering = computeNumberingFromDoc(doc);
    expect(referenceTargets(numbering).map((item) => item.label)).toEqual([
      'fig-arquitetura',
      'fig-resultados',
      'tab-dados',
      'eq-energia',
    ]);
  });

  it('numera também as equações sem rótulo (ABNT); só as rotuladas são citáveis', () => {
    const numbering = computeNumberingFromDoc({
      type: 'doc',
      content: [math('a', null), math('b', null), math('c', 'eq-c')],
    });
    expect(numbering.equations).toEqual([
      { kind: 'equation', label: 'eq-c', number: 3, latex: 'c' },
    ]);
  });

  it('nodeNumberAtPosition conta equações sem rótulo', () => {
    const schema = getSchema(createEditorExtensions());
    const pmDoc = schema.nodeFromJSON({
      type: 'doc',
      content: [math('a', null), math('b', 'eq-b')],
    });
    const positions: number[] = [];
    pmDoc.descendants((node, position) => {
      if (node.type.name === 'mathBlock') positions.push(position);
      return true;
    });
    expect(positions.map((position) => nodeNumberAtPosition(pmDoc, position, 'mathBlock'))).toEqual([1, 2]);
  });

  it('usa o schema real das extensões do editor', () => {
    const schema = getSchema(createEditorExtensions());
    const pmDoc = schema.nodeFromJSON(doc);
    const numbering = computeNumberingFromEditorDoc(pmDoc);
    expect(numbering.figures.map((item) => item.label)).toEqual([
      'fig-arquitetura',
      'fig-resultados',
    ]);
    expect(numbering.equations.map((item) => item.label)).toEqual(['eq-energia']);
    expect(numbering.tables.map((item) => item.label)).toEqual(['tab-dados']);

    const positions: number[] = [];
    pmDoc.descendants((node, position) => {
      if (node.type.name === 'figure') positions.push(position);
      return true;
    });
    expect(positions).toHaveLength(2);
    expect(nodeNumberAtPosition(pmDoc, positions[1]!, 'figure')).toBe(2);
    expect(nodeNumberAtPosition(pmDoc, positions[0]!, 'figure')).toBe(1);
  });
});

describe('rótulos e citações', () => {
  it('normaliza rótulos com prefixo do tipo', () => {
    expect(slugLabel('fig', 'Arquitetura geral (2024)')).toBe('fig-arquitetura-geral-2024');
    expect(ensureLabelPrefix('Arquitetura Geral', 'fig')).toBe('fig-arquitetura-geral');
    expect(ensureLabelPrefix('fig-Arquitetura', 'fig')).toBe('fig-arquitetura');
    expect(ensureLabelPrefix('tab-resultados', 'eq')).toBe('eq-tab-resultados');
    expect(isValidLabel('eq-energia-1')).toBe(true);
    expect(isValidLabel('Figura 1')).toBe(false);
    expect(labelKind('tab-dados')).toBe('table');
    expect(labelFromFilename('Arquitetura Geral.PNG')).toBe('fig-arquitetura-geral');
  });

  it('monta o rótulo curto da referência', () => {
    const entry = {
      id: '1',
      projectId: 'p',
      attachment: null,
      key: 'vaswani2017',
      type: 'article' as const,
      fields: { author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki', year: '2017' },
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    expect(citationLabel(entry)).toBe('Vaswani et al. (2017)');
    expect(
      citationDisplay(['vaswani2017'], [entry], 'parenthetical', 'p. 10').text,
    ).toBe('(Vaswani; Shazeer; Parmar, 2017, p. 10)');
    expect(
      citationDisplay(['vaswani2017'], [entry], 'parenthetical', 'p. 10', 'apa').text,
    ).toBe('(Vaswani et al., 2017, p. 10)');
    expect(citationDisplay(['desconhecida'], [entry], 'narrative', null)).toMatchObject({
      text: 'desconhecida',
      missingKeys: ['desconhecida'],
    });
    expect(
      citationLabel({
        ...entry,
        fields: { author: 'Silva, João and Souza, Maria', year: '2024' },
      }),
    ).toBe('Silva e Souza (2024)');
  });
});
