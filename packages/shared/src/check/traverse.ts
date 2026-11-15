/**
 * Utilitários puros de percurso do conteúdo do editor (JSON do TipTap).
 *
 * Servem à verificação do documento e não fazem nenhuma conversão: apenas
 * leem texto, contam palavras e encontram trechos marcados como pendentes.
 */
import type { DocNode } from '../types.js';

/** Percorre um nó e todos os seus descendentes, em ordem de documento. */
export function walkNodes(node: DocNode, visit: (node: DocNode) => void): void {
  visit(node);
  for (const child of node.content ?? []) walkNodes(child, visit);
}

/**
 * Texto visível de um bloco ou de um trecho.
 *
 * Dicas da estrutura guiada (`hint`) nunca aparecem no documento final e por
 * isso não entram na contagem. Equações em bloco ocupam lugar no texto, mas
 * não produzem palavras.
 */
export function nodeText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return ' ';
  if (node.type === 'hint') return '';
  if (node.type === 'mathBlock') return ' ';
  return (node.content ?? []).map(nodeText).join('');
}

/** Texto do corpo, sem títulos nem dicas (usado para saber se há texto). */
export function textWithoutHeadings(node: DocNode): string {
  if (node.type === 'heading' || node.type === 'hint') return '';
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return ' ';
  if (node.type === 'mathBlock') return ' ';
  return (node.content ?? []).map(textWithoutHeadings).join(' ');
}

const WORD_PATTERN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;

/**
 * Conta palavras considerando letras e números unicode.
 *
 * Hífens e apóstrofos internos mantêm a palavra unida ("pós-graduação" conta
 * como uma palavra); pontuação e espaços não contam.
 */
export function countWords(text: string): number {
  return text.match(WORD_PATTERN)?.length ?? 0;
}

/** Reduz espaços, quebras de linha e tabulações a um único espaço. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Primeiros caracteres de um trecho, com reticências quando cortado. */
export function excerpt(text: string, maxLength = 60): string {
  const normalized = normalizeWhitespace(text);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength).trimEnd()}…`;
}

/** Nível numérico de um título (1–6, padrão 1). */
export function headingLevel(node: DocNode): number {
  const raw = node.attrs?.level;
  const level = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(level)) return 1;
  return Math.min(6, Math.max(1, Math.trunc(level)));
}

/** Valor textual de um atributo do nó, sem espaços nas pontas. */
export function stringAttr(node: DocNode, name: string): string {
  const value = node.attrs?.[name];
  return typeof value === 'string' ? value.trim() : '';
}

/** Indica se o trecho de texto está marcado como pendente de revisão. */
export function isPendingText(node: DocNode): boolean {
  return (
    node.type === 'text' &&
    (node.marks ?? []).some((mark) => mark.type === 'pending')
  );
}

/**
 * Trechos contíguos marcados como pendentes.
 *
 * A marca vale por trecho de texto: textos pendentes vizinhos formam um único
 * trecho; um elemento no meio (texto normal, citação, referência) separa dois.
 */
export function collectPendingRuns(node: DocNode): string[] {
  const runs: string[] = [];

  const visit = (current: DocNode): void => {
    let run = '';
    const flush = () => {
      const text = normalizeWhitespace(run);
      if (text) runs.push(text);
      run = '';
    };

    for (const child of current.content ?? []) {
      if (isPendingText(child)) {
        run += child.text ?? '';
        continue;
      }
      flush();
      if (child.content?.length) visit(child);
    }
    flush();
  };

  visit(node);
  return runs;
}
