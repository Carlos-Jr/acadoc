/**
 * Estrutura (outline) do capítulo aberto: títulos com numeração global e
 * figuras/tabelas/equações com o número que aparece no PDF.
 *
 * A numeração de capítulos segue a ordem dos capítulos incluídos: capítulos
 * são numerados 1, 2, 3…; apêndices e anexos recebem letras (Apêndice A,
 * Anexo A). As subseções herdam o prefixo (3, 3.1, 3.1.1).
 */
import type { ChapterContent, ChapterKind, ChapterSummary, DocNode } from '@acadoc/shared';
import type { ChapterCounts } from '../editor/numbering';

export interface ChapterNumbering {
  /** Prefixo curto: "3", "A"… (vazio quando o capítulo não entra no PDF). */
  prefix: string;
  kind: ChapterKind;
  /** Texto completo do tipo: "Capítulo 3", "Apêndice A". */
  label: string;
}

export interface OutlineHeading {
  level: number;
  text: string;
  number: string;
  label: string | null;
  /** Posição no documento ProseMirror (para rolar até o título). */
  pos: number;
}

export interface OutlineElement {
  kind: 'figure' | 'table' | 'chart' | 'equation';
  label: string;
  number: number;
  caption?: string;
  pos: number;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function letter(index: number): string {
  return LETTERS[index] ?? String(index + 1);
}

/** Prefixo de cada capítulo na ordem de leitura do PDF. */
export function computeChapterNumbers(
  chapters: ChapterSummary[],
): Map<string, ChapterNumbering> {
  const result = new Map<string, ChapterNumbering>();
  let chapterCount = 0;
  let appendixCount = 0;
  let annexCount = 0;

  for (const chapter of chapters) {
    if (!chapter.included) {
      result.set(chapter.id, { prefix: '', kind: chapter.kind, label: '' });
      continue;
    }

    if (chapter.kind === 'chapter') {
      chapterCount += 1;
      result.set(chapter.id, {
        prefix: String(chapterCount),
        kind: chapter.kind,
        label: `Capítulo ${chapterCount}`,
      });
      continue;
    }

    if (chapter.kind === 'appendix') {
      const value = letter(appendixCount);
      appendixCount += 1;
      result.set(chapter.id, {
        prefix: value,
        kind: chapter.kind,
        label: `Apêndice ${value}`,
      });
      continue;
    }

    const value = letter(annexCount);
    annexCount += 1;
    result.set(chapter.id, { prefix: value, kind: chapter.kind, label: `Anexo ${value}` });
  }

  return result;
}

/** Tamanho de um nó no documento ProseMirror (para calcular posições no JSON). */
export function nodeSize(node: DocNode): number {
  if (node.type === 'text') return (node.text ?? '').length;
  if (!node.content) return 1;
  return 2 + node.content.reduce((total, child) => total + nodeSize(child), 0);
}

function textOf(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(textOf).join('');
}

interface PositionedNode {
  node: DocNode;
  pos: number;
}

/** Nós de bloco com a posição em que começam no documento. */
export function positionedBlocks(content: DocNode): PositionedNode[] {
  const blocks: PositionedNode[] = [];
  let offset = 0;
  for (const child of content.content ?? []) {
    blocks.push({ node: child, pos: offset });
    offset += nodeSize(child);
  }
  return blocks;
}

function labelOf(node: DocNode): string | null {
  const label = node.attrs?.label;
  return typeof label === 'string' && label.trim() ? label.trim() : null;
}

/**
 * Títulos do capítulo com a numeração global.
 * O primeiro título de nível 1 recebe o prefixo do capítulo.
 */
export function buildOutline(
  content: ChapterContent | null | undefined,
  chapterPrefix: string,
): OutlineHeading[] {
  if (!content) return [];

  const counters = [0, 0, 0, 0, 0];
  const headings: OutlineHeading[] = [];

  for (const { node, pos } of positionedBlocks(content)) {
    const level = Number(node.attrs?.level ?? 0);
    if (node.type !== 'heading' || level < 1 || level > 4) continue;

    const text = textOf(node).replace(/\s+/g, ' ').trim();

    if (level === 1) {
      counters[2] = 0;
      counters[3] = 0;
      counters[4] = 0;
      headings.push({ level, text, number: chapterPrefix, label: labelOf(node), pos });
      continue;
    }

    counters[level] = (counters[level] ?? 0) + 1;
    for (let deeper = level + 1; deeper <= 4; deeper += 1) counters[deeper] = 0;

    const parts: string[] = chapterPrefix ? [chapterPrefix] : [];
    for (let current = 2; current <= level; current += 1) {
      parts.push(String(counters[current] ?? 0));
    }

    headings.push({
      level,
      text,
      number: parts.join('.'),
      label: labelOf(node),
      pos,
    });
  }

  return headings;
}

function captionOf(node: DocNode): string | undefined {
  const caption = node.attrs?.caption;
  if (typeof caption !== 'string') return undefined;
  const trimmed = caption.replace(/\s+/g, ' ').trim();
  return trimmed || undefined;
}

/**
 * Figuras, tabelas e equações do capítulo com o número global.
 * `offsets` vem do índice do projeto (quantidade antes do capítulo).
 */
export function buildOutlineElements(
  content: ChapterContent | null | undefined,
  offsets: ChapterCounts,
): OutlineElement[] {
  if (!content) return [];

  const elements: OutlineElement[] = [];
  let figures = offsets.figure;
  let tables = offsets.table;
  let charts = offsets.chart ?? 0;
  let equations = offsets.equation;

  const visit = (node: DocNode, pos: number): void => {
    if (node.type === 'figure') {
      figures += 1;
      const label = labelOf(node);
      if (label) {
        elements.push({
          kind: 'figure',
          label,
          number: figures,
          caption: captionOf(node),
          pos,
        });
      }
    } else if (node.type === 'table') {
      // Quadros (variant 'chart') têm numeração própria, separada das tabelas.
      const chart = node.attrs?.variant === 'chart';
      if (chart) charts += 1;
      else tables += 1;
      const label = labelOf(node);
      if (label) {
        elements.push({
          kind: chart ? 'chart' : 'table',
          label,
          number: chart ? charts : tables,
          caption: captionOf(node),
          pos,
        });
      }
    } else if (node.type === 'mathBlock' && labelOf(node)) {
      equations += 1;
      elements.push({
        kind: 'equation',
        label: labelOf(node) ?? '',
        number: equations,
        pos,
      });
    }

    let offset = pos + 1;
    for (const child of node.content ?? []) {
      visit(child, offset);
      offset += nodeSize(child);
    }
  };

  for (const { node, pos } of positionedBlocks(content)) {
    visit(node, pos);
  }

  return elements;
}
