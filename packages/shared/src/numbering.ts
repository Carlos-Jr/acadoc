/**
 * Numeração automática de figuras, tabelas, equações e seções.
 *
 * Código puro (sem navegador nem servidor): é usado pelo editor, para exibir os
 * chips e as referências cruzadas, e pelo servidor, para escrever as mesmas
 * referências por extenso na exportação em DOCX/ZIP.
 *
 * A numeração é contínua em todo o projeto e segue a ordem dos capítulos
 * incluídos no PDF. Figuras, tabelas e equações em destaque são numeradas
 * sempre (ABNT); o rótulo só é necessário para citar o elemento numa
 * referência cruzada.
 *
 * Seções: capítulos (`kind` 'chapter') numerados 1, 2, 3…; subseções 3.1,
 * 3.1.1…; apêndices "Apêndice A" e anexos "Anexo A" (cada um em ordem própria).
 * Capítulos excluídos do PDF não consomem numeração.
 */
import { DOCUMENT_TERMS, type DocumentTerms } from './defaults.js';
import type { ChapterKind, DocNode } from './types.js';

/** Tipo de um elemento que pode ser referenciado (figura, tabela ou equação). */
export type ReferenceKind = 'figure' | 'table' | 'chart' | 'equation';

/** Tabelas com variant 'chart' são quadros (numeração e lista próprias). */
export function isChart(attrs: Record<string, unknown> | null | undefined): boolean {
  return attrs?.variant === 'chart';
}

/** Tipo de uma seção numerada (capítulo, apêndice ou anexo). */
export type SectionKind = 'section' | 'appendix' | 'annex';

/** Qualquer alvo de referência cruzada. */
export type NumberedKind = ReferenceKind | SectionKind;

export interface NumberedItem {
  kind: NumberedKind;
  label: string;
  /** Posição na sequência do tipo (1, 2, 3…). */
  number: number;
  /** Texto do número ("3.2", "A"); ausente usa `number`. */
  numberText?: string;
  /** Legenda (figuras e tabelas) usada como contexto nos menus. */
  caption?: string;
  /** Fórmula da equação (LaTeX), para mostrar nos menus de referência. */
  latex?: string;
  /** Imagem da figura, para a miniatura nos menus de referência. */
  imageId?: string;
  /** Título da seção (usado no formato "número e título"). */
  title?: string;
  /** Nível do título (1 = capítulo, 2 = subseção…). */
  level?: number;
  chapterId?: string;
  chapterTitle?: string;
}

export interface Numbering {
  figures: NumberedItem[];
  tables: NumberedItem[];
  charts: NumberedItem[];
  equations: NumberedItem[];
  /** Seções em ordem de documento (com ou sem rótulo). */
  sections: NumberedItem[];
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
  chart: number;
  equation: number;
}

/** Capítulo na ordem de leitura do projeto. */
export interface ProjectChapterPart {
  chapterId: string;
  chapterTitle?: string;
  content: DocNode;
  included: boolean;
  /** Tipo da seção; padrão 'chapter'. */
  kind?: ChapterKind;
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
  charts: [],
  equations: [],
  sections: [],
  byLabel: new Map(),
};

export const EMPTY_PROJECT_INDEX: ProjectIndex = {
  numbering: EMPTY_NUMBERING,
  offsets: new Map(),
  citationNumbers: new Map(),
};

const EMPTY_COUNTS: ChapterCounts = { figure: 0, table: 0, chart: 0, equation: 0 };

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
  let chartCount = 0;
  let equationCount = 0;
  const figures: NumberedItem[] = [];
  const tables: NumberedItem[] = [];
  const charts: NumberedItem[] = [];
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
    if (kind === 'equation' && typeof entry.attrs?.latex === 'string' && entry.attrs.latex.trim()) {
      item.latex = entry.attrs.latex.trim();
    }
    if (kind === 'figure' && typeof entry.attrs?.imageId === 'string' && entry.attrs.imageId) {
      item.imageId = entry.attrs.imageId;
    }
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
    if (entry.type === 'table' && isChart(entry.attrs)) {
      chartCount += 1;
      if (!labelOf(entry.attrs)) continue;
      const item = build('chart', chartCount, entry);
      charts.push(item);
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
      equationCount += 1;
      if (!labelOf(entry.attrs)) continue;
      const item = build('equation', equationCount, entry);
      equations.push(item);
      if (!byLabel.has(item.label)) byLabel.set(item.label, item);
    }
  }

  return { figures, tables, charts, equations, sections: [], byLabel };
}

