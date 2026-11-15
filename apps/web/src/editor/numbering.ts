/**
 * Numeração automática de figuras, tabelas e equações.
 *
 * A numeração é contínua em todo o projeto e segue a ordem dos capítulos
 * incluídos no PDF. Figuras e tabelas são numeradas sempre; equações só recebem
 * número quando têm rótulo (equações sem rótulo são apenas exibidas, sem
 * numeração — igual ao LaTeX).
 */
import type { DocNode } from '@acadoc/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { ReferenceKind } from '../lib/labels';

export interface NumberedItem {
  kind: ReferenceKind;
  label: string;
  number: number;
  /** Legenda (figuras e tabelas) usada como contexto nos menus. */
  caption?: string;
  chapterId?: string;
  chapterTitle?: string;
}

export interface Numbering {
  figures: NumberedItem[];
  tables: NumberedItem[];
  equations: NumberedItem[];
  byLabel: Map<string, NumberedItem>;
}

export interface NumberingEntry {
  type: string;
  attrs?: Record<string, unknown> | null;
  chapterId?: string;
  chapterTitle?: string;
}

/** Quantidade de elementos numerados em um capítulo. */
export interface ChapterCounts {
  figure: number;
  table: number;
  equation: number;
}

/** Capítulo na ordem de leitura do projeto. */
export interface ProjectChapterPart {
  chapterId: string;
  chapterTitle?: string;
  content: DocNode;
  included: boolean;
}

/** Índice global do projeto, usado pelos chips, diálogos e menus. */
export interface ProjectIndex {
  numbering: Numbering;
  /** Quantidade de elementos numerados antes de cada capítulo incluído. */
  offsets: Map<string, ChapterCounts>;
  /** Número de cada chave pela ordem da primeira citação (estilo IEEE). */
  citationNumbers: Map<string, number>;
}

export const EMPTY_NUMBERING: Numbering = {
  figures: [],
  tables: [],
  equations: [],
  byLabel: new Map(),
};

export const EMPTY_PROJECT_INDEX: ProjectIndex = {
  numbering: EMPTY_NUMBERING,
  offsets: new Map(),
  citationNumbers: new Map(),
};

const EMPTY_COUNTS: ChapterCounts = { figure: 0, table: 0, equation: 0 };

function labelOf(attrs: Record<string, unknown> | null | undefined): string {
  const label = attrs?.label;
  return typeof label === 'string' ? label.trim() : '';
}

function captionOf(attrs: Record<string, unknown> | null | undefined): string {
  const caption = attrs?.caption;
  return typeof caption === 'string' ? caption.replace(/\s+/g, ' ').trim() : '';
}

/** Percorre o JSON do TipTap em ordem de documento. */
export function walkDoc(doc: DocNode): NumberingEntry[] {
  const entries: NumberingEntry[] = [];
  const visit = (node: DocNode) => {
    entries.push({ type: node.type, attrs: node.attrs ?? null });
    node.content?.forEach(visit);
  };
  visit(doc);
  return entries;
}

/** Calcula a numeração a partir de nós em ordem de documento. */
export function computeNumbering(entries: Iterable<NumberingEntry>): Numbering {
  let figureCount = 0;
  let tableCount = 0;
  let equationCount = 0;
  const figures: NumberedItem[] = [];
  const tables: NumberedItem[] = [];
  const equations: NumberedItem[] = [];
  const byLabel = new Map<string, NumberedItem>();

  const build = (
    kind: ReferenceKind,
    number: number,
    entry: NumberingEntry,
  ): NumberedItem => {
    const item: NumberedItem = { kind, label: labelOf(entry.attrs), number };
    const caption = captionOf(entry.attrs);
    if (caption) item.caption = caption;
    if (entry.chapterId) item.chapterId = entry.chapterId;
    if (entry.chapterTitle) item.chapterTitle = entry.chapterTitle;
    return item;
  };

  for (const entry of entries) {
    if (entry.type === 'figure') {
      figureCount += 1;
      if (!labelOf(entry.attrs)) continue;
      const item = build('figure', figureCount, entry);
      figures.push(item);
      if (!byLabel.has(item.label)) byLabel.set(item.label, item);
      continue;
    }
    if (entry.type === 'table') {
      tableCount += 1;
      if (!labelOf(entry.attrs)) continue;
      const item = build('table', tableCount, entry);
      tables.push(item);
      if (!byLabel.has(item.label)) byLabel.set(item.label, item);
      continue;
    }
    if (entry.type === 'mathBlock') {
      if (!labelOf(entry.attrs)) continue;
      equationCount += 1;
      const item = build('equation', equationCount, entry);
      equations.push(item);
      if (!byLabel.has(item.label)) byLabel.set(item.label, item);
    }
  }

  return { figures, tables, equations, byLabel };
}

