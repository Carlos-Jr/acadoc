import type { StyleFinding, StyleIssueKind } from './types.js';
import { finding } from './rules.js';
import { spanOfMatch } from './text.js';

interface RuleSpec {
  pattern: RegExp;
  kind: StyleIssueKind;
  message: string;
  suggestion?: string;
  /** Quando definido, marca apenas essa palavra dentro da ocorrência. */
  word?: string;
}

/** Coloquialismos e vícios de linguagem comuns em textos acadêmicos em português. */
const COLLOQUIAL_RULES: RuleSpec[] = [
  {
    pattern: /\ba nível de\b/gi,
    kind: 'vice',
    message: '“A nível de” é um vício de linguagem.',
    suggestion: 'Use “em relação a”, “no âmbito de” ou reescreva a expressão.',
  },
  {
    pattern:
      /\bonde\s+(?:se|é|for|houver|há|existe|existem|cabe|pode|podemos|fica|conclui|observa|verifica|percebe|nota|surge|ocorre|está|estão)\b/gi,
    kind: 'colloquialism',
    message: '“Onde” costuma indicar lugar. Aqui a ideia parece ser “em que” ou “no qual”.',
    suggestion: 'em que / no qual',
    word: 'onde',
  },
  {
    pattern:
      /\b(?:caso|situação|contexto|estudo|trabalho|projeto|processo|modelo|sistema|abordagem|método|resultado|ponto)\s+onde\b/gi,
    kind: 'colloquialism',
    message: '“Onde” costuma indicar lugar. Prefira “em que” ou “no qual”.',
    suggestion: 'em que / no qual',
    word: 'onde',
  },
  {
    pattern: /\bsendo que\b/gi,
    kind: 'vice',
    message: '“Sendo que” costuma deixar a frase arrastada.',
    suggestion: 'Use “e” ou separe em duas frases.',
  },
  {
    pattern: /\bcoisas?\b/gi,
    kind: 'vague-word',
    message: '“Coisa” é vaga para um texto acadêmico.',
    suggestion: 'Nomeie o elemento: aspecto, fator, processo, evidência.',
  },
  {
    pattern: /\bmuito importante\b/gi,
    kind: 'vice',
    message: '“Muito importante” é uma avaliação genérica.',
    suggestion: 'Use “relevante” ou explique por que é importante.',
  },
  {
    pattern: /\bhoje em dia\b/gi,
    kind: 'colloquialism',
    message: '“Hoje em dia” é coloquial.',
    suggestion: 'Use “atualmente”.',
  },
  {
    pattern: /\batravés de\b/gi,
    kind: 'vice',
    message: '“Através de” costuma indicar meio.',
    suggestion: 'Use “por meio de” ou “por intermédio de”.',
  },
  {
    pattern: /\bcom certeza\b/gi,
    kind: 'colloquialism',
    message: '“Com certeza” é coloquial e categórico.',
    suggestion: 'Use “certamente” ou apenas afirme o fato.',
  },
  {
    pattern: /\btipo\b(?!\s+de\b)/gi,
    kind: 'colloquialism',
    message: '“Tipo” solto é coloquial.',
    suggestion: 'Use “como”, “por exemplo” ou especifique o tipo.',
  },
  {
    pattern: /\bné(?!\p{L})/giu,
    kind: 'colloquialism',
    message: '“Né” é conversacional e não cabe no texto acadêmico.',
    suggestion: 'Remova a expressão.',
  },
  {
    pattern: /\b(?:vai|vou|vamos|vão)\s+estar\s+\p{L}+ndo\b/giu,
    kind: 'vice',
    message: 'Gerundismo: a forma “vai estar fazendo” é artificial.',
    suggestion: 'Use o futuro simples: “vai fazer” ou “fará”.',
  },
];

const FIRST_PERSON_RULES: RuleSpec[] = [
  {
    pattern: /\b(?:eu|mim|comigo)\b/gi,
    kind: 'first-person',
    message: 'Primeira pessoa do singular em texto acadêmico.',
    suggestion: 'Reformule com “este trabalho”, “a pesquisa” ou na terceira pessoa.',
  },
  {
    pattern: /\b(?:meu|minha|meus|minhas)\b/gi,
    kind: 'first-person',
    message: 'Primeira pessoa do singular em texto acadêmico.',
    suggestion: 'Prefira “deste trabalho”, “desta pesquisa” ou “o autor”.',
  },
  {
    pattern: /\b(?:acho|penso|acredito|considero|entendo|pretendo)\b/gi,
    kind: 'first-person',
    message: 'Verbo em primeira pessoa do singular.',
    suggestion: 'Use “observa-se”, “verifica-se” ou “este trabalho considera”.',
  },
  {
    pattern:
      /\b(?:fiz|realizei|desenvolvi|analisei|observei|verifiquei|conduzi|optei|escolhi|propus|elaborei|construí)\b/gi,
    kind: 'first-person',
    message: 'Ação narrada em primeira pessoa do singular.',
    suggestion: 'Use a voz passiva (“foi realizado”) ou “este trabalho”.',
  },
];

const VAGUE_RULES: RuleSpec[] = [
  {
    pattern:
      /\b(?:diversos|diversas|v[aá]rios|v[aá]rias|muitos|muitas|certos|certas|determinados|determinadas)\b/gi,
    kind: 'vague-word',
    message: 'Palavra vaga: quantos? quais?',
    suggestion: 'Informe a quantidade ou especifique os casos.',
  },
  {
    pattern: /\balgumas coisas\b/gi,
    kind: 'vague-word',
    message: 'Expressão vaga: o leitor não sabe o que são essas coisas.',
    suggestion: 'Nomeie os elementos e quantifique.',
  },
];

function collect(text: string, rules: RuleSpec[]): StyleFinding[] {
  const findings: StyleFinding[] = [];
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    for (const match of text.matchAll(rule.pattern)) {
      const span = spanOfMatch(match, text);
      if (!span) continue;
      let from = span.from;
      let to = span.to;
      if (rule.word) {
        const relative = match[0].toLowerCase().indexOf(rule.word.toLowerCase());
        if (relative >= 0) {
          from = (match.index ?? 0) + relative;
          to = from + rule.word.length;
        }
      }
      findings.push(finding(from, to, rule.kind, rule.message, rule.suggestion));
    }
  }
  return findings;
}

/** Localiza “ou seja” repetido no mesmo parágrafo (marca a partir da segunda ocorrência). */
function findRepeatedOuSeja(text: string): StyleFinding[] {
  const matches = [...text.matchAll(/\bou seja\b/gi)];
  if (matches.length < 2) return [];
  return matches.slice(1).map((match) => {
    const from = match.index ?? 0;
    return finding(
      from,
      from + match[0].length,
      'vice',
      '“Ou seja” já foi usado neste parágrafo.',
      'Varie a conexão: “isto é”, “em outras palavras”, “dito de outro modo”.',
    );
  });
}

/** Regras de português: longas, repetições, pessoa, coloquialismos e vaguidade. */
export function findPortugueseStyleIssues(text: string): StyleFinding[] {
  return [
    ...collect(text, COLLOQUIAL_RULES),
    ...collect(text, FIRST_PERSON_RULES),
    ...collect(text, VAGUE_RULES),
    ...findRepeatedOuSeja(text),
  ];
}

/** Exposto para testes das regras de coloquialismo. */
export const PORTUGUESE_COLLOQUIAL_RULES = COLLOQUIAL_RULES;
