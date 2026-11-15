import { describe, expect, it } from 'vitest';
import type { BibEntry, BibEntryType } from '@acadoc/shared';
import { bibToCslJson, type CslItem } from '../src/compiler/bibliography.js';

function entry(key: string, type: BibEntryType, fields: Record<string, string>): BibEntry {
  return {
    id: `bib-${key}`,
    projectId: 'proj-1',
    attachment: null,
    key,
    type,
    fields,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

function convert(...entries: BibEntry[]): CslItem[] {
  return JSON.parse(bibToCslJson(entries, 'abnt')) as CslItem[];
}

describe('bibToCslJson', () => {
  it('mapeia cada tipo da biblioteca para o tipo CSL correspondente', () => {
    const types: Array<[BibEntryType, string]> = [
      ['article', 'article-journal'],
      ['book', 'book'],
      ['inbook', 'chapter'],
      ['incollection', 'chapter'],
      ['inproceedings', 'paper-conference'],
      ['mastersthesis', 'thesis'],
      ['phdthesis', 'thesis'],
      ['techreport', 'report'],
      ['online', 'webpage'],
      ['misc', 'document'],
      ['unpublished', 'manuscript'],
    ];

    const items = convert(
      ...types.map(([type], index) => entry(`k${index}`, type, { title: 'Título', year: '2020' })),
    );

    expect(items.map((item) => item.type)).toEqual(types.map(([, cslType]) => cslType));
  });

  it('converte autores, páginas, volume e data', () => {
    const [item] = convert(
      entry('artigo', 'article', {
        author: 'Silva, Ana and Souza, Bruno',
        title: 'Um artigo',
        journal: 'Revista Brasileira',
        year: '2020',
        volume: '10',
        number: '2',
        pages: '1--10',
      }),
    );

    expect(item?.author).toEqual([
      { family: 'Silva', given: 'Ana' },
      { family: 'Souza', given: 'Bruno' },
    ]);
    expect(item?.['container-title']).toBe('Revista Brasileira');
    expect(item?.volume).toBe('10');
    expect(item?.issue).toBe('2');
    expect(item?.page).toBe('1-10');
    expect(item?.issued).toEqual({ 'date-parts': [[2020]] });
  });

  it('usa o booktitle dos anais como evento no estilo ABNT', () => {
    const [item] = JSON.parse(
      bibToCslJson([
        entry('congresso', 'inproceedings', {
          author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
          title: 'Attention is all you need',
          booktitle: 'Advances in Neural Information Processing Systems',
          year: '2017',
        }),
      ], 'abnt'),
    ) as CslItem[];

    expect(item?.type).toBe('paper-conference');
    expect(item?.event).toBe('Advances in Neural Information Processing Systems');
    expect(item?.['container-title']).toBe('Advances in Neural Information Processing Systems');
  });

  it('mantém o booktitle como container-title nos estilos APA e IEEE', () => {
    for (const style of ['apa', 'ieee'] as const) {
      const [item] = JSON.parse(
        bibToCslJson([
          entry('congresso', 'inproceedings', {
            title: 'Attention is all you need',
            booktitle: 'Advances in Neural Information Processing Systems',
            year: '2017',
          }),
        ], style),
      ) as CslItem[];

      expect(item?.['container-title']).toBe('Advances in Neural Information Processing Systems');
      expect(item?.event).toBeUndefined();
    }
  });

  it('não inventa gênero para teses sem o campo type', () => {
    const [item] = convert(
      entry('mestrado', 'mastersthesis', {
        author: 'Alves, Elisa',
        title: 'Dissertação de teste',
        school: 'Universidade Federal',
        address: 'Campinas',
        year: '2016',
      }),
    );

    expect(item?.genre).toBeUndefined();
    expect(item?.publisher).toBe('Universidade Federal');
    expect(item?.['publisher-place']).toBe('Campinas');
  });

  it('converte a data de acesso de páginas da web', () => {
    const [item] = convert(
      entry('pagina', 'online', {
        author: 'Prado, Hugo',
        title: 'Página de teste',
        url: 'https://exemplo.com/pagina',
        urldate: '2024-01-10',
        year: '2020',
      }),
    );

    expect(item?.URL).toBe('https://exemplo.com/pagina');
    expect(item?.accessed).toEqual({ 'date-parts': [[2024, 1, 10]] });
    expect(item?.issued).toEqual({ 'date-parts': [[2020]] });
  });
});
