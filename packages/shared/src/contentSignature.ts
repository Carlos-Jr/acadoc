/**
 * Comparação semântica de conteúdo do capítulo.
 *
 * O TipTap devolve todos os atributos de um nó, inclusive os que o servidor
 * não guarda quando valem o padrão (por exemplo `textAlign: null` ou a largura
 * padrão de uma figura). Comparar o JSON cru faria uma simples abertura de
 * capítulo parecer uma alteração; a assinatura ignora valores padrão e ordena
 * as chaves, restando apenas o que o usuário realmente mudou.
 */
import type { ChapterContent, DocNode } from './types.js';

type AttrDefaults = Record<string, unknown>;

/** Atributos cujo valor padrão não precisa ser salvo nem comparado. */
const NODE_DEFAULTS: Record<string, AttrDefaults> = {
  paragraph: { textAlign: null },
  heading: { textAlign: null, label: null },
  figure: { caption: '', label: null, width: 80, source: '' },
  table: { caption: '', label: null, source: '', variant: 'table' },
  citation: { mode: 'parenthetical', locator: null },
  crossRef: { format: 'number' },
  mathBlock: { label: null },
};

function isDefault(value: unknown, fallback: unknown): boolean {
  if (value === fallback) return true;
  if (Array.isArray(value) && Array.isArray(fallback)) {
    return (
      value.length === fallback.length &&
      value.every((item, index) => isDefault(item, fallback[index]))
    );
  }
  if (value && fallback && typeof value === 'object' && typeof fallback === 'object') {
    const valueKeys = Object.keys(value as Record<string, unknown>);
    const fallbackKeys = Object.keys(fallback as Record<string, unknown>);
    if (valueKeys.length !== fallbackKeys.length) return false;
    return valueKeys.every((key) =>
      isDefault(
        (value as Record<string, unknown>)[key],
        (fallback as Record<string, unknown>)[key],
      ),
    );
  }
  return false;
}

function normalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeValue);
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => [key, normalizeValue(item)] as const)
      .sort(([left], [right]) => left.localeCompare(right));
    return Object.fromEntries(entries);
  }
  return value;
}

function normalizeAttrs(type: string, attrs: Record<string, unknown> | undefined): Record<string, unknown> {
  const defaults = NODE_DEFAULTS[type] ?? {};
  const meaningful: Record<string, unknown> = {};

  for (const [key, raw] of Object.entries(attrs ?? {})) {
    const value = raw === undefined ? defaults[key] : raw;
    if (value === undefined || value === null || value === '') continue;
    if (key in defaults && isDefault(value, defaults[key])) continue;
    meaningful[key] = normalizeValue(value);
  }

  return Object.fromEntries(
    Object.entries(meaningful).sort(([left], [right]) => left.localeCompare(right)),
  );
}

function normalizeNode(node: DocNode): Record<string, unknown> {
  const result: Record<string, unknown> = { type: node.type };
  const attrs = normalizeAttrs(node.type, node.attrs);
  if (Object.keys(attrs).length > 0) result.attrs = attrs;
  if (node.text !== undefined) result.text = node.text;
  if (node.marks && node.marks.length > 0) {
    result.marks = [...node.marks]
      .map((mark) => normalizeValue(mark))
      .sort((left, right) =>
        JSON.stringify(left).localeCompare(JSON.stringify(right)),
      );
  }
  if (node.content && node.content.length > 0) {
    result.content = node.content.map(normalizeNode);
  }
  return result;
}

/** Assinatura estável do conteúdo, usada para decidir se há algo para salvar. */
export function contentSignature(content: ChapterContent | DocNode): string {
  return JSON.stringify(normalizeNode(content as DocNode));
}

/** Dois conteúdos são equivalentes quando a assinatura coincide. */
export function sameContent(
  left: ChapterContent | DocNode,
  right: ChapterContent | DocNode,
): boolean {
  return contentSignature(left) === contentSignature(right);
}

/**
 * Hash curto e estável do conteúdo (cyrb53 sobre a assinatura), usado no controle
 * de conflito: o editor envia o hash do texto em que se baseou e o servidor só
 * recusa o salvamento se o texto guardado for outro.
 */
export function contentHash(content: ChapterContent | DocNode): string {
  return hashString(contentSignature(content));
}

export function hashString(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}
