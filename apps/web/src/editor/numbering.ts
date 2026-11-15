/**
 * Numeração automática de figuras, tabelas, equações e seções.
 *
 * Toda a regra (contínua no projeto, capítulos 1, 2, 3…, apêndices "A", anexos
 * "A") vem de `@acadoc/shared`, para que o editor e a exportação em DOCX/ZIP
 * mostrem exatamente os mesmos números. Aqui ficam apenas os utilitários que
 * dependem do documento vivo do ProseMirror.
 */
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  computeNumbering,
  type Numbering,
  type NumberingEntry,
} from '@acadoc/shared';

export {
  EMPTY_NUMBERING,
  EMPTY_PROJECT_INDEX,
  chapterOffset,
  collectHeadings,
  computeNumbering,
  computeNumberingFromDoc,
  computeProjectIndex,
  computeSections,
  findReference,
  formattedReference,
  globalNumber,
  kindLabel,
  numberingFromEntries,
  projectNumbering,
  referenceSnippet,
  referenceTargets,
  referenceTargetsWithSections,
  referenceText,
  walkDoc,
  withSections,
} from '@acadoc/shared';

export type {
  ChapterCounts,
  CrossRefFormat,
  HeadingEntry,
  NumberedItem,
  NumberedKind,
  Numbering,
  NumberingEntry,
  ProjectChapterPart,
  ProjectIndex,
  ReferenceKind,
  SectionKind,
} from '@acadoc/shared';

/** Versão para o documento ProseMirror vivo (sem converter para JSON). */
export function computeNumberingFromEditorDoc(doc: ProseMirrorNode): Numbering {
  const entries: NumberingEntry[] = [];
  doc.descendants((node) => {
    entries.push({ type: node.type.name, attrs: node.attrs as Record<string, unknown> });
    return true;
  });
  return computeNumbering(entries);
}

function labelOf(attrs: Record<string, unknown> | null | undefined): string {
  const label = attrs?.label;
  return typeof label === 'string' ? label.trim() : '';
}

/** Número do nó na posição informada (figuras e tabelas sempre; equações com rótulo). */
export function nodeNumberAtPosition(
  doc: ProseMirrorNode,
  position: number,
  type: 'figure' | 'table' | 'mathBlock',
): number | null {
  let count = 0;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name !== type) return true;
    if (type === 'mathBlock' && !labelOf(node.attrs as Record<string, unknown>)) return false;
    count += 1;
    if (pos === position) found = count;
    return true;
  });
  return found;
}

/** Número (1, 2, 3…) da nota de rodapé na posição informada. */
export function footnoteNumberAt(doc: ProseMirrorNode, position: number): number | null {
  let count = 0;
  let found: number | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name !== 'footnote') return true;
    count += 1;
    if (pos === position) found = count;
    return true;
  });
  return found;
}

/** A sigla na posição é a primeira ocorrência dela no documento? */
export function isFirstAcronymOccurrence(
  doc: ProseMirrorNode,
  position: number,
  key: string,
): boolean {
  if (!key) return false;
  let first: number | null = null;
  doc.descendants((node, pos) => {
    // A primeira ocorrência já foi encontrada: não deixa as seguintes sobrescreverem.
    if (first !== null) return false;
    if (node.type.name === 'acronym' && node.attrs.key === key) {
      first = pos;
      return false;
    }
    return true;
  });
  return first === position;
}