export function computeNumberingFromDoc(doc: DocNode): Numbering {
  return computeNumbering(walkDoc(doc));
}

/** Versão para o documento ProseMirror vivo (sem converter para JSON). */
export function computeNumberingFromEditorDoc(doc: ProseMirrorNode): Numbering {
  const entries: NumberingEntry[] = [];
  doc.descendants((node) => {
    entries.push({ type: node.type.name, attrs: node.attrs as Record<string, unknown> });
    return true;
  });
  return computeNumbering(entries);
}

/**
 * Calcula os números do projeto inteiro, na ordem dos capítulos incluídos.
 *
 * O conteúdo do capítulo aberto pode ser o documento vivo do editor; os demais
 * vêm do cache das consultas.
 */
export function computeProjectIndex(parts: ProjectChapterPart[]): ProjectIndex {
  const entries: NumberingEntry[] = [];
  const offsets = new Map<string, ChapterCounts>();
  const citationNumbers = new Map<string, number>();
  let totals: ChapterCounts = { ...EMPTY_COUNTS };
  let citationCount = 0;

  for (const part of parts) {
    if (!part.included) continue;

    offsets.set(part.chapterId, { ...totals });
    const local: ChapterCounts = { ...EMPTY_COUNTS };

    for (const entry of walkDoc(part.content)) {
      if (entry.type === 'figure') local.figure += 1;
      else if (entry.type === 'table') local.table += 1;
      else if (entry.type === 'mathBlock' && labelOf(entry.attrs)) local.equation += 1;
      else if (entry.type === 'citation') collectCitationNumbers(entry.attrs, citationNumbers, () => {
        citationCount += 1;
        return citationCount;
      });

      entries.push({
        ...entry,
        chapterId: part.chapterId,
        chapterTitle: part.chapterTitle,
      });
    }

    totals = {
      figure: totals.figure + local.figure,
      table: totals.table + local.table,
      equation: totals.equation + local.equation,
    };
  }

  return {
    numbering: computeNumbering(entries),
    offsets,
    citationNumbers,
  };
}

function collectCitationNumbers(
  attrs: Record<string, unknown> | null | undefined,
  target: Map<string, number>,
  next: () => number,
): void {
  const keys = Array.isArray(attrs?.keys) ? attrs.keys : [];
  for (const key of keys) {
    if (typeof key !== 'string' || !key) continue;
    if (target.has(key)) continue;
    target.set(key, next());
  }
}

/** Quantidade de elementos numerados antes do capítulo; zeros quando fora do PDF. */
export function chapterOffset(
  offsets: Map<string, ChapterCounts>,
  chapterId: string | null | undefined,
): ChapterCounts {
  if (!chapterId) return EMPTY_COUNTS;
  return offsets.get(chapterId) ?? EMPTY_COUNTS;
}

export function referenceText(item: NumberedItem): string {
  if (item.kind === 'figure') return `Figura ${item.number}`;
  if (item.kind === 'table') return `Tabela ${item.number}`;
  return `Equação (${item.number})`;
}

/** Texto curto com o número e um trecho da legenda, usado nos menus. */
export function referenceSnippet(item: NumberedItem, limit = 60): string {
  const text = referenceText(item);
  const caption = item.caption?.trim();
  if (!caption) return text;

  const short = caption.length > limit ? `${caption.slice(0, limit - 1).trimEnd()}…` : caption;
  return `${text} — ${short}`;
}

export function kindLabel(kind: ReferenceKind): string {
  if (kind === 'figure') return 'Figura';
  if (kind === 'table') return 'Tabela';
  return 'Equação';
}

/** Busca um rótulo, tolerando espaços e diferenças de caixa. */
export function findReference(numbering: Numbering, target: string): NumberedItem | null {
  const trimmed = target.trim();
  const direct = numbering.byLabel.get(trimmed);
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  for (const [label, item] of numbering.byLabel) {
    if (label.toLowerCase() === lower) return item;
  }
  return null;
}

/** Todos os alvos válidos para o diálogo de referência cruzada. */
export function referenceTargets(numbering: Numbering): NumberedItem[] {
  return [...numbering.figures, ...numbering.tables, ...numbering.equations];
}

export function numberingFromEntries(entries: NumberingEntry[]): Numbering {
  if (entries.length === 0) return EMPTY_NUMBERING;
  return computeNumbering(entries);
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

/** Número global do nó: quantidade anterior no projeto + posição no capítulo. */
export function globalNumber(
  offsets: Map<string, ChapterCounts>,
  chapterId: string | null | undefined,
  kind: keyof ChapterCounts,
  localNumber: number | null,
): number | null {
  if (localNumber === null) return null;
  return chapterOffset(offsets, chapterId)[kind] + localNumber;
}