export function computeNumberingFromDoc(doc: DocNode): Numbering {
  const numbering = computeNumbering(walkDoc(doc));
  return withSections(numbering, [
    { chapterId: '', chapterTitle: '', included: true, kind: 'chapter', content: doc },
  ]);
}

/**
 * Acrescenta as seções ao índice de figuras/tabelas/equações.
 *
 * `parts` deve vir na ordem de leitura do projeto (os excluídos são ignorados).
 */
export function withSections(numbering: Numbering, parts: ProjectChapterPart[]): Numbering {
  const sections = computeSections(parts);
  const byLabel = new Map(numbering.byLabel);
  for (const section of sections) {
    if (section.label && !byLabel.has(section.label)) byLabel.set(section.label, section);
  }
  return { ...numbering, sections, byLabel };
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function letterFor(index: number): string {
  const letter = LETTERS[index % LETTERS.length] ?? 'A';
  const cycle = Math.floor(index / LETTERS.length);
  return cycle === 0 ? letter : `${letter}${cycle + 1}`;
}

export interface HeadingEntry {
  level: number;
  label: string;
  text: string;
}

function nodeText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(nodeText).join('');
}

/** Títulos do documento, na ordem em que aparecem. */
export function collectHeadings(doc: DocNode): HeadingEntry[] {
  const headings: HeadingEntry[] = [];
  const visit = (node: DocNode) => {
    if (node.type === 'heading') {
      const raw = Number(node.attrs?.level ?? 1);
      const level = Number.isFinite(raw) ? Math.min(6, Math.max(1, Math.trunc(raw))) : 1;
      const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
      headings.push({ level, label, text: nodeText(node).replace(/\s+/g, ' ').trim() });
    }
    node.content?.forEach(visit);
  };
  visit(doc);
  return headings;
}

/** Calcula os números de seção de todos os capítulos incluídos. */
export function computeSections(parts: ProjectChapterPart[]): NumberedItem[] {
  const sections: NumberedItem[] = [];
  let chapterCount = 0;
  const appendixCounts: Record<'appendix' | 'annex', number> = { appendix: 0, annex: 0 };

  for (const part of parts) {
    if (!part.included) continue;
    const chapterKind = part.kind ?? 'chapter';
    let chapterNumber: string;
    let sectionKind: SectionKind;
    if (chapterKind === 'chapter') {
      chapterCount += 1;
      chapterNumber = String(chapterCount);
      sectionKind = 'section';
    } else {
      appendixCounts[chapterKind] += 1;
      chapterNumber = letterFor(appendixCounts[chapterKind] - 1);
      sectionKind = chapterKind;
    }

    const levels: number[] = [];
    for (const heading of collectHeadings(part.content)) {
      let numberText: string;
      if (heading.level <= 1) {
        levels.length = 0;
        numberText = chapterNumber;
      } else {
        levels[heading.level] = (levels[heading.level] ?? 0) + 1;
        for (let deeper = heading.level + 1; deeper <= 6; deeper += 1) levels[deeper] = 0;
        const path: number[] = [];
        for (let level = 2; level <= heading.level; level += 1) {
          const value = levels[level] ?? 0;
          if (value > 0 || path.length > 0) path.push(value);
        }
        numberText = [chapterNumber, ...path].join('.');
      }

      const title = heading.text || (heading.level <= 1 ? part.chapterTitle ?? '' : '');
      sections.push({
        kind: sectionKind,
        label: heading.label,
        number: sections.length + 1,
        numberText,
        level: heading.level,
        title,
        chapterId: part.chapterId,
        chapterTitle: part.chapterTitle,
      });
    }
  }

  return sections;
}

