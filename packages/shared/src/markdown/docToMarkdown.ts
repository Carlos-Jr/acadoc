/**
 * Conversão do JSON do editor (TipTap) para Markdown no dialeto do Pandoc.
 *
 * O conversor é puro: não lê arquivos nem chama processos. As imagens são
 * referenciadas por `images/<arquivo>`, caminho relativo ao diretório de
 * compilação; quem copia os arquivos é o compilador.
 */
import { DOCUMENT_TERMS, type DocumentTerms } from '../defaults.js';
import { formattedReference, type NumberedItem } from '../numbering.js';
import { narrativeAuthorNames } from '../bibtex/format.js';
import type {
  Acronym,
  BibEntryInput,
  CitationStyle,
  ChapterContent,
  DocMark,
  DocNode,
  DocumentLanguage,
  ImageAsset,
} from '../types.js';

export type LabelKind = 'figure' | 'table' | 'chart' | 'equation' | 'section' | 'appendix' | 'annex';

/**
 * Estado compartilhado da expansão de siglas.
 *
 * O compilador reaproveita o mesmo estado entre os capítulos para que a
 * primeira ocorrência de cada sigla, na ordem de compilação, traga a forma
 * por extenso.
 */
export interface AcronymState {
  seen: Set<string>;
}

/** Formato de saída: LaTeX (PDF) ou Markdown neutro (exportação). */
export type MarkdownTarget = 'latex' | 'markdown';

export interface MarkdownContext {
  images: ImageAsset[];
  /** Labels existentes no documento, para resolver referências cruzadas. */
  labelKinds: Map<string, LabelKind>;
  /**
   * Numeração do projeto por rótulo, usada na exportação (DOCX/ZIP) para
   * escrever a referência com o mesmo número exibido no editor.
   */
  numbering?: Map<string, NumberedItem>;
  /** Siglas do projeto (chave e forma por extenso). */
  acronyms?: Acronym[];
  /** Estado da expansão de siglas; compartilhado entre os capítulos. */
  acronymState?: AcronymState;
  /** Idioma do documento; padrão pt-BR. */
  language?: DocumentLanguage;
  /** Estilo de citação; nos numéricos a forma narrativa escreve os autores antes do número. */
  citationStyle?: CitationStyle;
  /** Bibliografia do projeto (necessária para os nomes na citação narrativa numérica). */
  bibEntries?: BibEntryInput[];
  /**
   * `latex` gera atributos de fonte e comandos que o template do PDF entende;
   * `markdown` gera Markdown neutro para docx/zip.
   */
  target?: MarkdownTarget;
}

interface RenderOptions {
  table?: boolean;
}

/**
 * Deixa o nome do arquivo seguro para uso dentro de `images/`.
 *
 * Remove diretórios, acentos e caracteres que não sejam letras, dígitos,
 * ponto, hífen ou sublinhado. O resultado nunca contém `..` como caminho.
 */
export function safeImageFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const clean = base
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  return clean || 'imagem';
}

/**
 * Escapa caracteres especiais do Markdown.
 *
 * `#` só é escapado no início de uma linha; `|` só dentro de tabelas.
 */
