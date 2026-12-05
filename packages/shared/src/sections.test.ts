import { describe, expect, it } from 'vitest';

import { chapterSections, sectionContent } from './sections.js';
import type { ChapterContent, DocNode } from './types.js';

const heading = (level: number, text: string): DocNode => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const paragraph = (text: string): DocNode => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

const DOC: ChapterContent = {
  type: 'doc',
  content: [
    paragraph('Abertura do capítulo.'),
    heading(2, 'Materiais'),
    paragraph('Texto de materiais.'),
    heading(3, 'Membranas'),
    paragraph('Texto das membranas, 1,0 min⁻¹.'),
    heading(3, 'Soluções'),
    paragraph('Texto das soluções.'),
    heading(2, 'Métodos'),
    paragraph('Texto dos métodos.'),
  ],
};

function texts(content: ChapterContent | undefined): string[] {
  return (content?.content ?? []).map((node) =>
    (node.content ?? []).map((child) => child.text ?? '').join(''),
  );
}

describe('seções do capítulo', () => {
  it('lista os títulos com nível e posição', () => {
    expect(chapterSections(DOC)).toEqual([
      { index: 0, level: 2, title: 'Materiais' },
      { index: 1, level: 3, title: 'Membranas' },
      { index: 2, level: 3, title: 'Soluções' },
      { index: 3, level: 2, title: 'Métodos' },
    ]);
    expect(chapterSections(null)).toEqual([]);
  });

  it('a seção inclui as subseções e para no próximo título de mesmo nível', () => {
    expect(texts(sectionContent(DOC, 0, 'Materiais')?.content)).toEqual([
      'Materiais',
      'Texto de materiais.',
      'Membranas',
      'Texto das membranas, 1,0 min⁻¹.',
      'Soluções',
      'Texto das soluções.',
    ]);
  });

  it('a subseção vai só até a próxima subseção', () => {
    expect(texts(sectionContent(DOC, 1, 'Membranas')?.content)).toEqual([
      'Membranas',
      'Texto das membranas, 1,0 min⁻¹.',
    ]);
    expect(texts(sectionContent(DOC, 3)?.content)).toEqual(['Métodos', 'Texto dos métodos.']);
  });

  it('acha a seção pelo título quando a posição mudou, e devolve null se ela sumiu', () => {
    expect(sectionContent(DOC, 0, 'Soluções')?.section).toEqual({ index: 2, level: 3, title: 'Soluções' });
    expect(sectionContent(DOC, 1, 'Seção apagada')).toBeNull();
    expect(sectionContent(DOC, 9)).toBeNull();
  });
});
