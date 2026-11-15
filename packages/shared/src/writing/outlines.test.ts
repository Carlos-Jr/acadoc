import { describe, expect, it } from 'vitest';
import type { DocNode } from '../types.js';
import {
  chapterOutline,
  chapterOutlineSpec,
  normalizeChapterTitle,
  recognizeChapterTitle,
} from './outlines.js';

function nodes(kind: string, content: DocNode[]): DocNode[] {
  return content.filter((node) => node.type === kind);
}

function headingTitles(content: DocNode[], level: number): string[] {
  return nodes('heading', content)
    .filter((node) => node.attrs?.level === level)
    .map((node) => node.content?.map((child) => child.text ?? '').join('') ?? '');
}

function hintTexts(content: DocNode[]): string[] {
  return nodes('hint', content).map((node) => String(node.attrs?.text ?? ''));
}

describe('normalizeChapterTitle', () => {
  it('remove acentos, numeração e pontuação', () => {
    expect(normalizeChapterTitle('2. Revisão da Literatura')).toBe('2 revisao da literatura');
    expect(normalizeChapterTitle('Capítulo 3 – Metodologia')).toBe('capitulo 3 metodologia');
  });
});

describe('recognizeChapterTitle', () => {
  it('reconhece títulos em português com variações', () => {
    expect(recognizeChapterTitle('Introdução')).toBe('introduction');
    expect(recognizeChapterTitle('1. INTRODUÇÃO')).toBe('introduction');
    expect(recognizeChapterTitle('Fundamentação teórica')).toBe('review');
    expect(recognizeChapterTitle('Revisão da literatura')).toBe('review');
    expect(recognizeChapterTitle('Metodologia')).toBe('method');
    expect(recognizeChapterTitle('Resultados e discussão')).toBe('results');
    expect(recognizeChapterTitle('Resultados')).toBe('results');
    expect(recognizeChapterTitle('Discussão')).toBe('discussion');
    expect(recognizeChapterTitle('Conclusão')).toBe('conclusion');
  });

  it('reconhece títulos em inglês', () => {
    expect(recognizeChapterTitle('Introduction')).toBe('introduction');
    expect(recognizeChapterTitle('Literature Review')).toBe('review');
    expect(recognizeChapterTitle('Related Work')).toBe('review');
    expect(recognizeChapterTitle('Methodology')).toBe('method');
    expect(recognizeChapterTitle('Method')).toBe('method');
    expect(recognizeChapterTitle('Results and Discussion')).toBe('results');
    expect(recognizeChapterTitle('Results')).toBe('results');
    expect(recognizeChapterTitle('Discussion')).toBe('discussion');
    expect(recognizeChapterTitle('Conclusion')).toBe('conclusion');
  });

  it('devolve null para títulos desconhecidos ou vazios', () => {
    expect(recognizeChapterTitle('Apêndice A')).toBeNull();
    expect(recognizeChapterTitle('   ')).toBeNull();
  });
});

