/**
 * Serialização do trecho selecionado para a Assistente de escrita.
 *
 * O ProseMirror guarda citações, referências cruzadas, fórmulas, siglas e notas
 * como nós atômicos. O modelo de linguagem trabalha apenas com texto, então
 * cada nó vira um marcador `⟦n⟧` e o mapa `placeholders` guarda a descrição
 * legível de cada um. A reconstrução devolve o nó original no lugar do
 * marcador, o que preserva as citações mesmo quando o texto ao redor muda.
 */
import type { Mark, Node as PMNode, Schema } from '@tiptap/pm/model';
import {
  diffSequences,
  extractInlineMath,
  splitParagraphTokens,
  splitParagraphs,
  splitTextRuns,
  tokenKey,
  type FlatToken,
} from './tokens';
import { t } from '@editmytex/shared';

export const MARKER_OPEN = '⟦';
export const MARKER_CLOSE = '⟧';

export function markerText(id: number): string {
  return `${MARKER_OPEN}${id}${MARKER_CLOSE}`;
}

export interface SerializedTextToken {
  kind: 'text';
  text: string;
  marks: readonly Mark[];
}

export interface SerializedMarkerToken {
  kind: 'marker';
  id: number;
  node: PMNode;
  description: string;
}

export type SerializedToken = SerializedTextToken | SerializedMarkerToken;

export interface SerializedBlock {
  type: string;
  /** Tipo do nó pai (doc, listItem, tableCell…), usado ao remover parágrafos inteiros. */
  parentType: string;
  /** Posição absoluta do bloco no documento. */
  start: number;
  end: number;
  contentStart: number;
  contentEnd: number;
  /** Trecho selecionado dentro do bloco (posições absolutas). */
  from: number;
  to: number;
  fullySelected: boolean;
  tokens: SerializedToken[];
}

export interface SerializedSelection {
  from: number;
  to: number;
  /** Texto da seleção com os marcadores `⟦n⟧`. */
  text: string;
  /** Texto sem os marcadores (usado em comparações e contextos). */
  plainText: string;
  /** Descrição legível de cada marcador, ex.: "citação (Silva, 2024)". */
  placeholders: Record<string, string>;
  markerNodes: Map<number, PMNode>;
  blocks: SerializedBlock[];
}

export interface SerializeOptions {
  /**
   * Descrição legível do nó protegido. O editor usa os dados do projeto para
   * escrever, por exemplo, "citação (Silva, 2024)"; sem isso, o módulo gera
   * uma descrição genérica.
   */
  describe?: (node: PMNode) => string | null | undefined;
}

const REFERENCE_NAMES: Record<string, string> = {
  fig: t('Figura'),
  tab: t('Tabela'),
  eq: t('Equação'),
  sec: t('Seção'),
};

function truncate(value: string, max = 40): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function readString(attrs: Record<string, unknown> | null, name: string): string {
  const value = attrs?.[name];
  return typeof value === 'string' ? value : '';
}

/** Descrição genérica de um nó protegido, usada quando o projeto não informa outra. */
export function defaultPlaceholderDescription(node: PMNode): string {
  switch (node.type.name) {
    case 'citation': {
      const keys = Array.isArray(node.attrs.keys) ? (node.attrs.keys as string[]) : [];
      const locator = readString(node.attrs, 'locator');
      const list = keys.length > 0 ? keys.join('; ') : t('sem chave');
      return t('citação ({list}{0})', { list, 0: locator ? `, ${locator}` : '' });
    }
    case 'crossRef': {
      const target = readString(node.attrs, 'target');
      const prefix = target.split('-')[0] ?? '';
      const name = REFERENCE_NAMES[prefix] ?? 'elemento';
      return t('referência à {name} {target}', { name, target }).trim();
    }
    case 'mathInline': {
      const latex = readString(node.attrs, 'latex');
      return latex ? t('fórmula ({latex})', { latex }) : t('fórmula');
    }
    case 'acronym': {
      const key = readString(node.attrs, 'key');
      return key ? t('sigla {key}', { key }) : t('sigla');
    }
    case 'footnote': {
      const text = readString(node.attrs, 'text');
      return text ? t('nota de rodapé ({0})', { 0: truncate(text) }) : t('nota de rodapé');
    }
    case 'hardBreak':
      return t('quebra de linha');
    default:
      return node.type.name;
  }
}

