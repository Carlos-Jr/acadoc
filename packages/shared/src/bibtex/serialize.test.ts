import { describe, expect, it } from 'vitest';
import type { BibEntryInput } from '../api.js';
import { parseBibtex } from './parse.js';
import { toBibtex } from './serialize.js';

describe('toBibtex', () => {
  it('serializa entradas com ordem estável de campos', () => {
    const entries: BibEntryInput[] = [
      {
        key: 'silva2024',
        type: 'article',
        fields: {
          year: '2024',
          title: 'Um título',
          author: 'Silva, João',
          journal: 'Revista Acadêmica',
        },
      },
    ];

    expect(toBibtex(entries)).toBe(
      '@article{silva2024,\n' +
        '  author = {Silva, João},\n' +
        '  title = {Um título},\n' +
        '  journal = {Revista Acadêmica},\n' +
        '  year = {2024}\n' +
        '}\n',
    );
  });

  it('separa múltiplas entradas com uma linha em branco', () => {
    const entries: BibEntryInput[] = [
      { key: 'a', type: 'misc', fields: { title: 'A' } },
      { key: 'b', type: 'book', fields: { title: 'B' } },
    ];

    const output = toBibtex(entries);
    expect(output).toContain('@misc{a,\n  title = {A}\n}');
    expect(output).toContain('@book{b,\n  title = {B}\n}');
    expect(output).toContain('}\n\n@book');
  });

  it('mantém chaves balanceadas e escapa chaves soltas', () => {
    const entries: BibEntryInput[] = [
      { key: 'a', type: 'misc', fields: { note: 'Use {DNA} aqui' } },
      { key: 'b', type: 'misc', fields: { note: 'Abre { sem fechar' } },
    ];

    const output = toBibtex(entries);
    expect(output).toContain('note = {Use {DNA} aqui}');
    expect(output).toContain('note = {Abre \\{ sem fechar}');
  });

  it('faz ida e volta com o leitor', () => {
    const entries: BibEntryInput[] = [
      {
        key: 'vaswani2017',
        type: 'article',
        fields: {
          author: 'Vaswani, Ashish and Shazeer, Noam',
          title: 'Attention is all you need',
          year: '2017',
          journal: 'NeurIPS',
        },
      },
    ];

    const parsed = parseBibtex(toBibtex(entries));
    expect(parsed.errors).toEqual([]);
    expect(parsed.entries).toEqual(entries);
  });

  it('produz string vazia para lista vazia', () => {
    expect(toBibtex([])).toBe('');
  });
});
