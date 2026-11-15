import { describe, expect, it } from 'vitest';
import {
  analyzeParagraphs,
  analyzeStyle,
  countWords,
  findLongSentences,
  findRepeatedWords,
  splitSentences,
  toneOf,
} from './index.js';

function kinds(text: string, language: 'pt-BR' | 'en' = 'pt-BR'): string[] {
  return analyzeStyle(text, language).map((finding) => finding.kind);
}

function slices(text: string, language: 'pt-BR' | 'en' = 'pt-BR'): string[] {
  return analyzeStyle(text, language).map((finding) => text.slice(finding.from, finding.to));
}

describe('splitSentences', () => {
  it('respeita abreviações acadêmicas', () => {
    const text = 'Silva et al. (2024) propuseram o método. Os resultados foram bons.';
    expect(splitSentences(text).map((span) => span.text)).toEqual([
      'Silva et al. (2024) propuseram o método.',
      'Os resultados foram bons.',
    ]);
  });

  it('não quebra em figuras, iniciais e decimais', () => {
    const text = 'A Fig. 3 mostra o fluxo. O valor é 3.14 m. Conforme A. Silva, está correto.';
    expect(splitSentences(text)).toHaveLength(3);
  });

  it('trata quebras de linha como fim de frase', () => {
    expect(splitSentences('Primeira linha\nSegunda linha').map((span) => span.text)).toEqual([
      'Primeira linha',
      'Segunda linha',
    ]);
  });

  it('preserva as posições originais', () => {
    const text = '  Uma frase.  Outra frase.  ';
    const spans = splitSentences(text);
    expect(text.slice(spans[0]!.from, spans[0]!.to)).toBe('Uma frase.');
    expect(text.slice(spans[1]!.from, spans[1]!.to)).toBe('Outra frase.');
  });
});

describe('findLongSentences', () => {
  const words = (count: number) => Array.from({ length: count }, (_, index) => `palavra${index}`).join(' ');

  it('marca frases com mais de 40 palavras', () => {
    const text = `${words(41)}.`;
    const findings = findLongSentences(text);
    expect(findings).toHaveLength(1);
    expect(findings[0]!.kind).toBe('long-sentence');
    expect(findings[0]!.message).toContain('41 palavras');
  });

  it('aceita frases com exatamente 40 palavras', () => {
    expect(findLongSentences(`${words(40)}.`)).toHaveLength(0);
  });

  it('conta palavras com hífen como uma só', () => {
    expect(countWords('state-of-the-art model')).toBe(2);
  });
});

describe('findRepeatedWords', () => {
  it('marca a segunda ocorrência de uma palavra de conteúdo próxima', () => {
    const text = 'Este modelo é um modelo simples.';
    const findings = findRepeatedWords(text, 'pt-BR');
    expect(findings).toHaveLength(1);
    expect(text.slice(findings[0]!.from, findings[0]!.to)).toBe('modelo');
    expect(findings[0]!.message).toContain('modelo');
  });

  it('compara palavras ignorando acentos e maiúsculas', () => {
    const text = 'A análise inicial e a Analise final são diferentes.';
    expect(findRepeatedWords(text, 'pt-BR')).toHaveLength(1);
  });

  it('ignora stopwords e palavras curtas', () => {
    const text = 'O modelo de dados e de dados do sistema é bom e bom.';
    const flagged = findRepeatedWords(text, 'pt-BR').map((item) => text.slice(item.from, item.to));
    expect(flagged).not.toContain('de');
    expect(flagged).not.toContain('e');
    expect(flagged).toContain('dados');
  });

  it('não marca repetição fora da janela de 15 palavras', () => {
    const between = Array.from({ length: 16 }, (_, index) => `termo${index}`).join(' ');
    const text = `modelo ${between} modelo`;
    expect(findRepeatedWords(text, 'pt-BR')).toHaveLength(0);
  });

  it('detecta repetições em inglês', () => {
    const text = 'The model improves the model accuracy.';
    const findings = findRepeatedWords(text, 'en');
    expect(findings).toHaveLength(1);
    expect(text.slice(findings[0]!.from, findings[0]!.to)).toBe('model');
  });
});

