import { describe, expect, it } from 'vitest';
import { citationLabel } from './format.js';

describe('citationLabel', () => {
  it('usa et al. para três ou mais autores', () => {
    const entry = {
      fields: {
        author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
        year: '2017',
      },
    };

    expect(citationLabel(entry, 'narrative')).toBe('Vaswani et al. (2017)');
    expect(citationLabel(entry, 'parenthetical')).toBe('(Vaswani et al., 2017)');
  });

  it('trata o marcador "and others" como et al.', () => {
    const entry = {
      fields: { author: 'Vaswani, Ashish and others', year: '2017' },
    };

    expect(citationLabel(entry, 'narrative')).toBe('Vaswani et al. (2017)');
  });

  it('usa o nome do único autor', () => {
    const entry = { fields: { author: 'Silva, João', year: '2024' } };

    expect(citationLabel(entry, 'narrative')).toBe('Silva (2024)');
    expect(citationLabel(entry, 'parenthetical')).toBe('(Silva, 2024)');
  });

  it('usa "e" entre dois autores', () => {
    const entry = {
      fields: { author: 'Silva, João and Souza, Maria', year: '2024' },
    };

    expect(citationLabel(entry, 'narrative')).toBe('Silva e Souza (2024)');
    expect(citationLabel(entry, 'parenthetical')).toBe('(Silva e Souza, 2024)');
  });

  it('aceita autores no formato "Nome Sobrenome"', () => {
    const entry = { fields: { author: 'João Silva and Maria Souza', year: '2024' } };
    expect(citationLabel(entry, 'narrative')).toBe('Silva e Souza (2024)');
  });

  it('usa editores quando não há autor', () => {
    const entry = { fields: { editor: 'Pereira, Carlos', year: '2020' } };
    expect(citationLabel(entry, 'narrative')).toBe('Pereira (2020)');
  });

  it('usa Anônimo quando não há autor nem editor', () => {
    const entry = { fields: { title: 'Sem autor', year: '2020' } };
    expect(citationLabel(entry, 'parenthetical')).toBe('(Anônimo, 2020)');
  });

  it('usa s.d. quando não há ano', () => {
    const entry = { fields: { author: 'Silva, João' } };
    expect(citationLabel(entry, 'narrative')).toBe('Silva (s.d.)');
  });

  it('extrai o ano de campos date e remove acentos do nome', () => {
    const entry = {
      fields: { author: 'Silva, Jo{\\~a}o', date: '2023-05-10' },
    };

    expect(citationLabel(entry, 'narrative')).toBe('Silva (2023)');
  });

  it('mantém nomes institucionais entre chaves', () => {
    const entry = { fields: { author: '{IBM Research}', year: '2022' } };
    expect(citationLabel(entry, 'narrative')).toBe('IBM Research (2022)');
  });

  it('não separa autores dentro de chaves', () => {
    const entry = {
      fields: {
        author: '{IBM Research and Development} and Silva, João',
        year: '2022',
      },
    };

    expect(citationLabel(entry, 'narrative')).toBe('IBM Research and Development e Silva (2022)');
  });
});