export function escapeMarkdownText(text: string, options: RenderOptions = {}): string {
  let out = text.replace(/([\\`*_\[\]$@<~^])/g, '\\$1');

  out = out.replace(/(^|\n)(#+)/g, (_match, prefix: string, hashes: string) => {
    return `${prefix}${hashes.replace(/#/g, '\\#')}`;
  });

  if (options.table) {
    out = out.replace(/\|/g, '\\|');
  }

  return out;
}

/** Coleta os labels declarados em todos os capítulos. */
export function collectLabels(chapters: ChapterContent[]): Map<string, LabelKind> {
  const labels = new Map<string, LabelKind>();

  const visit = (node: DocNode): void => {
    if (node.type === 'hint') return;

    const rawLabel = node.attrs?.label;
    if (typeof rawLabel === 'string') {
      const label = rawLabel.trim();
      if (label && !labels.has(label)) {
        if (node.type === 'figure') labels.set(label, 'figure');
        else if (node.type === 'table') labels.set(label, node.attrs?.variant === 'chart' ? 'chart' : 'table');
        else if (node.type === 'mathBlock') labels.set(label, 'equation');
        else if (node.type === 'heading') labels.set(label, 'section');
      }
    }

    for (const child of node.content ?? []) visit(child);
  };

  for (const chapter of chapters) visit(chapter);
  return labels;
}

/** Converte um documento de capítulo inteiro em Markdown. */
export function docToMarkdown(doc: ChapterContent, ctx: MarkdownContext): string {
  return renderBlocks(doc.content ?? [], ctx).trim();
}

// ---------------------------------------------------------------------------
// Blocos
// ---------------------------------------------------------------------------

function renderBlocks(nodes: DocNode[], ctx: MarkdownContext): string {
  return nodes
    .map((node) => renderBlock(node, ctx))
    .filter((block) => block.length > 0)
    .join('\n\n');
}

function renderBlock(node: DocNode, ctx: MarkdownContext): string {
  switch (node.type) {
    case 'doc':
      return renderBlocks(node.content ?? [], ctx);

    case 'paragraph':
      return renderInlines(node.content ?? [], ctx);

    case 'heading':
      return renderHeading(node, ctx);

    case 'blockquote': {
      const inner = renderBlocks(node.content ?? [], ctx);
      return inner
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    }

    case 'codeBlock':
      return renderCodeBlock(node);

    case 'horizontalRule':
      return '---';

    case 'bulletList':
    case 'orderedList':
      return renderList(node, ctx);

    case 'listItem':
      return renderListItem(node, ctx, null);

    case 'table':
      return renderTable(node, ctx);

    case 'figure':
      return renderFigure(node, ctx);

    case 'mathBlock':
      return renderMathBlock(node, ctx);

    case 'hint':
      // Dica de escrita da estrutura guiada: nunca vai para o PDF nem para a exportação.
      return '';

    default:
      if (isInlineNode(node)) return renderInline(node, ctx, {});
      if (node.content?.length) {
        const hasBlockChildren = node.content.some((child) => isBlockNode(child));
        return hasBlockChildren
          ? renderBlocks(node.content, ctx)
          : renderInlines(node.content, ctx);
      }
      return node.text ? escapeMarkdownText(node.text) : '';
  }
}

function isInlineNode(node: DocNode): boolean {
  return INLINE_NODES.has(node.type);
}

const INLINE_NODES = new Set([
  'text', 'hardBreak', 'mathInline', 'citation', 'crossRef', 'footnote', 'acronym',
]);

function isBlockNode(node: DocNode): boolean {
  return BLOCK_NODES.has(node.type);
}

const BLOCK_NODES = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock', 'horizontalRule',
  'bulletList', 'orderedList', 'listItem', 'table', 'figure', 'mathBlock', 'hint',
]);

function headingLevel(node: DocNode): number {
  const raw = node.attrs?.level;
  const level = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(level)) return 1;
  return Math.min(6, Math.max(1, Math.trunc(level)));
}

function renderHeading(node: DocNode, ctx: MarkdownContext): string {
  const level = headingLevel(node);
  const text = renderInlines(node.content ?? [], ctx);
  const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
  const attribute = label ? ` {#${label}}` : '';
  return `${'#'.repeat(level)} ${text}${attribute}`.trimEnd();
}

function renderCodeBlock(node: DocNode): string {
  const raw = rawText(node).replace(/\s+$/, '');
  const language = typeof node.attrs?.language === 'string' ? node.attrs.language.trim() : '';
  const fence = raw.includes('```') ? '````' : '```';

  return `${fence}${language}\n${raw}\n${fence}`;
}

function rawText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  return (node.content ?? []).map(rawText).join('');
}

function renderList(node: DocNode, ctx: MarkdownContext): string {
  const ordered = node.type === 'orderedList';
  const rawStart = node.attrs?.start;
  const numericStart = typeof rawStart === 'number' ? rawStart : Number(rawStart);
  const start = ordered && Number.isFinite(numericStart) ? Math.trunc(numericStart) : 1;

  return (node.content ?? [])
    .filter((child) => child.type === 'listItem')
    .map((item, index) => renderListItem(item, ctx, ordered ? start + index : null))
    .join('\n');
}

function renderListItem(node: DocNode, ctx: MarkdownContext, number: number | null): string {
  const marker = number === null ? '- ' : `${number}. `;
  const indent = ' '.repeat(marker.length);
  const blocks = (node.content ?? []).map((child) => ({
    text: child.type === 'paragraph'
      ? renderInlines(child.content ?? [], ctx)
      : renderBlock(child, ctx),
    list: child.type === 'bulletList' || child.type === 'orderedList',
  }));

  let body = '';
  let first = true;
  for (const block of blocks) {
    if (!block.text) continue;
    if (first) {
      body = block.text;
      first = false;
    } else {
      body += block.list ? '\n' : '\n\n';
      body += block.text;
    }
  }

  if (!body) return marker.trimEnd();

  const lines = body.split('\n');
  return marker + lines
    .map((line, index) => (index === 0 ? line : line ? `${indent}${line}` : ''))
    .join('\n');
}

