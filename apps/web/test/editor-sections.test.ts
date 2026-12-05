import { describe, expect, it } from 'vitest';
import type { DocNode } from '@editmytex/shared';
import { getSchema } from '@tiptap/core';
import { DOCUMENT_TERMS } from '@editmytex/shared';
import { createEditorExtensions } from '../src/editor/extensions';
import {
  computeProjectIndex,
  formattedReference,
  referenceText,
  type ProjectChapterPart,
} from '../src/editor/numbering';
import { planHeadingLabels } from '../src/editor/headingLabels';

function heading(level: number, text: string, label?: string): DocNode {
  return {
    type: 'heading',
    attrs: { level, ...(label ? { label } : {}) },
    content: [{ type: 'text', text }],
  };
}

function doc(...nodes: DocNode[]): DocNode {
  return { type: 'doc', content: nodes };
}

function chapter(
  chapterId: string,
  title: string,
  content: DocNode,
  options: { included?: boolean; kind?: ProjectChapterPart['kind'] } = {},
): ProjectChapterPart {
  return {
    chapterId,
    chapterTitle: title,
    content,
    included: options.included ?? true,
    kind: options.kind ?? 'chapter',
  };
}

const introducao = chapter(
  'cap-1',
  'Introdução',
  doc(
    heading(1, 'Introdução', 'sec-introducao'),
    heading(2, 'Contexto', 'sec-contexto'),
    heading(3, 'Motivação', 'sec-motivacao'),
  ),
);

const excluido = chapter('cap-2', 'Excluído', doc(heading(1, 'Excluído', 'sec-excluido')), {
  included: false,
});

const metodologia = chapter(
  'cap-3',
  'Metodologia',
  doc(heading(1, 'Metodologia', 'sec-metodologia'), heading(2, 'Dados', 'sec-dados')),
);

const apendiceA = chapter(
  'cap-4',
  'Questionário',
  doc(heading(1, 'Questionário', 'sec-questionario')),
  { kind: 'appendix' },
);

const apendiceB = chapter(
  'cap-5',
  'Roteiro',
  doc(heading(1, 'Roteiro', 'sec-roteiro')),
  { kind: 'appendix' },
);

const anexoA = chapter('cap-6', 'Norma', doc(heading(1, 'Norma', 'sec-norma')), {
  kind: 'annex',
});

describe('numeração de seções', () => {
  it('numera capítulos e subseções na ordem de leitura', () => {
    const { numbering } = computeProjectIndex([introducao, excluido, metodologia]);
    const byLabel = (label: string) =>
      numbering.sections.find((section) => section.label === label);

    expect(byLabel('sec-introducao')?.numberText).toBe('1');
    expect(byLabel('sec-contexto')?.numberText).toBe('1.1');
    expect(byLabel('sec-motivacao')?.numberText).toBe('1.1.1');
    expect(byLabel('sec-metodologia')?.numberText).toBe('2');
    expect(byLabel('sec-dados')?.numberText).toBe('2.1');
    expect(referenceText(byLabel('sec-dados')!, DOCUMENT_TERMS['pt-BR'])).toBe('Seção 2.1');
  });

  it('numera apêndices e anexos em ordem própria', () => {
    const { numbering } = computeProjectIndex([
      metodologia,
      apendiceA,
      apendiceB,
      anexoA,
    ]);
    const byLabel = (label: string) =>
      numbering.sections.find((section) => section.label === label);

    expect(byLabel('sec-questionario')).toMatchObject({
      kind: 'appendix',
      numberText: 'A',
    });
    expect(byLabel('sec-roteiro')).toMatchObject({ kind: 'appendix', numberText: 'B' });
    expect(byLabel('sec-norma')).toMatchObject({ kind: 'annex', numberText: 'A' });
    expect(referenceText(byLabel('sec-questionario')!, DOCUMENT_TERMS['pt-BR'])).toBe(
      'Apêndice A',
    );
    expect(
      referenceText(byLabel('sec-norma')!, DOCUMENT_TERMS['en']),
    ).toBe('Annex A');
  });

  it('renumera ao reordenar os capítulos', () => {
    const { numbering } = computeProjectIndex([metodologia, introducao]);
    const byLabel = (label: string) =>
      numbering.sections.find((section) => section.label === label);

    expect(byLabel('sec-metodologia')?.numberText).toBe('1');
    expect(byLabel('sec-dados')?.numberText).toBe('1.1');
    expect(byLabel('sec-introducao')?.numberText).toBe('2');
    expect(byLabel('sec-contexto')?.numberText).toBe('2.1');
  });

  it('não numera capítulos excluídos do PDF', () => {
    const { numbering } = computeProjectIndex([excluido, metodologia]);
    const secao = numbering.sections.find((section) => section.label === 'sec-metodologia');
    expect(secao?.numberText).toBe('1');
    expect(numbering.byLabel.has('sec-excluido')).toBe(false);
  });

  it('mantém o rótulo ao renomear e mostra o título atual', () => {
    const renomeado = chapter(
      'cap-1',
      'Introdução geral',
      doc(
        heading(1, 'Introdução geral', 'sec-introducao'),
        heading(2, 'Contexto', 'sec-contexto'),
      ),
    );

    const { numbering } = computeProjectIndex([renomeado]);
    const secao = numbering.sections.find((section) => section.label === 'sec-introducao');
    expect(secao?.title).toBe('Introdução geral');
    expect(secao?.numberText).toBe('1');
    expect(
      formattedReference(secao!, 'number-title', DOCUMENT_TERMS['pt-BR']),
    ).toBe('Seção 1 – Introdução geral');
    expect(
      formattedReference(secao!, 'number', DOCUMENT_TERMS['pt-BR']),
    ).toBe('Seção 1');
  });

  it('usa o idioma do projeto no rótulo das seções', () => {
    const { numbering } = computeProjectIndex([introducao]);
    const secao = numbering.sections.find((section) => section.label === 'sec-contexto');
    expect(formattedReference(secao!, 'number', DOCUMENT_TERMS['en'])).toBe('Section 1.1');
  });
});

describe('rótulos estáveis de seção', () => {
  const schema = getSchema(createEditorExtensions());

  it('gera rótulos únicos com sufixo -2, -3…', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        heading(1, 'Resultados'),
        heading(2, 'Resultados'),
        heading(2, 'Resultados'),
      ],
    });

    const changes = planHeadingLabels(doc, new Set());
    expect(changes.map((change) => change.label)).toEqual([
      'sec-resultados',
      'sec-resultados-2',
      'sec-resultados-3',
    ]);
  });

  it('considera os rótulos já usados no projeto', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [heading(2, 'Resultados')],
    });

    const changes = planHeadingLabels(doc, new Set(['sec-resultados', 'sec-resultados-2']));
    expect(changes.map((change) => change.label)).toEqual(['sec-resultados-3']);
  });

  it('não troca o rótulo de um título já rotulado (renomear mantém a referência)', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [heading(2, 'Resultados revisados', 'sec-resultados')],
    });

    expect(planHeadingLabels(doc, new Set())).toHaveLength(0);
  });
});