function sameMarks(left: readonly Mark[], right: readonly Mark[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((mark, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      mark.type.name === other.type.name &&
      JSON.stringify(mark.attrs) === JSON.stringify(other.attrs)
    );
  });
}

/**
 * Acrescenta um trecho de texto. Os pedaços ficam separados de propósito: a
 * comparação palavra a palavra da sugestão depende dessa granularidade.
 */
function pushTextToken(tokens: SerializedToken[], text: string, marks: readonly Mark[]): void {
  if (!text) return;
  tokens.push({ kind: 'text', text, marks });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/**
 * Extrai o trecho selecionado do documento.
 *
 * Seleções que atravessam parágrafos são tratadas bloco a bloco: o texto
 * resultante separa os parágrafos com `\n\n`, e cada bloco guarda as posições
 * originais para a reconstrução preservar o que ficou fora da seleção.
 */
export function serializeSelection(
  doc: PMNode,
  from: number,
  to: number,
  options: SerializeOptions = {},
): SerializedSelection {
  const size = doc.content.size;
  const start = clamp(from, 0, size);
  const end = clamp(to, start, size);

  const blocks: SerializedBlock[] = [];
  const placeholders: Record<string, string> = {};
  const markerNodes = new Map<number, PMNode>();
  let markerId = 0;

  const addBlock = (node: PMNode, pos: number, parentType: string): void => {
    const contentStart = pos + 1;
    const contentEnd = pos + node.nodeSize - 1;

    // Blocos apenas encostados na seleção (começo do parágrafo seguinte) não entram.
    if (start !== end && !(contentEnd > start && contentStart < end)) return;

    const selectedFrom = clamp(start, contentStart, contentEnd);
    const selectedTo = clamp(end, contentStart, contentEnd);
    const tokens: SerializedToken[] = [];

    if (start === end) {
      // Cursor: o bloco é o que contém a posição; o trecho fica vazio.
    } else {
      let childPos = contentStart;
      node.forEach((child) => {
        const childEnd = childPos + child.nodeSize;
        const overlapFrom = Math.max(selectedFrom, childPos);
        const overlapTo = Math.min(selectedTo, childEnd);

        if (overlapFrom < overlapTo) {
          if (child.isText) {
            const text = child.text ?? '';
            const slice = text.slice(overlapFrom - childPos, overlapTo - childPos);
            for (const piece of splitTextRuns(slice)) {
              pushTextToken(tokens, piece, child.marks);
            }
          } else {
            markerId += 1;
            const description =
              options.describe?.(child)?.trim() || defaultPlaceholderDescription(child);
            placeholders[String(markerId)] = description;
            markerNodes.set(markerId, child);
            tokens.push({ kind: 'marker', id: markerId, node: child, description });
          }
        }

        childPos = childEnd;
      });
    }

    blocks.push({
      type: node.type.name,
      parentType,
      start: pos,
      end: pos + node.nodeSize,
      contentStart,
      contentEnd,
      from: selectedFrom,
      to: selectedTo,
      fullySelected: start <= contentStart && end >= contentEnd,
      tokens,
    });
  };

  if (start === end) {
    const $position = doc.resolve(start);
    for (let depth = $position.depth; depth > 0; depth -= 1) {
      const node = $position.node(depth);
      if (node.isTextblock) {
        addBlock(node, $position.before(depth), $position.node(depth - 1).type.name);
        break;
      }
    }
  } else {
    doc.nodesBetween(start, end, (node, pos, parent) => {
      if (!node.isTextblock) return true;
      addBlock(node, pos, parent?.type.name ?? 'doc');
      return false;
    });
  }

  const text = blocks
    .map((block) =>
      block.tokens
        .map((token) => (token.kind === 'text' ? token.text : markerText(token.id)))
        .join(''),
    )
    .join('\n\n');

  const plainText = blocks
    .map((block) =>
      block.tokens.map((token) => (token.kind === 'text' ? token.text : '')).join(''),
    )
    .join('\n\n');

  return {
    from: start,
    to: end,
    text,
    plainText,
    placeholders,
    markerNodes,
    blocks,
  };
}

// ---------------------------------------------------------------------------
// Reconstrução da sugestão
// ---------------------------------------------------------------------------

interface OriginalFlatToken {
  key: string;
  token: SerializedToken | null;
}

/** Tokens do trecho original, com uma quebra entre parágrafos. */
export function flattenOriginalTokens(serialized: SerializedSelection): OriginalFlatToken[] {
  const flat: OriginalFlatToken[] = [];
  serialized.blocks.forEach((block, index) => {
    if (index > 0) flat.push({ key: 'b', token: null });
    for (const token of block.tokens) {
      if (token.kind === 'text') {
        flat.push({ key: `t:${token.text}`, token });
      } else {
        flat.push({ key: `m:${token.id}`, token });
      }
    }
  });
  return flat;
}

/** Tokens da sugestão, com uma quebra entre parágrafos. */
export function flattenSuggestedTokens(suggestion: string): FlatToken[] {
  const flat: FlatToken[] = [];
  splitParagraphs(suggestion).forEach((paragraph, index) => {
    if (index > 0) flat.push({ kind: 'break' });
    flat.push(...splitParagraphTokens(paragraph));
  });
  return flat;
}

/**
 * Converte a sugestão em parágrafos de nós do ProseMirror.
 *
 * Os marcadores são trocados pelos nós originais e as marcas simples
 * (negrito, itálico, sublinhado…) são reaproveitadas nos trechos que não
 * mudaram. Trechos reescritos entram sem marca, o que é aceitável.
 */
export function buildSuggestionParagraphs(
  serialized: SerializedSelection,
  suggestion: string,
  schema: Schema,
): PMNode[][] {
  const original = flattenOriginalTokens(serialized);
  // Fórmulas novas (`$…$`) entram como nós de fórmula, não como texto.
  const extracted = extractInlineMath(suggestion);
  const suggested = flattenSuggestedTokens(extracted.text);
  const steps = diffSequences(
    original.map((item) => item.key),
    suggested.map((token) => tokenKey(token)),
  );

  const matched = new Map<number, number>();
  for (const step of steps) {
    if (step.type === 'equal' && step.a !== undefined && step.b !== undefined) {
      matched.set(step.b, step.a);
    }
  }

  const paragraphs: PMNode[][] = [];
  let current: PMNode[] = [];

  suggested.forEach((token, index) => {
    if (token.kind === 'break') {
      paragraphs.push(current);
      current = [];
      return;
    }

    if (token.kind === 'marker') {
      const node = serialized.markerNodes.get(token.id);
      const latex = extracted.math.get(token.id);
      const mathType = schema.nodes.mathInline;
      if (node) {
        current.push(node);
      } else if (latex !== undefined && mathType) {
        current.push(mathType.create({ latex }));
      } else if (latex !== undefined) {
        current.push(schema.text(`$${latex}$`));
      } else {
        current.push(schema.text(markerText(token.id)));
      }
      return;
    }

    const originalIndex = matched.get(index);
    const source = originalIndex === undefined ? null : original[originalIndex]?.token ?? null;
    const marks = source && source.kind === 'text' ? [...source.marks] : [];
    current.push(schema.text(token.text, marks));
  });

  paragraphs.push(current);

  return paragraphs.map(mergeAdjacentText);
}

/** Junta nós de texto vizinhos com as mesmas marcas; mantém átomos intactos. */
function mergeAdjacentText(nodes: PMNode[]): PMNode[] {
  const merged: PMNode[] = [];
  for (const node of nodes) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.isText &&
      node.isText &&
      last.text !== undefined &&
      node.text !== undefined &&
      sameMarks(last.marks, node.marks)
    ) {
      merged[merged.length - 1] = last.type.schema.text(`${last.text}${node.text}`, [
        ...last.marks,
      ]);
    } else {
      merged.push(node);
    }
  }
  return merged;
}
