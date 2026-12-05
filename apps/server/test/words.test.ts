import { describe, expect, it } from 'vitest';
import type { DocNode } from '@editmytex/shared';

import { countDocumentWords, countTextWords, remapImageIds } from '../src/utils/words.js';

describe('contagem de palavras', () => {
  it('conta sequências separadas por espaço', () => {
    expect(countTextWords('')).toBe(0);
    expect(countTextWords('   ')).toBe(0);
    expect(countTextWords('uma duas   três')).toBe(3);
  });

  it('não separa palavras divididas por marcas de formatação', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'extraordi' },
            { type: 'text', text: 'nário', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' e mais' },
          ],
        },
      ],
    };
    expect(countDocumentWords(doc)).toBe(3);
  });

  it('ignora nós hint e conta o texto de tabelas', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        { type: 'hint', attrs: { text: 'dica com muitas palavras que não contam' } },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] },
                { type: 'tableCell', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] },
              ],
            },
          ],
        },
      ],
    };
    expect(countDocumentWords(doc)).toBe(2);
  });

  it('remapeia os imageId das figuras aninhadas', () => {
    const doc: DocNode = {
      type: 'doc',
      content: [
        {
          type: 'figure',
          attrs: { imageId: 'antiga', caption: 'Figura' },
        },
        {
          type: 'blockquote',
          content: [{ type: 'figure', attrs: { imageId: 'antiga', caption: 'Outra' } }],
        },
        { type: 'figure', attrs: { imageId: 'mantida', caption: 'Terceira' } },
      ],
    };

    const remapped = remapImageIds(doc, new Map([['antiga', 'nova']]));
    expect(remapped.content?.[0]?.attrs?.imageId).toBe('nova');
    expect(remapped.content?.[1]?.content?.[0]?.attrs?.imageId).toBe('nova');
    expect(remapped.content?.[2]?.attrs?.imageId).toBe('mantida');
    // O documento original não é alterado.
    expect(doc.content?.[0]?.attrs?.imageId).toBe('antiga');
  });
});