/**
 * Calcula os números do projeto inteiro, na ordem dos capítulos incluídos.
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
      else if (entry.type === 'table' && isChart(entry.attrs)) local.chart += 1;
      else if (entry.type === 'table') local.table += 1;
      else if (entry.type === 'mathBlock') local.equation += 1;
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
      chart: totals.chart + local.chart,
      equation: totals.equation + local.equation,
    };
  }

  return {
    numbering: withSections(computeNumbering(entries), parts),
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

export type CrossRefFormat = 'number' | 'number-title';

/** Prefixo textual de um alvo ("Figura", "Seção", "Apêndice", "Anexo"). */
function kindPrefix(kind: NumberedKind, terms: DocumentTerms): string {
  if (kind === 'figure') return terms.figure;
  if (kind === 'table') return terms.table;
  if (kind === 'chart') return terms.chart;
  if (kind === 'equation') return terms.equation;
  if (kind === 'appendix') return terms.appendix;
  if (kind === 'annex') return terms.annex;
  return terms.section;
}

function numberLabel(item: NumberedItem): string {
  return item.numberText ?? String(item.number);
}

export function referenceText(
  item: NumberedItem,
  terms: DocumentTerms = DOCUMENT_TERMS['pt-BR'],
): string {
  const number = numberLabel(item);
  if (item.kind === 'equation') return `${terms.equation} (${number})`;
  return `${kindPrefix(item.kind, terms)} ${number}`;
}

/**
 * Texto da referência cruzada conforme o formato escolhido.
 *
 * Figura, tabela e equação sempre usam número; seções podem incluir o título
 * atual ("Seção 3.2 – Metodologia").
 */
export function formattedReference(
  item: NumberedItem,
  format: CrossRefFormat = 'number',
  terms: DocumentTerms = DOCUMENT_TERMS['pt-BR'],
): string {
  const base = referenceText(item, terms);
  if (format !== 'number-title') return base;
  if (item.kind === 'figure' || item.kind === 'table' || item.kind === 'chart' || item.kind === 'equation') return base;
  const title = item.title?.trim();
  return title ? `${base} – ${title}` : base;
}

/** Texto curto com o número e um trecho da legenda, usado nos menus. */
export function referenceSnippet(
  item: NumberedItem,
  limit = 60,
  terms: DocumentTerms = DOCUMENT_TERMS['pt-BR'],
): string {
  const text = referenceText(item, terms);
  const detail = (item.kind === 'figure' || item.kind === 'table' || item.kind === 'chart' || item.kind === 'equation'
    ? item.caption
    : item.title
  )?.trim();
  if (!detail) return text;

  const short = detail.length > limit ? `${detail.slice(0, limit - 1).trimEnd()}…` : detail;
  return `${text} — ${short}`;
}

export function kindLabel(
  kind: NumberedKind,
  terms: DocumentTerms = DOCUMENT_TERMS['pt-BR'],
): string {
  return kindPrefix(kind, terms);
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
  return [...numbering.figures, ...numbering.tables, ...(numbering.charts ?? []), ...numbering.equations];
}

/** Alvos de referência incluindo seções (usado pelo seletor do editor). */
export function referenceTargetsWithSections(numbering: Numbering): NumberedItem[] {
  return [...referenceTargets(numbering), ...numbering.sections.filter((item) => item.label)];
}

export function numberingFromEntries(entries: NumberingEntry[]): Numbering {
  if (entries.length === 0) return EMPTY_NUMBERING;
  return computeNumbering(entries);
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

/**
 * Índice de rótulos do projeto inteiro (figuras, tabelas, equações e seções),
 * para resolver referências cruzadas fora do editor.
 *
 * `parts` deve vir na ordem de leitura do PDF (a mesma usada pela compilação).
 */
export function projectNumbering(parts: ProjectChapterPart[]): Numbering {
  const entries: NumberingEntry[] = [];
  for (const part of parts) {
    if (!part.included) continue;
    for (const entry of walkDoc(part.content)) {
      entries.push({
        ...entry,
        chapterId: part.chapterId,
        chapterTitle: part.chapterTitle,
      });
    }
  }
  return withSections(computeNumbering(entries), parts);
}