describe('revisão de estilo em português', () => {
  it('marca a primeira pessoa do singular', () => {
    const text = 'Eu fiz a análise e minha conclusão foi diferente.';
    const found = analyzeStyle(text).filter((item) => item.kind === 'first-person');
    expect(found).toHaveLength(3);
    expect(slices(text)).toContain('Eu');
    expect(slices(text)).toContain('fiz');
    expect(slices(text)).toContain('minha');
  });

  it('não marca a primeira pessoa do plural', () => {
    expect(kinds('Nós realizamos a análise e nosso resultado foi estável.')).not.toContain(
      'first-person',
    );
  });

  it('marca "a nível de"', () => {
    const text = 'A nível de organização, o texto está claro.';
    const [found] = analyzeStyle(text);
    expect(found?.kind).toBe('vice');
    expect(text.slice(found!.from, found!.to)).toBe('A nível de');
    expect(found?.suggestion).toContain('em relação a');
  });

  it('marca "onde" não locativo em casos claros', () => {
    const text = 'O estudo onde se analisou o fenômeno é recente.';
    const found = analyzeStyle(text).find((item) => item.kind === 'colloquialism');
    expect(found).toBeDefined();
    expect(text.slice(found!.from, found!.to)).toBe('onde');
    expect(found?.suggestion).toContain('em que');
  });

  it('não marca "onde" locativo', () => {
    const text = 'A cidade onde nasceu o autor fica no interior.';
    const found = analyzeStyle(text).filter((item) => item.kind === 'colloquialism');
    expect(found).toHaveLength(0);
  });

  it('marca vícios e coloquialismos comuns', () => {
    const cases: Array<[string, string]> = [
      ['Sendo que o resultado foi positivo.', 'Sendo que'],
      ['A coisa mais importante é a clareza.', 'coisa'],
      ['Isso é muito importante para a área.', 'muito importante'],
      ['Hoje em dia os modelos são maiores.', 'Hoje em dia'],
      ['O dado foi obtido através de entrevistas.', 'através de'],
      ['Com certeza o método funciona.', 'Com certeza'],
      ['O sistema é tipo um filtro.', 'tipo'],
      ['O modelo é bom, né?', 'né'],
      ['O programa vai estar fazendo a coleta.', 'vai estar fazendo'],
    ];

    for (const [text, expected] of cases) {
      const analysis = analyzeStyle(text);
      expect(analysis.length, text).toBeGreaterThan(0);
      expect(
        analysis.some((item) => text.slice(item.from, item.to).toLowerCase() === expected.toLowerCase()),
        text,
      ).toBe(true);
    }
  });

  it('não marca "tipo de" como coloquial', () => {
    expect(kinds('Esse tipo de modelo é comum na área.')).not.toContain('colloquialism');
  });

  it('marca "ou seja" repetido a partir da segunda ocorrência', () => {
    const text = 'O modelo, ou seja, a rede, é profundo; ou seja, tem muitas camadas.';
    const found = analyzeStyle(text).filter((item) => item.kind === 'vice');
    expect(found).toHaveLength(1);
    expect(text.slice(found[0]!.from, found[0]!.to)).toBe('ou seja');
  });

  it('marca palavras vagas', () => {
    const text = 'Diversos autores apontam vários problemas e muitas causas.';
    const found = analyzeStyle(text).filter((item) => item.kind === 'vague-word');
    expect(found.length).toBeGreaterThanOrEqual(3);
    expect(found[0]!.suggestion).toContain('quantidade');
  });

  it('marca frases longas junto das demais regras', () => {
    const longWords = Array.from({ length: 45 }, (_, index) => `termo${index}`).join(' ');
    const text = `Eu escrevi um texto com ${longWords}.`;
    const found = analyzeStyle(text);
    expect(found.some((item) => item.kind === 'long-sentence')).toBe(true);
    expect(found.some((item) => item.kind === 'first-person')).toBe(true);
  });

  it('não aponta nada em um parágrafo curto e neutro', () => {
    expect(analyzeStyle('O método proposto foi avaliado em três cenários.')).toHaveLength(0);
  });

  it('devolve vazio para texto em branco', () => {
    expect(analyzeStyle('   ')).toHaveLength(0);
  });
});

describe('revisão de estilo em inglês', () => {
  it('marca contrações com a forma expandida', () => {
    const text = "The results don't support the hypothesis.";
    const found = analyzeStyle(text, 'en').find((item) => item.kind === 'contraction');
    expect(found).toBeDefined();
    expect(text.slice(found!.from, found!.to)).toBe("don't");
    expect(found?.suggestion).toContain('do not');
  });

  it('marca a primeira pessoa do singular', () => {
    const text = 'I developed my own framework and I tested it.';
    const found = analyzeStyle(text, 'en').filter((item) => item.kind === 'first-person');
    expect(found).toHaveLength(3);
  });

  it('não marca "In" ou "I" em palavras', () => {
    expect(kinds('In this study, the model improved.', 'en')).not.toContain('first-person');
  });

  it('marca informalidade', () => {
    const text = 'We use a lot of data to get really good things.';
    const found = analyzeStyle(text, 'en').filter((item) => item.kind === 'informal');
    expect(found.length).toBeGreaterThanOrEqual(4);
  });

  it('marca advérbios vagos', () => {
    const text = 'The model is very good and quite fast.';
    const found = analyzeStyle(text, 'en').filter((item) => item.kind === 'weasel-word');
    expect(found).toHaveLength(2);
  });

  it('marca quantificadores vagos', () => {
    const text = 'Several studies report various results.';
    expect(analyzeStyle(text, 'en').filter((item) => item.kind === 'vague-word')).toHaveLength(2);
  });

  it('marca coloquialismos em inglês', () => {
    const text = 'Nowadays, besides being fast, the method is robust.';
    const found = analyzeStyle(text, 'en').filter((item) => item.kind === 'colloquialism');
    expect(found).toHaveLength(2);
    expect(found[0]!.suggestion).toContain('currently');
  });

  it('aplica as regras comuns em inglês', () => {
    const between = 'the model improves the model accuracy';
    const found = analyzeStyle(between, 'en');
    expect(found.some((item) => item.kind === 'repeated-word')).toBe(true);
  });
});

describe('analyzeParagraphs', () => {
  it('devolve um resultado por parágrafo', () => {
    const result = analyzeParagraphs(['Eu fiz.', 'Texto neutro.'], 'pt-BR');
    expect(result).toHaveLength(2);
    expect(result[0]!.length).toBeGreaterThan(0);
    expect(result[1]).toHaveLength(0);
  });
});

describe('toneOf', () => {
  it('usa tom informativo para clareza e de atenção para registro', () => {
    expect(toneOf('long-sentence')).toBe('info');
    expect(toneOf('repeated-word')).toBe('info');
    expect(toneOf('first-person')).toBe('warning');
    expect(toneOf('contraction')).toBe('warning');
  });

  it('inclui o tom em cada achado', () => {
    const [found] = analyzeStyle('Eu fiz.');
    expect(found?.tone).toBe('warning');
  });
});