// ---------------------------------------------------------------------------
// Tabelas
// ---------------------------------------------------------------------------

function renderTable(node: DocNode, ctx: MarkdownContext): string {
  const rows = (node.content ?? []).filter((child) => child.type === 'tableRow');
  if (rows.length === 0) return '';

  const matrix = rows.map((row) =>
    (row.content ?? []).map((cell) => renderTableCell(cell, ctx)),
  );

  const columnCount = Math.max(1, ...matrix.map((row) => row.length));
  const padded = matrix.map((row) => {
    const copy = [...row];
    while (copy.length < columnCount) copy.push('');
    return copy;
  });

  const firstRow = rows[0];
  const firstIsHeader = (firstRow?.content ?? []).some((cell) => cell.type === 'tableHeader');
  const headerCells = firstIsHeader ? padded[0] ?? [] : Array.from({ length: columnCount }, () => '');
  const bodyRows = firstIsHeader ? padded.slice(1) : padded;

  const alignments = firstIsHeader
    ? (firstRow?.content ?? []).slice(0, columnCount).map(alignmentOf)
    : Array.from({ length: columnCount }, () => '---');

  const lines = [
    pipeRow(headerCells),
    pipeRow(alignments),
    ...bodyRows.map((row) => pipeRow(row)),
  ];

  const caption = typeof node.attrs?.caption === 'string' ? node.attrs.caption.trim() : '';
  const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
  if (caption || label) {
    const parts: string[] = [];
    if (caption) parts.push(escapeMarkdownText(caption.replace(/\s*\n\s*/g, ' ')));
    if (label) parts.push(`{#${label}}`);
    lines.push('', `: ${parts.join(' ')}`);
  }

  const table = lines.join('\n');
  const source = resolveSource(node.attrs?.source, ctx);

  if (ctx.target === 'latex') {
    // O atributo de fonte é lido pelo filtro Lua da compilação, que insere o
    // comando de fonte logo abaixo da tabela (dentro do float no IEEE). A classe
    // .quadro faz o filtro gerar o ambiente de quadro (bordas fechadas, lista própria).
    const chart = node.attrs?.variant === 'chart' ? '.quadro ' : '';
    return `::: {${chart}source="${attributeValue(source)}"}\n\n${table}\n\n:::`;
  }

  return `${table}\n\n${termsFor(ctx).source}: ${escapeMarkdownText(source)}`;
}

function renderTableCell(cell: DocNode, ctx: MarkdownContext): string {
  const text = (cell.content ?? [])
    .map((child) => {
      if (child.type === 'paragraph') {
        return renderInlines(child.content ?? [], ctx, { table: true });
      }
      return renderBlock(child, ctx).replace(/\n+/g, ' ');
    })
    .filter((part) => part.length > 0)
    .join(' ');

  return text.replace(/[ \t]*\n[ \t]*/g, '<br>').trim();
}

function pipeRow(cells: string[]): string {
  return `| ${cells.join(' | ')} |`;
}

function alignmentOf(cell: DocNode): string {
  const align = cell.attrs?.textAlign;
  if (align === 'center') return ':---:';
  if (align === 'right') return '---:';
  if (align === 'left') return ':---';
  return '---';
}

// ---------------------------------------------------------------------------
// Figuras, equações e referências
// ---------------------------------------------------------------------------

function renderFigure(node: DocNode, ctx: MarkdownContext): string {
  const attrs = node.attrs ?? {};
  const imageId = typeof attrs.imageId === 'string' ? attrs.imageId : '';
  const image = ctx.images.find((candidate) => candidate.id === imageId);
  const filename = safeImageFilename(image?.filename ?? imageId);
  const caption = typeof attrs.caption === 'string' ? attrs.caption.trim() : '';
  const label = typeof attrs.label === 'string' ? attrs.label.trim() : '';

  const rawWidth = attrs.width;
  const widthValue = typeof rawWidth === 'number'
    ? rawWidth
    : rawWidth === undefined || rawWidth === null
      ? Number.NaN
      : Number(String(rawWidth).replace('%', ''));
  const width = Number.isFinite(widthValue)
    ? Math.min(100, Math.max(10, Math.round(widthValue)))
    : 80;

  const alt = escapeMarkdownText(caption.replace(/\s*\n\s*/g, ' '));
  const outputAttrs: string[] = [];
  if (label) outputAttrs.push(`#${label}`);
  outputAttrs.push(`width=${width}%`);

  const source = resolveSource(attrs.source, ctx);
  const imageMarkdown = `![${alt}](images/${filename}){${outputAttrs.join(' ')}}`;

  if (ctx.target === 'latex') {
    // A fonte viaja como atributo da imagem; o filtro Lua a transforma em
    // \fonte{} dentro do ambiente da figura.
    return `![${alt}](images/${filename}){${[...outputAttrs, `source="${attributeValue(source)}"`].join(' ')}}`;
  }

  return `${imageMarkdown}\n\n${termsFor(ctx).source}: ${escapeMarkdownText(source)}`;
}

