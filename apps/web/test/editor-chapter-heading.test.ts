import { describe, expect, it } from 'vitest';
import type { ChapterContent, DocNode } from '@editmytex/shared';
import { chapterOutline } from '@editmytex/shared';
import { ensureChapterHeading, extractChapterTitle } from '../src/editor/insert';

function heading(level: number, text?: string): DocNode {
  return {
    type: 'heading',
    attrs: { level },
    ...(text ? { content: [{ type: 'text', text }] } : {}),
  };
}

function paragraph(text?: string): DocNode {
  return { type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) };
}

function doc(...nodes: DocNode[]): ChapterContent {
  return { type: 'doc', content: nodes };
}

function headings(content: ChapterContent, level: number): DocNode[] {
  return (content.content ?? []).filter(
    (node) => node.type === 'heading' && node.attrs?.level === level,
  );
}

describe('ensureChapterHeading', () => {
  it('não mexe em um capítulo que já começa com o título', () => {
    const content = chapterOutline('artigo', 'Introdução');
    const result = ensureChapterHeading(content, 'Introdução');
    expect(result.changed).toBe(false);
    expect(result.content).toBe(content);
  });

  it('cria o título quando o conteúdo não tem nenhum', () => {
    const content = doc(paragraph('Texto'));
    const result = ensureChapterHeading(content, 'Metodologia');
    expect(result.changed).toBe(true);
    expect(headings(result.content, 1).map((node) => node.content?.[0]?.text)).toEqual([
      'Metodologia',
    ]);
    expect(result.content.content?.[1]?.type).toBe('paragraph');
  });

  it('sobe o título existente em vez de criar um título repetido', () => {
    // Estado que a falha E9 deixava salvo: um parágrafo vazio no topo.
    const content = doc(paragraph(), heading(1, 'Introdução'), paragraph('Texto'));
    const result = ensureChapterHeading(content, 'Introdução');
    expect(result.changed).toBe(true);
    const nodes = result.content.content ?? [];
    expect(nodes[0]?.type).toBe('heading');
    expect(nodes[0]?.attrs?.level).toBe(1);
    expect(nodes.map((node) => node.type)).toEqual(['heading', 'paragraph', 'paragraph']);
    expect(headings(result.content, 1)).toHaveLength(1);
    expect(extractChapterTitle(result.content)).toBe('Introdução');
  });
});
