import { describe, expect, it } from 'vitest';
import type { DocNode } from '@editmytex/shared';
import {
  computeTextStats,
  countWords,
  readingMinutes,
  wordGoalProgress,
} from '../src/editor/stats';

const doc: DocNode = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1, label: 'sec-introducao' },
      content: [{ type: 'text', text: 'Introdução' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Olá mundo.' },
        { type: 'citation', attrs: { keys: ['silva2024'], mode: 'parenthetical' } },
        { type: 'acronym', attrs: { key: 'LLM' } },
      ],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Segundo parágrafo.' },
        { type: 'footnote', attrs: { text: 'Nota de rodapé' } },
      ],
    },
    {
      type: 'hint',
      attrs: { text: 'Explique aqui o problema de pesquisa com bastante detalhe.' },
    },
  ],
};

describe('contagem de palavras do capítulo', () => {
  it('conta o texto, as notas e as siglas; ignora dicas e citações', () => {
    expect(computeTextStats(doc)).toEqual({
      // Introdução (1) + Olá mundo. (2) + LLM (1) + Segundo parágrafo. (2) + nota (3)
      words: 9,
      characters:
        'Introdução'.length +
        'Olá mundo.'.length +
        'LLM'.length +
        'Segundo parágrafo.'.length +
        'Nota de rodapé'.length,
    });
  });

  it('não conta palavras de dicas ou de citações isoladas', () => {
    expect(
      countWords({
        type: 'doc',
        content: [
          { type: 'hint', attrs: { text: 'uma dica bem longa com muitas palavras' } },
          { type: 'paragraph', content: [{ type: 'text', text: 'uma palavra' }] },
        ],
      }),
    ).toBe(2);
  });

  it('trata pontuação e espaços repetidos', () => {
    expect(countWords({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '  —  ...  ' }] }] })).toBe(0);
    expect(countWords({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a   b\nc' }] }] })).toBe(3);
  });
});

describe('tempo de leitura e meta de palavras', () => {
  it('estima minutos de leitura a 200 palavras por minuto', () => {
    expect(readingMinutes(0)).toBe(0);
    expect(readingMinutes(120)).toBe(1);
    expect(readingMinutes(1000)).toBe(5);
  });

  it('calcula o progresso da meta', () => {
    expect(wordGoalProgress(500, null)).toBeNull();
    expect(wordGoalProgress(500, 0)).toBeNull();
    expect(wordGoalProgress(500, 2000)).toEqual({
      words: 500,
      goal: 2000,
      percent: 25,
      reached: false,
    });
    expect(wordGoalProgress(2500, 2000)?.percent).toBe(100);
    expect(wordGoalProgress(2500, 2000)?.reached).toBe(true);
  });
});