function renderMathBlock(node: DocNode, ctx: MarkdownContext): string {
  const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
  const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';

  if (label && ctx.target !== 'markdown') {
    return [
      '```{=latex}',
      `\\begin{equation}\\label{${label}}`,
      latex,
      '\\end{equation}',
      '```',
    ].join('\n');
  }

  if (label) {
    // Exportação: a equação continua em Markdown, com o label como atributo.
    return `$$\n${latex}\n$$ {#${label}}`;
  }

  return latex.includes('\n') ? `$$\n${latex}\n$$` : `$$${latex}$$`;
}

function renderCitation(node: DocNode, ctx: MarkdownContext): string {
  const attrs = node.attrs ?? {};
  const keys = Array.isArray(attrs.keys)
    ? attrs.keys.filter((key): key is string => typeof key === 'string' && key.trim().length > 0)
    : [];

  if (keys.length === 0) return '';

  const locator = typeof attrs.locator === 'string' ? attrs.locator.trim() : '';
  const mode = attrs.mode === 'narrative' ? 'narrative' : 'parenthetical';

  const numeric = ctx.citationStyle === 'abnt-numeric' || ctx.citationStyle === 'ieee';
  if (mode === 'narrative' && numeric) {
    // O CSL numérico imprime só o número; a ABNT pede "Segundo Silva (1)".
    const conjunction = (ctx.language ?? 'pt-BR') === 'en' ? 'and' : 'e';
    const names = keys
      .map((key) => ctx.bibEntries?.find((entry) => entry.key === key))
      .map((entry, index) => (entry ? narrativeAuthorNames(entry, conjunction) : keys[index]!))
      .join('; ');
    const base = keys.map((key) => `@${key}`).join('; ');
    return `${escapeMarkdownText(names)} [${base}${locator ? `, ${locator}` : ''}]`;
  }

  if (mode === 'narrative') {
    const first = keys[0]!;
    const rest = keys.slice(1);
    let out = `@${first}`;
    if (rest.length > 0) out += ` [${rest.map((key) => `@${key}`).join('; ')}]`;
    if (locator) out += ` [${locator}]`;
    return out;
  }

  const base = keys.map((key) => `@${key}`).join('; ');
  return `[${base}${locator ? `, ${locator}` : ''}]`;
}

function renderCrossRef(node: DocNode, ctx: MarkdownContext): string {
  const target = typeof node.attrs?.target === 'string' ? node.attrs.target.trim() : '';
  if (!target) return '??';

  const terms = termsFor(ctx);
  const format = node.attrs?.format === 'number-title' ? 'number-title' : 'number';

  if (ctx.target === 'markdown') {
    // Exportação: o número é escrito por extenso, com a mesma numeração do
    // editor (o DOCX/ZIP não tem \ref nem numeração automática).
    const item = findNumberedItem(ctx.numbering, target);
    return item ? escapeMarkdownText(formattedReference(item, format, terms)) : '??';
  }

  const kind = ctx.labelKinds.get(target);
  if (!kind) return '??';

  const reference = `\`\\ref{${target}}\`{=latex}`;
  const withTitle = `\`\\nameref{${target}}\`{=latex}`;

  if (kind === 'figure') return `${terms.figure} ${reference}`;
  if (kind === 'table') return `${terms.table} ${reference}`;
  if (kind === 'chart') return `${terms.chart} ${reference}`;
  if (kind === 'equation') return `${terms.equation} (${reference})`;

  const prefix = kind === 'appendix'
    ? terms.appendix
    : kind === 'annex'
      ? terms.annex
      : terms.section;

  if (format === 'number-title') return `${prefix} ${reference} – ${withTitle}`;
  return `${prefix} ${reference}`;
}

/** Procura o alvo da referência tolerando diferenças de caixa. */
function findNumberedItem(
  numbering: Map<string, NumberedItem> | undefined,
  target: string,
): NumberedItem | null {
  if (!numbering) return null;
  const direct = numbering.get(target);
  if (direct) return direct;
  const lower = target.toLowerCase();
  for (const [label, item] of numbering) {
    if (label.toLowerCase() === lower) return item;
  }
  return null;
}

