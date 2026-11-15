import type { StyleFinding, StyleIssueKind } from './types.js';
import { finding } from './rules.js';
import { spanOfMatch } from './text.js';

interface RuleSpec {
  pattern: RegExp;
  kind: StyleIssueKind;
  message: string;
  suggestion?: string;
}

/** Contrações e suas formas expandidas, usuais na escrita acadêmica. */
const CONTRACTIONS: Record<string, string> = {
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "can't": 'cannot',
  "won't": 'will not',
  "wouldn't": 'would not',
  "shouldn't": 'should not',
  "couldn't": 'could not',
  "hasn't": 'has not',
  "haven't": 'have not',
  "hadn't": 'had not',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "i'm": 'I am',
  "i've": 'I have',
  "i'd": 'I would',
  "i'll": 'I will',
  "we're": 'we are',
  "we've": 'we have',
  "they're": 'they are',
  "you're": 'you are',
  "let's": 'let us',
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CONTRACTION_PATTERN = new RegExp(
  `\\b(?:${Object.keys(CONTRACTIONS)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|')})\\b`,
  'gi',
);

const FIRST_PERSON: RuleSpec[] = [
  {
    pattern: /\bI\b/g,
    kind: 'first-person',
    message: 'Primeira pessoa do singular ("I") em texto acadêmico.',
    suggestion: 'Use “this study”, “this work” or the passive voice.',
  },
  {
    pattern: /\b(?:my|mine|me|myself)\b/gi,
    kind: 'first-person',
    message: 'Primeira pessoa do singular em texto acadêmico.',
    suggestion: 'Use “the authors”, “this study” or the passive voice.',
  },
];

const INFORMAL_RULES: RuleSpec[] = [
  {
    pattern: /\b(?:a lot of|lots of)\b/gi,
    kind: 'informal',
    message: '“A lot of” é informal em texto acadêmico.',
    suggestion: 'Use “many”, “much” ou informe a quantidade.',
  },
  {
    pattern: /\bthings?\b/gi,
    kind: 'informal',
    message: '“Thing” é informal e vago.',
    suggestion: 'Nomeie o elemento: factor, aspect, process, evidence.',
  },
  {
    pattern: /\bstuff\b/gi,
    kind: 'informal',
    message: '“Stuff” é informal.',
    suggestion: 'Substitua por um termo específico.',
  },
  {
    pattern: /\breally\b/gi,
    kind: 'informal',
    message: '“Really” é informal e enfático.',
    suggestion: 'Remova o advérbio ou use “considerably”, se houver medida.',
  },
  {
    pattern: /\b(?:get|gets|got|getting|gotten)\b/gi,
    kind: 'informal',
    message: '“Get” é informal na escrita acadêmica.',
    suggestion: 'Use “obtain”, “achieve”, “become” ou “receive”, conforme o sentido.',
  },
  {
    pattern: /\b(?:kind of|sort of)\b/gi,
    kind: 'informal',
    message: '“Kind of / sort of” é coloquial.',
    suggestion: 'Seja preciso: “approximately”, “a type of” ou remova.',
  },
  {
    pattern: /\ba bit\b/gi,
    kind: 'informal',
    message: '“A bit” é coloquial.',
    suggestion: 'Use “slightly” ou informe a medida.',
  },
];

const WEASEL_RULES: RuleSpec[] = [
  {
    pattern: /\bvery\b/gi,
    kind: 'weasel-word',
    message: '“Very” enfraquece a afirmação.',
    suggestion: 'Remova ou use um adjetivo mais preciso.',
  },
  {
    pattern: /\bquite\b/gi,
    kind: 'weasel-word',
    message: '“Quite” é vago.',
    suggestion: 'Remova ou quantifique.',
  },
  {
    pattern: /\brather\b/gi,
    kind: 'weasel-word',
    message: '“Rather” é vago e pode soar informal.',
    suggestion: 'Remova ou troque por “considerably”.',
  },
  {
    pattern: /\bsomewhat\b/gi,
    kind: 'weasel-word',
    message: '“Somewhat” é vago.',
    suggestion: 'Quantifique ou remova.',
  },
  {
    pattern: /\b(?:fairly|extremely|totally|basically|actually)\b/gi,
    kind: 'weasel-word',
    message: 'Advérbio de intensidade sem medida.',
    suggestion: 'Remova ou substitua por um dado objetivo.',
  },
  {
    pattern: /\bjust\b/gi,
    kind: 'weasel-word',
    message: '“Just” costuma ser apenas ênfase.',
    suggestion: 'Remova, se não houver sentido de “somente”.',
  },
];

const VAGUE_RULES: RuleSpec[] = [
  {
    pattern: /\b(?:several|various|many|some|certain|numerous)\b/gi,
    kind: 'vague-word',
    message: 'Quantificador vago: quantos? quais?',
    suggestion: 'Informe o número ou especifique os casos.',
  },
];

const COLLOQUIAL_RULES: RuleSpec[] = [
  {
    pattern: /\bnowadays\b/gi,
    kind: 'colloquialism',
    message: '“Nowadays” é coloquial em texto acadêmico.',
    suggestion: 'Use “currently” ou “in recent years”.',
  },
  {
    pattern: /\bbesides\b/gi,
    kind: 'colloquialism',
    message: '“Besides” é informal como conectivo.',
    suggestion: 'Use “moreover”, “furthermore” ou “in addition”.',
  },
  {
    pattern: /\bpretty much\b/gi,
    kind: 'colloquialism',
    message: '“Pretty much” é coloquial.',
    suggestion: 'Use “approximately” ou “largely”.',
  },
];

function collect(text: string, rules: RuleSpec[]): StyleFinding[] {
  const findings: StyleFinding[] = [];
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    for (const match of text.matchAll(rule.pattern)) {
      const span = spanOfMatch(match, text);
      if (!span) continue;
      findings.push(finding(span.from, span.to, rule.kind, rule.message, rule.suggestion));
    }
  }
  return findings;
}

function findContractions(text: string): StyleFinding[] {
  const findings: StyleFinding[] = [];
  CONTRACTION_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(CONTRACTION_PATTERN)) {
    const span = spanOfMatch(match, text);
    if (!span) continue;
    const expansion = CONTRACTIONS[match[0].toLowerCase()];
    findings.push(
      finding(
        span.from,
        span.to,
        'contraction',
        'Contrações não são usuais em texto acadêmico.',
        expansion ? `Escreva “${expansion}”.` : undefined,
      ),
    );
  }
  return findings;
}

/** Regras de inglês: pessoa, contrações, informalidade, advérbios vagos e coloquialismos. */
export function findEnglishStyleIssues(text: string): StyleFinding[] {
  return [
    ...collect(text, FIRST_PERSON),
    ...collect(text, INFORMAL_RULES),
    ...collect(text, WEASEL_RULES),
    ...collect(text, VAGUE_RULES),
    ...collect(text, COLLOQUIAL_RULES),
    ...findContractions(text),
  ];
}

export const ENGLISH_CONTRACTIONS = CONTRACTIONS;
