import { describe, expect, it } from 'vitest';
import type { BibEntryInput } from '../api.js';
import { citationLabel, formatCitation } from './format.js';

function entry(key: string, fields: Record<string, string>): BibEntryInput {
  return { key, type: 'article', fields };
}

const vaswani = entry('vaswani2017', {
  author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
  year: '2017',
});

const silva = entry('silva2024', { author: 'Silva, João', year: '2024' });

const silvaSouza = entry('silva2024', {
  author: 'Silva, João and Souza, Maria',
  year: '2024',
});

const quatroAutores = entry('silva2020', {
  author: 'Silva, Ana and Souza, Bruno and Lima, Carla and Rocha, Diego',
  year: '2020',
});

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

describe('formatCitation — ABNT', () => {
  it('lista até três autores separados por ponto e vírgula na parentética', () => {
    expect(formatCitation([vaswani], { mode: 'parenthetical', style: 'abnt' })).toBe(
      '(Vaswani; Shazeer; Parmar, 2017)',
    );
  });

  it('usa et al. a partir de quatro autores', () => {
    expect(formatCitation([quatroAutores], { mode: 'parenthetical', style: 'abnt' })).toBe(
      '(Silva et al., 2020)',
    );
  });

  it('usa ponto e vírgula entre dois autores na parentética', () => {
    expect(formatCitation([silvaSouza], { mode: 'parenthetical', style: 'abnt' })).toBe(
      '(Silva; Souza, 2024)',
    );
  });

  it('usa vírgulas e "e" antes do último autor na narrativa', () => {
    expect(formatCitation([vaswani], { mode: 'narrative', style: 'abnt' })).toBe(
      'Vaswani, Shazeer e Parmar (2017)',
    );
    expect(formatCitation([silvaSouza], { mode: 'narrative', style: 'abnt' })).toBe(
      'Silva e Souza (2024)',
    );
    expect(formatCitation([silva], { mode: 'narrative', style: 'abnt' })).toBe('Silva (2024)');
  });

  it('separa múltiplas obras por ponto e vírgula', () => {
    expect(
      formatCitation([silva, quatroAutores], { mode: 'parenthetical', style: 'abnt' }),
    ).toBe('(Silva, 2024; Silva et al., 2020)');
  });

  it('acrescenta a localização ao final', () => {
    expect(
      formatCitation([silva], { mode: 'parenthetical', style: 'abnt', locator: 'p. 10' }),
    ).toBe('(Silva, 2024, p. 10)');
    expect(
      formatCitation([silva], { mode: 'narrative', style: 'abnt', locator: 'p. 10' }),
    ).toBe('Silva (2024, p. 10)');
  });

  it('trata nomes institucionais como nome literal', () => {
    const organization = entry('ibm2022', {
      author: '{Organização Mundial da Saúde}',
      year: '2022',
    });
    expect(formatCitation([organization], { mode: 'parenthetical', style: 'abnt' })).toBe(
      '(Organização Mundial da Saúde, 2022)',
    );
  });
});

describe('formatCitation — APA', () => {
  it('usa et al. a partir de três autores', () => {
    expect(formatCitation([vaswani], { mode: 'parenthetical', style: 'apa' })).toBe(
      '(Vaswani et al., 2017)',
    );
    expect(formatCitation([vaswani], { mode: 'narrative', style: 'apa' })).toBe(
      'Vaswani et al. (2017)',
    );
  });

  it('usa "&" na parentética e "e" na narrativa com dois autores', () => {
    expect(formatCitation([silvaSouza], { mode: 'parenthetical', style: 'apa' })).toBe(
      '(Silva & Souza, 2024)',
    );
    expect(formatCitation([silvaSouza], { mode: 'narrative', style: 'apa' })).toBe(
      'Silva e Souza (2024)',
    );
  });

  it('usa o sobrenome quando há um único autor', () => {
    expect(formatCitation([silva], { mode: 'parenthetical', style: 'apa' })).toBe(
      '(Silva, 2024)',
    );
  });
});

describe('formatCitation — IEEE', () => {
  const numbers = new Map([
    ['silva2024', 1],
    ['vaswani2017', 2],
  ]);

  it('usa o número da primeira citação no documento', () => {
    expect(
      formatCitation([silva], { mode: 'parenthetical', style: 'ieee', numbers }),
    ).toBe('[1]');
    expect(
      formatCitation([vaswani], { mode: 'parenthetical', style: 'ieee', numbers }),
    ).toBe('[2]');
  });

  it('lista múltiplas obras entre colchetes separados por vírgula', () => {
    expect(
      formatCitation([silva, vaswani], { mode: 'parenthetical', style: 'ieee', numbers }),
    ).toBe('[1], [2]');
  });

  it('acrescenta a localização dentro do último colchete', () => {
    expect(
      formatCitation([silva], {
        mode: 'parenthetical',
        style: 'ieee',
        numbers,
        locator: 'p. 10',
      }),
    ).toBe('[1, p. 10]');
  });

  it('numera pela posição na lista quando não há mapa', () => {
    expect(
      formatCitation([vaswani, silva], { mode: 'parenthetical', style: 'ieee' }),
    ).toBe('[1], [2]');
  });
});