function renderFootnote(node: DocNode): string {
  const text = typeof node.attrs?.text === 'string'
    ? node.attrs.text.replace(/\s+/g, ' ').trim()
    : '';
  if (!text) return '';
  return `^[${escapeMarkdownText(text)}]`;
}

function renderAcronym(node: DocNode, ctx: MarkdownContext): string {
  const key = typeof node.attrs?.key === 'string' ? node.attrs.key.trim() : '';
  if (!key) return '';

  const acronyms = ctx.acronyms ?? [];
  const acronym = acronyms.find((candidate) => candidate.key === key);
  if (!acronym) return escapeMarkdownText(key);

  const state = ctx.acronymState ?? (ctx.acronymState = { seen: new Set<string>() });
  const alreadyUsed = state.seen.has(acronym.key);
  state.seen.add(acronym.key);

  if (alreadyUsed) return escapeMarkdownText(acronym.key);

  const long = acronym.long.replace(/\s+/g, ' ').trim();
  if (!long) return escapeMarkdownText(acronym.key);
  return `${escapeMarkdownText(long)} (${escapeMarkdownText(acronym.key)})`;
}

// ---------------------------------------------------------------------------
// Conteúdo inline
// ---------------------------------------------------------------------------

function renderInlines(nodes: DocNode[], ctx: MarkdownContext, options: RenderOptions = {}): string {
  return nodes.map((node) => renderInline(node, ctx, options)).join('');
}

function renderInline(node: DocNode, ctx: MarkdownContext, options: RenderOptions): string {
  switch (node.type) {
    case 'text':
      return renderText(node, options);

    case 'hardBreak':
      return '  \n';

    case 'mathInline': {
      const latex = typeof node.attrs?.latex === 'string' ? node.attrs.latex : '';
      return `$${latex}$`;
    }

    case 'citation':
      return renderCitation(node, ctx);

    case 'crossRef':
      return renderCrossRef(node, ctx);

    case 'footnote':
      return renderFootnote(node);

    case 'acronym':
      return renderAcronym(node, ctx);

    case 'figure':
      return renderFigure(node, ctx);

    case 'mathBlock':
      return renderMathBlock(node, ctx);

    case 'hint':
      return '';

    default:
      if (node.content?.length) return renderInlines(node.content, ctx, options);
      return node.text ? escapeMarkdownText(node.text, options) : '';
  }
}

function renderText(node: DocNode, options: RenderOptions): string {
  const raw = node.text ?? '';
  if (!raw) return '';

  const marks = node.marks ?? [];
  if (marks.some((mark) => mark.type === 'code')) return renderCodeSpan(raw);

  let out = escapeMarkdownText(raw, options);
  if (!out) return '';

  const present = new Set(marks.map((mark) => mark.type));

  if (present.has('superscript')) out = `^${out}^`;
  if (present.has('subscript')) out = `~${out}~`;
  if (present.has('strike')) out = `~~${out}~~`;
  if (present.has('italic')) out = `*${out}*`;
  if (present.has('bold')) out = `**${out}**`;
  if (present.has('underline')) out = `[${out}]{.underline}`;
  if (present.has('highlight')) out = `[${out}]{.mark}`;
  if (present.has('link')) {
    const href = linkHref(marks);
    if (href) out = `[${out}](${formatUrl(href)})`;
  }

  return out;
}

function linkHref(marks: DocMark[]): string {
  const link = marks.find((mark) => mark.type === 'link');
  const href = link?.attrs?.href;
  return typeof href === 'string' ? href.trim() : '';
}

function formatUrl(url: string): string {
  if (/[\s()<>]/.test(url)) return `<${url.replace(/>/g, '%3E')}>`;
  return url;
}

function renderCodeSpan(text: string): string {
  const longestRun = Math.max(0, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length));
  const fence = '`'.repeat(longestRun + 1);
  const needsPadding = text.startsWith('`') || text.endsWith('`');
  const padded = needsPadding ? ` ${text} ` : text;
  return `${fence}${padded}${fence}`;
}

function termsFor(ctx: MarkdownContext): DocumentTerms {
  return DOCUMENT_TERMS[ctx.language ?? 'pt-BR'];
}

/** Texto da fonte de figura/tabela; usa o padrão do idioma e garante o ponto final. */
function resolveSource(raw: unknown, ctx: MarkdownContext): string {
  const value = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '';
  const source = value || termsFor(ctx).defaultSource;
  return /[.!?]$/.test(source) ? source : `${source}.`;
}

/** Serializa um valor de atributo do Pandoc entre aspas duplas. */
function attributeValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}
