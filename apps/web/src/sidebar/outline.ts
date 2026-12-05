/**
 * Estrutura (outline) do capítulo aberto: títulos com numeração global.
 *
 * A numeração de capítulos segue a ordem dos capítulos incluídos: capítulos
 * são numerados 1, 2, 3…; apêndices e anexos recebem letras (Apêndice A,
 * Anexo A). As subseções herdam o prefixo (3, 3.1, 3.1.1).
 */
import type { ChapterContent, ChapterKind, ChapterSummary, DocNode } from '@editmytex/shared';
import { t } from '@editmytex/shared';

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
        label: t('Capítulo {chapterCount}', { chapterCount }),
      });
      continue;
    }

    if (chapter.kind === 'appendix') {
      const value = letter(appendixCount);
      appendixCount += 1;
      result.set(chapter.id, {
        prefix: value,
        kind: chapter.kind,
        label: t('Apêndice {value}', { value }),
      });
      continue;
    }

    const value = letter(annexCount);
    annexCount += 1;
    result.set(chapter.id, { prefix: value, kind: chapter.kind, label: t('Anexo {value}', { value }) });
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


