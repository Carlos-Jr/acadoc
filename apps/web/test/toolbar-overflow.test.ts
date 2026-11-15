import { describe, expect, it } from 'vitest';
import { overflowItems } from '../src/editor/Toolbar';

describe('menu "Mais" da barra de ferramentas', () => {
  it('mantém todos os itens quando há largura de sobra', () => {
    expect([...overflowItems(2000)]).toEqual([]);
  });

  it('deixa a barra enxuta em larguras normais', () => {
    const hidden = overflowItems(1000);
    expect(hidden.has('find')).toBe(true);
    expect(hidden.has('shortcuts')).toBe(true);
    expect(hidden.has('pending')).toBe(true);
    expect(hidden.has('table')).toBe(true);
    expect(hidden.has('link')).toBe(true);
    expect(hidden.has('crossref')).toBe(true);
  });

  it('devolve os itens à barra quando a janela é bem larga', () => {
    expect(overflowItems(1400).size).toBeLessThan(overflowItems(1300).size);
    expect(overflowItems(1800).size).toBe(0);
  });

  it('nunca esconde um item que cabe em uma largura maior', () => {
    const wide = overflowItems(1600);
    const narrow = overflowItems(1000);
    for (const item of wide) {
      expect(narrow.has(item)).toBe(true);
    }
  });
});