describe('chapterOutline', () => {
  it('cria título, seções e dicas para a introdução da dissertação', () => {
    const content = chapterOutline('dissertacao', 'Introdução');
    const items = content.content ?? [];

    expect(items[0]?.type).toBe('heading');
    expect(items[0]?.attrs?.level).toBe(1);
    expect(items[0]?.content?.[0]?.text).toBe('Introdução');

    expect(headingTitles(items, 2)).toEqual([
      'Contextualização',
      'Problema de pesquisa',
      'Objetivos',
      'Justificativa',
      'Organização do trabalho',
    ]);

    const hints = hintTexts(items);
    expect(hints.length).toBeGreaterThanOrEqual(6);
    for (const hint of hints) {
      expect(hint.trim().length).toBeGreaterThan(10);
    }
    expect(hints.join(' ')).toContain('objetivo geral');
  });

  it('intercala cada seção com dica e parágrafo de escrita', () => {
    const items = chapterOutline('dissertacao', 'Metodologia').content ?? [];
    const firstSection = items.findIndex(
      (node) => node.type === 'heading' && node.attrs?.level === 2,
    );
    expect(items[firstSection]?.type).toBe('heading');
    expect(items[firstSection + 1]?.type).toBe('hint');
    expect(items[firstSection + 2]?.type).toBe('paragraph');
  });

  it('deixa um único parágrafo vazio por seção, logo depois da dica', () => {
    const items = chapterOutline('dissertacao', 'Introdução').content ?? [];
    const sections = items.filter(
      (node) => node.type === 'heading' && node.attrs?.level === 2,
    ).length;
    const emptyParagraphs = items.filter(
      (node) => node.type === 'paragraph' && (node.content ?? []).length === 0,
    );
    expect(emptyParagraphs).toHaveLength(sections);
    expect(items[items.length - 1]?.type).toBe('paragraph');
    expect(items[items.length - 2]?.type).toBe('hint');
  });

  it('usa seções enxutas no artigo', () => {
    const article = chapterOutline('artigo', 'Introdução').content ?? [];
    const dissertation = chapterOutline('dissertacao', 'Introdução').content ?? [];
    expect(headingTitles(article, 2).length).toBeLessThan(
      headingTitles(dissertation, 2).length,
    );
    expect(headingTitles(article, 2)).toContain('Contextualização e problema');
  });

  it('reaproveita a estrutura da dissertação em TCC e tese', () => {
    const tcc = chapterOutline('tcc', 'Metodologia');
    const tese = chapterOutline('tese', 'Metodologia');
    expect(tcc).toEqual(chapterOutline('dissertacao', 'Metodologia'));
    expect(tese).toEqual(chapterOutline('dissertacao', 'Metodologia'));
  });

  it('cobre revisão, resultados e conclusão', () => {
    expect(headingTitles(chapterOutline('tese', 'Revisão da literatura').content ?? [], 2)).toEqual([
      'Conceitos fundamentais',
      'Trabalhos relacionados',
      'Síntese e lacunas',
    ]);
    expect(headingTitles(chapterOutline('dissertacao', 'Resultados e discussão').content ?? [], 2)).toEqual([
      'Apresentação dos resultados',
      'Discussão',
      'Limitações',
    ]);
    expect(headingTitles(chapterOutline('dissertacao', 'Conclusão').content ?? [], 2)).toEqual([
      'Retomada dos objetivos',
      'Contribuições',
      'Trabalhos futuros',
    ]);
  });

  it('devolve apenas título e parágrafo para títulos desconhecidos', () => {
    const content = chapterOutline('dissertacao', 'Apêndice A');
    const items = content.content ?? [];
    expect(items).toHaveLength(2);
    expect(items[0]?.type).toBe('heading');
    expect(items[1]?.type).toBe('paragraph');
    expect(hintTexts(items)).toHaveLength(0);
  });

  it('mantém o título informado mesmo com numeração', () => {
    const content = chapterOutline('dissertacao', '3. Metodologia');
    expect(content.content?.[0]?.content?.[0]?.text).toBe('3. Metodologia');
    expect(headingTitles(content.content ?? [], 2)).toContain('Caracterização da pesquisa');
  });

  it('produz dicas em inglês quando o documento é em inglês', () => {
    const spec = chapterOutlineSpec('dissertacao', 'Introduction', 'en');
    expect(spec?.sections.map((section) => section.title)).toContain('Research problem');
    expect(spec?.hint.toLowerCase()).toContain('introduction');

    const content = chapterOutline('dissertacao', 'Methodology', 'en');
    const hints = hintTexts(content.content ?? []);
    expect(hints.join(' ')).toContain('reproduce the study');
    expect(headingTitles(content.content ?? [], 2)).toContain('Instruments and data');
  });

  it('usa a versão enxuta em inglês para artigos', () => {
    const spec = chapterOutlineSpec('artigo', 'Related Work', 'en');
    expect(spec?.sections.map((section) => section.title)).toEqual([
      'Related work',
      'Synthesis and gaps',
    ]);
  });

  it('devolve null na especificação de título desconhecido', () => {
    expect(chapterOutlineSpec('dissertacao', 'Prefácio')).toBeNull();
  });
});
