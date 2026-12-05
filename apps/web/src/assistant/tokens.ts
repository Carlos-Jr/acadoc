/**
 * Tokenização do texto usado pela Assistente de escrita.
 *
 * O trecho selecionado e a sugestão do modelo são comparados palavra a palavra
 * (incluindo os espaços, para que o texto possa ser reconstruído sem perdas).
 * Os marcadores `⟦n⟧` são tokens próprios: representam citações, referências,
 * fórmulas e notas, e o número dentro do marcador é a identidade do nó.
 */

/** Marcador de um nó protegido (citação, referência, fórmula, sigla ou nota). */
export const MARKER_REGEX = /⟦\s*(\d+)\s*⟧/g;

export interface FlatTextToken {
  kind: 'text';
  text: string;
  /** Posição do token no texto original (usada apenas internamente). */
  source?: number;
}

export interface FlatMarkerToken {
  kind: 'marker';
  id: number;
}

export interface FlatBreakToken {
  kind: 'break';
}

export type FlatToken = FlatTextToken | FlatMarkerToken | FlatBreakToken;

/** Divide um texto em sequências de espaços e de não espaços. */
export function splitTextRuns(text: string): string[] {
  if (!text) return [];
  return text.match(/\s+|\S+/g) ?? [];
}

/** Divide o texto de um parágrafo em tokens de texto e marcadores. */
export function splitParagraphTokens(text: string): FlatToken[] {
  const tokens: FlatToken[] = [];
  let lastIndex = 0;
  MARKER_REGEX.lastIndex = 0;

  for (const match of text.matchAll(MARKER_REGEX)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      for (const piece of splitTextRuns(text.slice(lastIndex, index))) {
        tokens.push({ kind: 'text', text: piece });
      }
    }
    tokens.push({ kind: 'marker', id: Number(match[1]) });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < text.length) {
    for (const piece of splitTextRuns(text.slice(lastIndex))) {
      tokens.push({ kind: 'text', text: piece });
    }
  }

  return tokens;
}

/** Primeiro número dos marcadores criados para as fórmulas novas da sugestão. */
export const NEW_MATH_MARKER_BASE = 1_000_000;

export interface ExtractedInlineMath {
  /** Texto com cada fórmula `$…$` trocada por um marcador `⟦n⟧`. */
  text: string;
  /** LaTeX de cada marcador criado. */
  math: Map<number, string>;
}

/**
 * Fórmulas em linha escritas pelo modelo como `$…$` (o mesmo formato com que
 * o capítulo chega a ele) viram marcadores, para entrarem no editor como
 * fórmula e não como texto com cifrões.
 *
 * Segue a regra do Pandoc: o `$` de abertura vem colado no conteúdo, o de
 * fechamento também e não é seguido de algarismo. Assim "R$ 10,00 e R$ 20,00"
 * continua texto. `$$…$$` e `\$` também ficam como estão.
 */
export function extractInlineMath(text: string): ExtractedInlineMath {
  const math = new Map<number, string>();
  let next = NEW_MATH_MARKER_BASE;
  const pattern = /(?<![\\$])\$(?![\s$])((?:\\.|[^$\\\n])*?[^\s\\])\$(?![\d$])/g;
  const replaced = text.replace(pattern, (_match, latex: string) => {
    const id = next;
    next += 1;
    math.set(id, latex);
    return `⟦${id}⟧`;
  });
  return { text: replaced, math };
}

/** Divide a sugestão em parágrafos. Linhas simples continuam no mesmo parágrafo. */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.replace(/\n/g, ' '));
}

/** Chave de comparação de um token; marcadores são comparados pelo número. */
export function tokenKey(token: FlatToken): string {
  if (token.kind === 'marker') return `m:${token.id}`;
  if (token.kind === 'break') return 'b';
  return `t:${token.text}`;
}

export interface DiffStep {
  type: 'equal' | 'removed' | 'added';
  /** Índice no texto original (removido ou igual). */
  a?: number;
  /** Índice no texto sugerido (adicionado ou igual). */
  b?: number;
}

/** Acima deste número de comparações a marcação fina é dispensada. */
const LCS_LIMIT = 1_000_000;

/**
 * Sequência de edições entre dois textos tokenizados (algoritmo LCS).
 *
 * Para trechos muito grandes, cai em uma comparação por prefixo e sufixo:
 * ainda aponta o bloco alterado, mas não tenta alinhar cada palavra.
 */
export function diffSequences(a: string[], b: string[]): DiffStep[] {
  if (a.length === 0 && b.length === 0) return [];
  if (a.length === 0) return b.map((_item, index) => ({ type: 'added' as const, b: index }));
  if (b.length === 0) return a.map((_item, index) => ({ type: 'removed' as const, a: index }));

  if (a.length * b.length > LCS_LIMIT) {
    return coarseDiff(a, b);
  }

  const width = b.length + 1;
  const table = new Int32Array((a.length + 1) * width);

  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const same = a[i] === b[j];
      const value = same
        ? (table[(i + 1) * width + (j + 1)] ?? 0) + 1
        : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + (j + 1)] ?? 0);
      table[i * width + j] = value;
    }
  }

  const steps: DiffStep[] = [];
  let i = 0;
  let j = 0;

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      steps.push({ type: 'equal', a: i, b: j });
      i += 1;
      j += 1;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + (j + 1)] ?? 0)) {
      steps.push({ type: 'removed', a: i });
      i += 1;
    } else {
      steps.push({ type: 'added', b: j });
      j += 1;
    }
  }

  while (i < a.length) {
    steps.push({ type: 'removed', a: i });
    i += 1;
  }
  while (j < b.length) {
    steps.push({ type: 'added', b: j });
    j += 1;
  }

  return steps;
}

function coarseDiff(a: string[], b: string[]): DiffStep[] {
  const steps: DiffStep[] = [];
  let start = 0;

  while (start < a.length && start < b.length && a[start] === b[start]) {
    steps.push({ type: 'equal', a: start, b: start });
    start += 1;
  }

  const suffix: DiffStep[] = [];
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    suffix.unshift({ type: 'equal', a: endA, b: endB });
    endA -= 1;
    endB -= 1;
  }

  for (let i = start; i <= endA; i += 1) steps.push({ type: 'removed', a: i });
  for (let j = start; j <= endB; j += 1) steps.push({ type: 'added', b: j });

  return [...steps, ...suffix];
}
