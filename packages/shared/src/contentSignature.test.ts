import { describe, expect, it } from 'vitest';
import { contentHash } from './contentSignature.js';

describe('hash do conteúdo (controle de conflito)', () => {
  const table = (attrs: Record<string, unknown>) => ({
    type: 'doc',
    content: [{ type: 'table', attrs, content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'paragraph' }] }] }] }],
  });

  it('ignora atributos com valor padrão (o editor acrescenta variant: "table")', () => {
    expect(contentHash(table({ caption: 'X', label: 'tab-x' }) as never)).toBe(
      contentHash(table({ caption: 'X', label: 'tab-x', variant: 'table', source: '' }) as never),
    );
  });

  it('muda quando a tabela vira quadro ou o texto muda', () => {
    const base = contentHash(table({ caption: 'X', label: 'tab-x' }) as never);
    expect(contentHash(table({ caption: 'X', label: 'tab-x', variant: 'chart' }) as never)).not.toBe(base);
    expect(contentHash(table({ caption: 'Y', label: 'tab-x' }) as never)).not.toBe(base);
  });
});
