/**
 * Conversão de trechos LaTeX (por exemplo, copiados do Overleaf) para o JSON
 * do editor.
 *
 * O usuário nunca vê LaTeX no editMytex: títulos, listas, tabelas, equações,
 * citações e referências cruzadas viram os nós normais do editor. Todo comando
 * LaTeX é consumido — o que sobra é sempre texto limpo.
 *
 * O conversor é puro (sem DOM, sem I/O) e nunca lança exceção: uma entrada
 * malformada degrada para parágrafos de texto simples.
 *
 * Decisões de conversão:
 * - Nenhum título colado vira nível 1: o nível 1 é o título do capítulo do
 *   editMytex. Os níveis são deslocados para que o mais alto do trecho vire nível
 *   2 (trecho só com `\section` → 2; com `\chapter` → 2, `\section` → 3…),
 *   limitados em 4. O asterisco das versões não numeradas não muda o nível.
 * - `figure` com `\includegraphics`: vira um nó `figure` sem imagem (ela não
 *   vem no texto colado), com legenda, rótulo `fig-…` e largura tirada de
 *   `width=0.6\linewidth` (60%). O usuário envia o arquivo no próprio nó. Um
 *   `\includegraphics` solto, fora de `figure`, também vira esse nó.
 * - Equações `align`/`gather`/`multline` são embrulhadas em `aligned`/
 *   `gathered`, que o KaTeX e o MathLive exibem.
 */
import { normalizeCodeLanguage } from '../code/languages.js';
import { slugLabel } from '../labels.js';
import type { DocMark, DocNode } from '../types.js';

export type LatexLabelKind = 'figure' | 'table' | 'equation' | 'section';

export interface LatexToDocOptions {
  /** Rótulos (`sec-…`, `fig-…`) já usados no projeto, para não repetir nenhum. */
  existingLabels?: Iterable<string>;
}

export interface LatexToDocResult {
  /** Documento pronto para `insertContent` (sempre `{ type: 'doc', content }`). */
  doc: DocNode;
}

// ---------------------------------------------------------------------------
// Detecção
// ---------------------------------------------------------------------------

/**
 * Comandos que só aparecem em LaTeX de verdade. Caminhos do Windows
 * (`C:\Users\…`) e um `\` solto ficam de fora.
 */
const STRONG_COMMANDS = new Set([
  'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph',
  'textbf', 'textit', 'emph', 'textsl', 'textsc', 'texttt', 'textsuperscript',
  'textsubscript', 'uline', 'underline', 'cite', 'citep', 'citet', 'parencite',
  'autocite', 'textcite', 'citeauthor', 'ref', 'autoref', 'cref', 'eqref',
  'label', 'footnote', 'url', 'href', 'includegraphics', 'caption', 'maketitle',
  'tableofcontents', 'bibliography', 'bibliographystyle', 'addbibresource',
  'documentclass', 'usepackage', 'newcommand', 'renewcommand', 'item', 'par',
  'frac', 'dfrac', 'tfrac', 'sqrt', 'sum', 'prod', 'int', 'lim', 'alpha', 'beta',
  'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'sigma', 'omega', 'pi',
  'times', 'cdot', 'ldots', 'dots', 'LaTeX', 'TeX', 'BibTeX', 'XeLaTeX',
  'LuaLaTeX', 'vspace', 'hspace', 'noindent', 'centering', 'captionof',
]);

const ESCAPED_SPECIAL = /\\(?:%|&|\$|#|_|\{|\})/;
const ACCENT_COMMAND = /\\[`'^"~=.]|\\[cvuHkrdbt]\s*\{/;
const DISPLAY_MATH = /\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/;

/**
 * Indica se o texto colado tem sinais claros de LaTeX.
 *
 * A heurística é conservadora: um `$` isolado, uma barra invertida ou uma
 * linha com `%` não bastam. É preciso um comando LaTeX reconhecível (ou uma
 * equação em bloco), como em `\section{…}`, `\textbf{…}`, `\cite{…}` ou
 * `\begin{itemize}`.
 */
export function looksLikeLatex(text: string): boolean {
  const value = text ?? '';
  if (!value.trim()) return false;
  // Trechos gigantes não são colagem de trecho; evita custo desnecessário.
  if (value.length > 500_000) return false;

  let score = 0;

  const commands = new Set<string>();
  for (const match of value.matchAll(/\\([A-Za-z]+)/g)) {
    const name = match[1];
    if (name) commands.add(name);
  }

  let strong = 0;
  for (const name of commands) if (STRONG_COMMANDS.has(name)) strong += 1;
  if (strong > 0) score += 3;

  if (/\\begin\s*\{/.test(value)) score += 3;
  if (commands.size >= 3) score += 1;
  if (ESCAPED_SPECIAL.test(value)) score += 1;
  if (/(?:^|\n)[ \t]*%/.test(value)) score += 1;
  if (/(?:^|\n)[^\n]*\\\\[ \t]*(?:\[[^\]]*\])?[ \t]*$/m.test(value)) score += 1;
  if (ACCENT_COMMAND.test(value)) score += 1;
  if (DISPLAY_MATH.test(value)) score += 3;

  return score >= 3;
}

/** Texto visível de um trecho de HTML, usado só para a detecção. */
function htmlText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Decide se a colagem deve ser tratada como LaTeX.
 *
 * Quando a área de transferência também traz HTML rico (Word, Google Docs),
 * o texto/plano costuma vir acompanhado de formatação que o editor não usa;
 * nesse caso só convertemos se o próprio HTML tiver os sinais de LaTeX. Um
 * HTML sem texto (apenas `<meta …>`, como o do Overleaf) não conta.
 */
export function shouldConvertLatexClipboard(clipboard: {
  text: string;
  html?: string | null;
}): boolean {
  const text = clipboard.text ?? '';
  if (!looksLikeLatex(text)) return false;
  const html = clipboard.html ?? '';
  if (!html.trim()) return true;
  const visible = htmlText(html);
  if (!visible) return true;
  return looksLikeLatex(visible);
}

// ---------------------------------------------------------------------------
// Rótulos
// ---------------------------------------------------------------------------

interface LabelInfo {
  label: string;
  kind: LatexLabelKind;
}

interface ParseContext {
  /** Rótulo bruto do trecho (`fig:arquitetura`) → rótulo normalizado do projeto. */
  labels: Map<string, LabelInfo>;
  usedLabels: Set<string>;
}

const KIND_PREFIX: Record<LatexLabelKind, 'fig' | 'tab' | 'eq' | 'sec'> = {
  figure: 'fig',
  table: 'tab',
  equation: 'eq',
  section: 'sec',
};

/** Slug de seção (`sec-…`), que não existe em `labels.ts` (lá são só fig/tab/eq). */
function sectionLabel(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `sec-${slug || 'secao'}`;
}

/** Rótulo normalizado de um tipo, já com o prefixo da regra do projeto. */
function labelFor(kind: LatexLabelKind, text: string): string {
  if (kind === 'section') return sectionLabel(text);
  return slugLabel(KIND_PREFIX[kind] as 'fig' | 'tab' | 'eq', text);
}

const KIND_PREFIX_NAMES: Record<string, LatexLabelKind> = {
  fig: 'figure', figura: 'figure', figure: 'figure',
  tab: 'table', tabela: 'table', table: 'table', qua: 'table', quadro: 'table',
  eq: 'equation', equacao: 'equation', 'equação': 'equation', equation: 'equation',
  sec: 'section', secao: 'section', 'seção': 'section', section: 'section',
  chap: 'section', chapter: 'section', cap: 'section', capitulo: 'section',
  'capítulo': 'section',
};

/**
 * Normaliza um rótulo LaTeX (`fig:Arquitetura`, `eq:energia`) para a regra do
 * projeto (`fig-arquitetura`, `eq-energia`). O prefixo do rótulo manda; sem
 * prefixo, vale o tipo do elemento onde o `\label` apareceu.
 */
export function normalizeLatexLabel(raw: string, kind: LatexLabelKind): string {
  const value = raw.trim();
  const match = /^([A-Za-zÀ-ÿ]+)\s*[:-]\s*(.+)$/.exec(value);
  if (match) {
    const prefix = match[1] ?? '';
    const rest = match[2] ?? '';
    const labelKind = KIND_PREFIX_NAMES[prefix.toLowerCase()];
    if (labelKind) return labelFor(labelKind, rest);
  }
  return labelFor(kind, value);
}

function kindFromRawLabel(raw: string): LatexLabelKind | null {
  const match = /^\s*([A-Za-zÀ-ÿ]+)\s*[:-]/.exec(raw);
  if (!match) return null;
  return KIND_PREFIX_NAMES[(match[1] ?? '').toLowerCase()] ?? null;
}

function uniqueLabel(base: string, used: Set<string>): string {
  const clean = base || 'sec-secao';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  let suffix = 2;
  while (used.has(`${clean}-${suffix}`)) suffix += 1;
  const label = `${clean}-${suffix}`;
  used.add(label);
  return label;
}

const MATH_ENVIRONMENTS = new Set([
  'equation', 'equation*', 'align', 'align*', 'alignat', 'alignat*', 'gather',
  'gather*', 'multline', 'multline*', 'eqnarray', 'eqnarray*', 'displaymath',
  'flalign', 'flalign*', 'math',
]);

/** Encontra todos os `\label` e registra o tipo de cada um. */
function registerLabels(source: string, ctx: ParseContext): void {
  const token =
    /\\(begin|end)\s*\{([^{}]*)\}|\\label\s*\{([^{}]*)\}|\\(chapter|section|subsection|subsubsection)(?![A-Za-z])\*?/g;
  const stack: string[] = [];
  let headingSeen = false;

  for (const match of source.matchAll(token)) {
    const [, boundary, environment, label, heading] = match;

    if (boundary) {
      const name = (environment ?? '').trim();
      if (!name) continue;
      if (boundary === 'begin') {
        stack.push(name);
      } else {
        const index = stack.lastIndexOf(name);
        if (index >= 0) stack.splice(index, 1);
      }
      continue;
    }

    if (heading) {
      headingSeen = true;
      continue;
    }

    const raw = (label ?? '').trim();
    if (!raw) continue;

    let kind: LatexLabelKind | null = null;
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const name = (stack[index] ?? '').toLowerCase();
      if (name.startsWith('figure')) {
        kind = 'figure';
        break;
      }
      if (name.startsWith('table') || name.startsWith('tabular') || name === 'longtable') {
        kind = 'table';
        break;
      }
      if (MATH_ENVIRONMENTS.has(name)) {
        kind = 'equation';
        break;
      }
    }

    if (!kind) kind = headingSeen ? 'section' : kindFromRawLabel(raw) ?? 'section';

    const unique = uniqueLabel(normalizeLatexLabel(raw, kind), ctx.usedLabels);
    ctx.labels.set(raw, { label: unique, kind });
    headingSeen = false;
  }
}

function resolveLabel(raw: string, ctx: ParseContext): LabelInfo {
  const value = raw.trim();
  const mapped = ctx.labels.get(value);
  if (mapped) return mapped;
  const kind = kindFromRawLabel(value) ?? 'section';
  return { label: normalizeLatexLabel(value, kind), kind };
}

// ---------------------------------------------------------------------------
// Utilidades de leitura
// ---------------------------------------------------------------------------

function isSpace(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || char === '\n' || char === '\r';
}

/** Índice do primeiro caractere que não é espaço; aceita no máximo `maxNewlines` quebras. */
function skipWhitespace(text: string, start: number, maxNewlines = 1): number {
  let index = start;
  let newlines = 0;
  while (index < text.length) {
    const char = text.charAt(index);
    if (char === '\n') {
      if (newlines >= maxNewlines) break;
      newlines += 1;
      index += 1;
      continue;
    }
    if (char === ' ' || char === '\t' || char === '\r') {
      index += 1;
      continue;
    }
    break;
  }
  return index;
}

/** Índice logo depois do fechamento do grupo que começa em `start`, ou -1. */
function findGroupEnd(text: string, start: number, open: string, close: string): number {
  if (text.charAt(start) !== open) return -1;
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return index + 1;
    }
  }
  return -1;
}

interface Group {
  content: string;
  end: number;
}

/** Lê um grupo `{…}` que comece exatamente em `start`. */
function readGroup(text: string, start: number): Group | null {
  if (text.charAt(start) !== '{') return null;
  const end = findGroupEnd(text, start, '{', '}');
  if (end < 0) return null;
  return { content: text.slice(start + 1, end - 1), end };
}

/** Lê os argumentos opcionais `[…]` imediatamente após `start`. */
function readOptionalArgs(text: string, start: number, max = 2): { values: string[]; end: number } {
  const values: string[] = [];
  let index = start;
  while (values.length < max && text.charAt(index) === '[') {
    const end = findGroupEnd(text, index, '[', ']');
    if (end < 0) break;
    values.push(text.slice(index + 1, end - 1));
    index = end;
  }
  return { values, end: index };
}

/** Lê o argumento obrigatório `{…}`, ignorando argumentos opcionais antes dele. */
function readArgument(text: string, start: number): Group | null {
  let index = skipWhitespace(text, start);
  index = readOptionalArgs(text, index).end;
  index = skipWhitespace(text, index);
  return readGroup(text, index);
}

interface CommandArgument {
  content: string;
  start: number;
  end: number;
}

/** Procura o argumento de um comando (`\caption{…}`), respeitando chaves aninhadas. */
function findCommandArgument(text: string, names: readonly string[]): CommandArgument | null {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charAt(index) !== '\\') continue;
    const match = /^\\([A-Za-z]+)\*?/.exec(text.slice(index));
    if (!match) continue;
    const name = match[1] ?? '';
    if (!names.includes(name)) continue;
    const argument = readArgument(text, index + match[0].length);
    if (argument) return { content: argument.content, start: index, end: argument.end };
  }
  return null;
}

/** Divide o texto em pedaços de profundidade de chaves zero. */
function splitTopLevel(text: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  let index = 0;

  while (index < text.length) {
    const char = text.charAt(index);
    if (char === '\\') {
      if (depth === 0 && text.startsWith(separator, index) && separator.startsWith('\\')) {
        parts.push(text.slice(start, index));
        index += separator.length;
        start = index;
        continue;
      }
      index += 2;
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0 && !separator.startsWith('\\') && text.startsWith(separator, index)) {
      parts.push(text.slice(start, index));
      index += separator.length;
      start = index;
      continue;
    }
    index += 1;
  }

  parts.push(text.slice(start));
  return parts;
}

/** Quantidade de argumentos obrigatórios que vêm logo após `\begin{ambiente}`. */
const ENVIRONMENT_ARGUMENTS: Record<string, number> = {
  tabular: 1,
  'tabular*': 2,
  tabularx: 2,
  longtable: 1,
  array: 1,
  minipage: 1,
  multicols: 1,
  thebibliography: 1,
  minted: 1,
  adjustbox: 1,
  wrapfigure: 2,
  wraptable: 2,
};

// ---------------------------------------------------------------------------
// Limpeza do texto
// ---------------------------------------------------------------------------

interface SourceSegment {
  raw: boolean;
  text: string;
}

const RAW_ENVIRONMENTS = /\\begin\{(verbatim\*?|lstlisting|minted|Verbatim|alltt|comment)\}/g;

/** Separa os ambientes que guardam o texto cru (verbatim, código). */
function splitRawSegments(text: string): SourceSegment[] {
  const segments: SourceSegment[] = [];
  let cursor = 0;
  const pattern = new RegExp(RAW_ENVIRONMENTS.source, 'g');

  for (const match of text.matchAll(pattern)) {
    const env = match[1] ?? '';
    const start = match.index ?? 0;
    const endToken = `\\end{${env}}`;
    const end = text.indexOf(endToken, start + match[0].length);
    if (end < 0) break;
    if (start > cursor) segments.push({ raw: false, text: text.slice(cursor, start) });
    segments.push({ raw: true, text: text.slice(start, end + endToken.length) });
    cursor = end + endToken.length;
  }

  if (cursor < text.length) segments.push({ raw: false, text: text.slice(cursor) });
  return segments;
}

/** Remove um comentário `% …` da linha, respeitando `\%` e `\verb`. */
function stripCommentLine(line: string): string {
  let index = 0;
  while (index < line.length) {
    const char = line.charAt(index);
    if (char === '\\') {
      const verb = /^\\verb\*?([^A-Za-z\s])/.exec(line.slice(index));
      if (verb) {
        const delimiter = verb[1] ?? '';
        const end = line.indexOf(delimiter, index + verb[0].length);
        index = end < 0 ? line.length : end + 1;
        continue;
      }
      index += 2;
      continue;
    }
    if (char === '%') return line.slice(0, index);
    index += 1;
  }
  return line;
}

function stripComments(text: string): string {
  return splitRawSegments(text)
    .map((segment) => {
      if (segment.raw) return segment.text;
      return segment.text
        .split('\n')
        .map((line) => stripCommentLine(line).replace(/[ \t]+$/, ''))
        .join('\n');
    })
    .join('');
}

/**
 * Comandos que não têm conteúdo próprio: preâmbulo, sumário, espaçamento,
 * metadados. O número indica quantos argumentos obrigatórios descartar.
 */
const NOISE_COMMANDS: Record<string, number> = {
  maketitle: 0, tableofcontents: 0, 'tableofcontents*': 0, listoffigures: 0,
  listoftables: 0, listofalgorithms: 0, printbibliography: 0, bibliography: 1,
  bibliographystyle: 1, addbibresource: 1, nocite: 1, newpage: 0, clearpage: 0,
  cleardoublepage: 0, pagebreak: 0, nopagebreak: 0, linebreak: 0,
  nolinebreak: 0, vspace: 1, 'vspace*': 1, hspace: 1, 'hspace*': 1, vfill: 0,
  hfill: 0, smallskip: 0, medskip: 0, bigskip: 0, centering: 0, raggedright: 0,
  raggedleft: 0, noindent: 0, indent: 0, thispagestyle: 1, pagestyle: 1,
  pagenumbering: 1, setcounter: 2, addtocounter: 2, setlength: 2,
  addtolength: 2, renewcommand: 2, newcommand: 2, providecommand: 2,
  frontmatter: 0, mainmatter: 0, backmatter: 0, appendix: 0, selectlanguage: 1,
  input: 1, include: 1, includeonly: 1, usepackage: 1, documentclass: 1,
  graphicspath: 1, hypersetup: 1, captionsetup: 1, geometry: 1, linespread: 1,
  onehalfspacing: 0, singlespacing: 0, doublespacing: 0, justifying: 0,
  title: 1, author: 1, date: 1, institute: 1, thanks: 1, and: 0, hline: 0,
  toprule: 0, midrule: 0, bottomrule: 0, cline: 1, cmidrule: 1,
  addlinespace: 0, rowcolor: 1, cellcolor: 1, arrayrulecolor: 1,
  setmainfont: 1, setsansfont: 1, setmonofont: 1, index: 1, glsaddall: 0,
  setboolean: 2, newboolean: 1, definecolor: 3, color: 1,
};

function skipArguments(text: string, start: number, count: number): number {
  let index = start;
  index = skipWhitespace(text, index, 0);
  let remaining = count;
  while (remaining > 0) {
    while (index < text.length && text.charAt(index) === '[') {
      const end = findGroupEnd(text, index, '[', ']');
      if (end < 0) break;
      index = end;
    }
    index = skipWhitespace(text, index, 0);
    const group = readGroup(text, index);
    if (!group) break;
    index = group.end;
    remaining -= 1;
    index = skipWhitespace(text, index, 0);
  }
  return index;
}

function removeNoiseCommands(text: string): string {
  return splitRawSegments(text)
    .map((segment) => {
      if (segment.raw) return segment.text;
      let out = '';
      let index = 0;
      while (index < segment.text.length) {
        const char = segment.text.charAt(index);
        if (char !== '\\') {
          out += char;
          index += 1;
          continue;
        }
        const match = /^\\([A-Za-z]+)(\*?)/.exec(segment.text.slice(index));
        const name = match?.[1] ?? '';
        const star = match?.[2] ?? '';
        const count = NOISE_COMMANDS[`${name}${star}`] ?? NOISE_COMMANDS[name];
        if (match && count !== undefined) {
          index = skipArguments(segment.text, index + match[0].length, count);
          continue;
        }
        out += char;
        index += 1;
      }
      return out;
    })
    .join('');
}

/** Normaliza quebras de linha, remove comentários, preâmbulo e comandos vazios. */
function prepareSource(input: string): string {
  let text = input.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  text = stripComments(text);

  const begin = text.indexOf('\\begin{document}');
  if (begin >= 0) text = text.slice(begin + '\\begin{document}'.length);
  const end = text.indexOf('\\end{document}');
  if (end >= 0) text = text.slice(0, end);

  return removeNoiseCommands(text);
}

// ---------------------------------------------------------------------------
// Texto simples
// ---------------------------------------------------------------------------

function textOf(nodes: DocNode[]): string {
  let out = '';
  for (const node of nodes) {
    if (node.type === 'text') {
      out += node.text ?? '';
    } else if (node.type === 'hardBreak') {
      out += ' ';
    } else if (node.type === 'mathInline') {
      out += `$${String(node.attrs?.latex ?? '')}$`;
    } else if (node.type === 'crossRef') {
      // A referência é exibida pelo nó no editor; não faz parte do texto.
      out += '';
    } else if (node.type === 'citation') {
      const keys = Array.isArray(node.attrs?.keys) ? node.attrs.keys : [];
      out += keys.map((key) => String(key)).join(', ');
    } else if (node.content) {
      out += textOf(node.content);
    } else if (node.text) {
      out += node.text;
    }
  }
  return out;
}

/**
 * Texto limpo de um trecho LaTeX, usado quando a conversão falha por completo.
 * Nunca lança exceção.
 */
export function latexPlainText(input: string): string {
  return (input ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\\begin\s*\{[^{}]*\}/g, ' ')
    .replace(/\\end\s*\{[^{}]*\}/g, ' ')
    .replace(/\\([%&$#_{}])/g, '$1')
    .replace(/\\[A-Za-z]+\*?/g, ' ')
    .replace(/[{}$]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function degradeToParagraphs(input: string): DocNode[] {
  const text = latexPlainText(input);
  if (!text) return [];
  return text
    .split(/\n\s*\n/)
    .map((part) => part.replace(/[ \t]*\n[ \t]*/g, ' ').trim())
    .filter(Boolean)
    .map((part) => ({ type: 'paragraph', content: [{ type: 'text', text: part }] }));
}

// ---------------------------------------------------------------------------
// Marcas e comandos inline
// ---------------------------------------------------------------------------

interface MarkState {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  link?: string | null;
}

interface StyleChange {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
  superscript?: boolean;
  subscript?: boolean;
  reset?: boolean;
}

const GROUP_DECLARATIONS: Record<string, StyleChange> = {
  bf: { bold: true },
  bfseries: { bold: true },
  it: { italic: true },
  itshape: { italic: true },
  em: { italic: true },
  sl: { italic: true },
  slshape: { italic: true },
  tt: { code: true },
  ttfamily: { code: true },
  rm: { reset: true },
  rmfamily: { reset: true },
  sf: {},
  sffamily: {},
  sc: {},
  scshape: {},
  normalfont: { reset: true },
  up: { reset: true },
  small: {},
  footnotesize: {},
  scriptsize: {},
  tiny: {},
  large: {},
  Large: {},
  LARGE: {},
  huge: {},
  Huge: {},
  centering: {},
  raggedright: {},
  raggedleft: {},
  noindent: {},
};

function applyStyle(marks: MarkState, change: StyleChange): MarkState {
  if (change.reset) return {};
  return { ...marks, ...change };
}

function marksToArray(marks: MarkState): DocMark[] {
  const out: DocMark[] = [];
  if (marks.code) out.push({ type: 'code' });
  if (marks.bold) out.push({ type: 'bold' });
  if (marks.italic) out.push({ type: 'italic' });
  if (marks.underline) out.push({ type: 'underline' });
  if (marks.superscript) out.push({ type: 'superscript' });
  if (marks.subscript) out.push({ type: 'subscript' });
  if (marks.link) out.push({ type: 'link', attrs: { href: marks.link } });
  return out;
}

const ACCENT_MARKS: Record<string, string> = {
  "'": '\u0301',
  '`': '\u0300',
  '^': '\u0302',
  '"': '\u0308',
  '~': '\u0303',
  '=': '\u0304',
  '.': '\u0307',
  c: '\u0327',
  v: '\u030C',
  u: '\u0306',
  H: '\u030B',
  k: '\u0328',
  r: '\u030A',
  d: '\u0323',
  b: '\u0331',
  t: '\u0361',
};

/** Acento solto (`\'{}`), sem letra de base. */
const LONE_ACCENTS: Record<string, string> = {
  "'": '´',
  '`': '`',
  '^': '^',
  '"': '¨',
  '~': '~',
  '=': '¯',
  '.': '·',
  c: '¸',
  v: 'ˇ',
  u: '˘',
  H: '˝',
  k: '˛',
  r: '˚',
  d: '.',
  b: '_',
  t: '͡',
};

const ACCENT_LETTERS = new Set(['c', 'v', 'u', 'H', 'k', 'r', 'd', 'b', 't']);

const LETTER_COMMANDS: Record<string, string> = {
  i: 'ı', j: 'ȷ', o: 'ø', O: 'Ø', aa: 'å', AA: 'Å', ae: 'æ', AE: 'Æ',
  oe: 'œ', OE: 'Œ', ss: 'ß', l: 'ł', L: 'Ł',
};

const SYMBOL_COMMANDS: Record<string, string> = {
  S: '§', P: '¶', copyright: '©', textcopyright: '©', textregistered: '®',
  texttrademark: '™', euro: '€', pounds: '£', textdegree: '°', degree: '°',
  textmu: 'µ', textbullet: '•', dag: '†', ddag: '‡', textbackslash: '\\',
  textasciitilde: '~', textasciicircum: '^', textless: '<', textgreater: '>',
  textbar: '|', textunderscore: '_', textdollar: '$', textbraceleft: '{',
  textbraceright: '}', textquotedblleft: '“', textquotedblright: '”',
  textquoteleft: '‘', textquoteright: '’', textendash: '–', textemdash: '—',
  textellipsis: '…', checkmark: '✓', textperiodcentered: '·', textnumero: '№',
};

const ESCAPED_CHARACTERS: Record<string, string> = {
  '%': '%', '&': '&', '$': '$', '#': '#', '_': '_', '{': '{', '}': '}',
  ' ': ' ', ',': ' ', ';': ' ', ':': ' ', '>': ' ', '@': '@', '-': '',
  '/': '', '!': '',
};

const PARENTHETICAL_CITES = new Set([
  'cite', 'citep', 'parencite', 'autocite', 'citealp', 'citealt', 'supercite',
]);

const NARRATIVE_CITES = new Set(['citet', 'textcite', 'citeauthor']);

const REFERENCE_COMMANDS = new Set(['ref', 'autoref', 'cref', 'Cref', 'eqref', 'pageref']);

const REFERENCE_NAMES: Record<LatexLabelKind, string[]> = {
  figure: ['Figuras', 'Figura', 'Figures', 'Figure', 'Fig.', 'Fig'],
  table: ['Tabelas', 'Tabela', 'Quadros', 'Quadro', 'Tables', 'Table', 'Tab.', 'Tab'],
  equation: ['Equações', 'Equação', 'Equacao', 'Equations', 'Equation', 'Eq.', 'Eq'],
  section: [
    'Seções', 'Seção', 'Secao', 'Secoes', 'Sections', 'Section', 'Seç.', 'Seç',
    'Sec.', 'Sec', 'Capítulos', 'Capítulo', 'Capitulo', 'Chapter', 'Cap.', 'Cap',
  ],
};

const FORMAT_COMMANDS: Record<string, StyleChange> = {
  textbf: { bold: true },
  textit: { italic: true },
  emph: { italic: true },
  textsl: { italic: true },
  underline: { underline: true },
  uline: { underline: true },
  ul: { underline: true },
  texttt: { code: true },
  lstinline: { code: true },
  textsuperscript: { superscript: true },
  textsubscript: { subscript: true },
  textsc: {},
  textrm: {},
  textnormal: {},
  textup: {},
  textmd: {},
  textlf: {},
};

function combineAccent(base: string, accent: string): string {
  const mark = ACCENT_MARKS[accent] ?? '';
  if (!mark) return base;
  if (!base) return LONE_ACCENTS[accent] ?? '';
  return `${base}${mark}`.normalize('NFC');
}

function accentBase(raw: string): string {
  const value = raw.replace(/\\i\b/g, 'i').replace(/\\j\b/g, 'j').replace(/[{}]/g, '').trim();
  return value.charAt(0);
}

function sameMarks(a: DocMark[] | undefined, b: DocMark[] | undefined): boolean {
  const left = a ?? [];
  const right = b ?? [];
  if (left.length !== right.length) return false;
  return left.every(
    (mark, index) =>
      mark.type === right[index]?.type &&
      JSON.stringify(mark.attrs ?? {}) === JSON.stringify(right[index]?.attrs ?? {}),
  );
}

function mergeTextNodes(nodes: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  for (const node of nodes) {
    const last = out[out.length - 1];
    if (node.type === 'text' && last?.type === 'text' && sameMarks(last.marks, node.marks)) {
      last.text = `${last.text ?? ''}${node.text ?? ''}`;
      continue;
    }
    out.push({ ...node });
  }
  return out;
}

class InlineParser {
  private index = 0;
  private out: DocNode[] = [];
  private buffer = '';

  constructor(
    private readonly source: string,
    private readonly ctx: ParseContext,
    private marks: MarkState,
  ) {}

  parse(): DocNode[] {
    while (this.index < this.source.length) this.step();
    this.flush();
    return mergeTextNodes(this.out);
  }

  private append(text: string): void {
    this.buffer += text;
  }

  private flush(): void {
    if (!this.buffer) return;
    const marks = marksToArray(this.marks);
    this.out.push(
      marks.length > 0
        ? { type: 'text', text: this.buffer, marks }
        : { type: 'text', text: this.buffer },
    );
    this.buffer = '';
  }

  private push(node: DocNode): void {
    this.flush();
    this.out.push(node);
  }

  private sub(source: string, marks: MarkState): void {
    this.flush();
    this.out.push(...new InlineParser(source, this.ctx, marks).parse());
  }

  private step(): void {
    const char = this.source.charAt(this.index);

    switch (char) {
      case '\\':
        this.backslash();
        return;
      case '{':
        this.group();
        return;
      case '}':
        this.index += 1;
        return;
      case '$':
        this.dollar();
        return;
      case '~':
        this.append('\u00A0');
        this.index += 1;
        return;
      case '\n':
        this.append(' ');
        this.index += 1;
        return;
      case '`':
        if (this.source.startsWith('``', this.index)) {
          this.append('“');
          this.index += 2;
        } else {
          this.append('‘');
          this.index += 1;
        }
        return;
      case "'":
        if (this.source.startsWith("''", this.index)) {
          this.append('”');
          this.index += 2;
        } else {
          this.append('’');
          this.index += 1;
        }
        return;
      case '-':
        if (this.source.startsWith('---', this.index)) {
          this.append('—');
          this.index += 3;
        } else if (this.source.startsWith('--', this.index)) {
          this.append('–');
          this.index += 2;
        } else {
          this.append('-');
          this.index += 1;
        }
        return;
      default:
        this.append(char);
        this.index += 1;
    }
  }

  private backslash(): void {
    const next = this.source.charAt(this.index + 1);
    if (!next) {
      this.index += 1;
      return;
    }

    // Quebra de linha: \\ ou \\[2mm]
    if (next === '\\') {
      this.push({ type: 'hardBreak' });
      this.index += 2;
      const optional = readOptionalArgs(this.source, this.index, 1);
      this.index = optional.end;
      while (this.source.charAt(this.index) === ' ') this.index += 1;
      return;
    }

    // Equação inline: \( … \) e \[ … \]
    if (next === '(' || next === '[') {
      const close = next === '(' ? '\\)' : '\\]';
      const end = this.source.indexOf(close, this.index + 2);
      if (end < 0) {
        this.index += 2;
        return;
      }
      const latex = this.source.slice(this.index + 2, end).trim();
      if (latex) this.push({ type: 'mathInline', attrs: { latex } });
      this.index = end + 2;
      return;
    }

    if (next === ')' || next === ']') {
      this.index += 2;
      return;
    }

    // Acentos de um caractere: \'a, \"o, \~n, \c{c}…
    if (ACCENT_MARKS[next] !== undefined && !/[A-Za-z]/.test(next)) {
      const argument = this.readAccentArgument(this.index + 2);
      if (argument !== null) {
        this.append(combineAccent(argument, next));
        return;
      }
    }

    const command = /^\\([A-Za-z]+)(\*?)/.exec(this.source.slice(this.index));
    if (!command) {
      const escaped = ESCAPED_CHARACTERS[next];
      if (escaped !== undefined) this.append(escaped);
      else if (ACCENT_MARKS[next] !== undefined) this.append(LONE_ACCENTS[next] ?? '');
      this.index += 2;
      return;
    }

    const name = command[1] ?? '';

    if (name.length === 1 && ACCENT_LETTERS.has(name)) {
      const argument = this.readAccentArgument(this.index + command[0].length);
      if (argument !== null) {
        this.append(combineAccent(argument, name));
        return;
      }
    }

    this.index += command[0].length;
    this.command(name);
  }

  /** Lê a letra de base de um acento; `null` quando não há argumento. */
  private readAccentArgument(start: number): string | null {
    let index = start;
    while (this.source.charAt(index) === ' ') index += 1;
    const group = readGroup(this.source, index);
    if (group) {
      this.index = group.end;
      return accentBase(group.content);
    }
    const char = this.source.charAt(index);
    if (!char) return null;
    if (char === '\\') {
      const letter = /^\\([ij])\b/.exec(this.source.slice(index));
      if (!letter) return null;
      this.index = index + letter[0].length;
      return (letter[1] ?? '').replace('i', 'ı').replace('j', 'ȷ');
    }
    this.index = index + 1;
    return char;
  }

  private group(): void {
    const group = readGroup(this.source, this.index);
    if (!group) {
      this.append('{');
      this.index += 1;
      return;
    }
    this.index = group.end;

    let marks = { ...this.marks };
    let rest = group.content;
    for (let guard = 0; guard < 8; guard += 1) {
      const declaration = /^\s*\\([A-Za-z]+)\*?\s*/.exec(rest);
      if (!declaration) break;
      const style = GROUP_DECLARATIONS[declaration[1] ?? ''];
      if (!style) break;
      marks = applyStyle(marks, style);
      rest = rest.slice(declaration[0].length);
    }

    this.sub(rest, marks);
  }

  private dollar(): void {
    if (this.source.startsWith('$$', this.index)) {
      const end = this.source.indexOf('$$', this.index + 2);
      if (end < 0) {
        this.append('$');
        this.index += 1;
        return;
      }
      const latex = this.source.slice(this.index + 2, end).trim();
      if (latex) this.push({ type: 'mathInline', attrs: { latex } });
      this.index = end + 2;
      return;
    }

    const end = this.findClosingDollar(this.index + 1);
    if (end < 0) {
      this.append('$');
      this.index += 1;
      return;
    }
    const latex = this.source.slice(this.index + 1, end).trim();
    if (!latex) {
      this.append('$');
      this.index += 1;
      return;
    }
    this.push({ type: 'mathInline', attrs: { latex } });
    this.index = end + 1;
  }

  private findClosingDollar(start: number): number {
    for (let index = start; index < this.source.length; index += 1) {
      const char = this.source.charAt(index);
      if (char === '\\') {
        index += 1;
        continue;
      }
      if (char === '$') return index;
    }
    return -1;
  }

  private command(name: string): void {
    if (name === 'par' || name === 'newline' || name === 'linebreak') {
      this.push({ type: 'hardBreak' });
      const optional = readOptionalArgs(this.source, this.index, 1);
      this.index = optional.end;
      return;
    }

    const format = FORMAT_COMMANDS[name];
    if (format) {
      const argument = readArgument(this.source, this.index);
      if (!argument) {
        this.marks = applyStyle(this.marks, format);
        return;
      }
      this.index = argument.end;
      this.sub(argument.content, applyStyle(this.marks, format));
      return;
    }

    if (GROUP_DECLARATIONS[name]) {
      const style = GROUP_DECLARATIONS[name];
      const argument = readArgument(this.source, this.index);
      if (!argument) {
        this.marks = applyStyle(this.marks, style);
        return;
      }
      this.index = argument.end;
      this.sub(argument.content, applyStyle(this.marks, style));
      return;
    }

    if (PARENTHETICAL_CITES.has(name) || NARRATIVE_CITES.has(name)) {
      this.citation(name);
      return;
    }

    if (REFERENCE_COMMANDS.has(name)) {
      this.crossReference();
      return;
    }

    if (name === 'label' || name === 'index' || name === 'thanks' || name === 'footnotemark') {
      const argument = readArgument(this.source, this.index);
      if (argument) this.index = argument.end;
      return;
    }

    if (name === 'footnote') {
      const argument = readArgument(this.source, this.index);
      if (!argument) return;
      this.index = argument.end;
      const text = textOf(new InlineParser(argument.content, this.ctx, {}).parse())
        .replace(/\s+/g, ' ')
        .trim();
      if (text) this.push({ type: 'footnote', attrs: { text } });
      return;
    }

    if (name === 'url' || name === 'nolinkurl') {
      const argument = readArgument(this.source, this.index);
      if (!argument) return;
      this.index = argument.end;
      const url = argument.content.trim().replace(/\\%/g, '%').replace(/\\_/g, '_').replace(/\\#/g, '#');
      if (!url) return;
      this.flush();
      this.out.push({
        type: 'text',
        text: url,
        marks: marksToArray({ ...this.marks, link: url }),
      });
      return;
    }

    if (name === 'href') {
      const url = readArgument(this.source, this.index);
      if (!url) return;
      const text = readArgument(this.source, url.end);
      this.index = text ? text.end : url.end;
      const href = url.content.trim();
      const source = text ? text.content : href;
      if (!href) {
        this.sub(source, this.marks);
        return;
      }
      this.sub(source, { ...this.marks, link: href });
      return;
    }

    if (name === 'includegraphics') {
      const argument = readArgument(this.source, this.index);
      if (argument) this.index = argument.end;
      return;
    }

    if (name === 'caption' || name === 'captionof') {
      if (name === 'captionof') {
        const kind = readArgument(this.source, this.index);
        if (kind) this.index = kind.end;
      }
      const argument = readArgument(this.source, this.index);
      if (argument) {
        this.index = argument.end;
        this.sub(argument.content, this.marks);
      }
      return;
    }

    if (name === 'fonte' || name === 'source') {
      const argument = readArgument(this.source, this.index);
      if (argument) {
        this.index = argument.end;
        this.sub(argument.content, this.marks);
      }
      return;
    }

    if (name === 'text') {
      const argument = readArgument(this.source, this.index);
      if (argument) {
        this.index = argument.end;
        this.sub(argument.content, this.marks);
      }
      return;
    }

    if (name === 'ensuremath') {
      const argument = readArgument(this.source, this.index);
      if (argument) {
        this.index = argument.end;
        const latex = argument.content.trim();
        if (latex) this.push({ type: 'mathInline', attrs: { latex } });
      }
      return;
    }

    if (name === 'verb') {
      const delimiter = this.source.charAt(this.index);
      if (!delimiter || /[A-Za-z\s]/.test(delimiter)) return;
      const end = this.source.indexOf(delimiter, this.index + 1);
      const raw = end < 0 ? this.source.slice(this.index + 1) : this.source.slice(this.index + 1, end);
      this.index = end < 0 ? this.source.length : end + 1;
      if (raw) this.sub(raw, { ...this.marks, code: true });
      return;
    }

    if (name === 'multicolumn' || name === 'multirow') {
      const first = readArgument(this.source, this.index);
      const second = first ? readArgument(this.source, first.end) : null;
      const third = second ? readArgument(this.source, second.end) : null;
      if (third) {
        this.index = third.end;
        this.sub(third.content, this.marks);
      } else if (second) {
        this.index = second.end;
      } else if (first) {
        this.index = first.end;
      }
      return;
    }

    if (name === 'makecell' || name === 'shortstack') {
      const argument = readArgument(this.source, this.index);
      if (argument) {
        this.index = argument.end;
        this.sub(argument.content, this.marks);
      }
      return;
    }

    if (name === 'textcolor' || name === 'colorbox') {
      const color = readArgument(this.source, this.index);
      const text = color ? readArgument(this.source, color.end) : null;
      if (text) {
        this.index = text.end;
        this.sub(text.content, this.marks);
      } else if (color) {
        this.index = color.end;
      }
      return;
    }

    if (name === 'bibitem') {
      const argument = readArgument(this.source, this.index);
      if (argument) this.index = argument.end;
      return;
    }

    if (name === 'rule' || name === 'hrule' || name === 'vrule') {
      const argument = readArgument(this.source, this.index);
      this.index = argument ? argument.end : this.index;
      return;
    }

    if (name === 'ldots' || name === 'dots' || name === 'textellipsis') {
      this.append('…');
      return;
    }

    if (name === 'LaTeX') {
      this.append('LaTeX');
      return;
    }
    if (name === 'LaTeXe') {
      this.append('LaTeX2e');
      return;
    }
    if (name === 'TeX') {
      this.append('TeX');
      return;
    }
    if (name === 'XeLaTeX' || name === 'LuaLaTeX' || name === 'pdfLaTeX') {
      this.append(name);
      return;
    }
    if (name === 'BibTeX') {
      this.append('BibTeX');
      return;
    }

    const symbol = SYMBOL_COMMANDS[name];
    if (symbol !== undefined) {
      this.append(symbol);
      return;
    }

    const letter = LETTER_COMMANDS[name];
    if (letter !== undefined) {
      this.append(letter);
      return;
    }

    if (name === 'quad' || name === 'qquad' || name === 'enspace' || name === 'thinspace' ||
        name === 'negthinspace' || name === 'space') {
      this.append(' ');
      return;
    }

    if (name === 'item') return;

    this.unknownCommand();
  }

  private citation(name: string): void {
    const optionals = readOptionalArgs(this.source, skipWhitespace(this.source, this.index, 0), 2);
    let cursor = skipWhitespace(this.source, optionals.end);
    const keysGroup = readGroup(this.source, cursor);
    if (!keysGroup) {
      this.index = optionals.end;
      return;
    }
    cursor = keysGroup.end;
    this.index = cursor;

    const keys = keysGroup.content
      .split(',')
      .map((key) => key.trim().replace(/^\\/, ''))
      .filter((key) => key.length > 0);
    if (keys.length === 0) return;

    const locator = optionals.values
      .map((value) => value.trim())
      .filter(Boolean)
      .pop() ?? null;

    const mode = NARRATIVE_CITES.has(name) ? 'narrative' : 'parenthetical';
    this.push({ type: 'citation', attrs: { keys, mode, locator } });
  }

  private crossReference(): void {
    const argument = readArgument(this.source, this.index);
    if (!argument) return;
    this.index = argument.end;

    const raws = argument.content
      .split(',')
      .map((value) => value.trim())
      .filter((value) => value.length > 0);
    if (raws.length === 0) return;

    raws.forEach((raw, index) => {
      const resolved = resolveLabel(raw, this.ctx);
      if (index === 0) this.stripReferenceName(resolved.kind);
      else this.append(', ');
      this.push({
        type: 'crossRef',
        attrs: { target: resolved.label, format: 'number' },
      });
    });
  }

  /**
   * Remove o nome do tipo antes da referência ("Figura \ref{…}"), porque o nó
   * da referência já exibe "Figura N" por conta própria.
   */
  private stripReferenceName(kind: LatexLabelKind): void {
    const names = REFERENCE_NAMES[kind];
    if (!names || !this.buffer) return;

    const suffix = this.buffer.replace(/[ \t\u00A0]+$/u, '');
    const lower = suffix.toLowerCase();
    for (const name of names) {
      if (!lower.endsWith(name.toLowerCase())) continue;
      const before = suffix.slice(0, suffix.length - name.length);
      if (before && !/[\s(\[\u00A0]$/u.test(before)) continue;
      this.buffer = before;
      return;
    }
  }

  private unknownCommand(): void {
    let cursor = this.index;
    while (this.source.charAt(cursor) === '[') {
      const end = findGroupEnd(this.source, cursor, '[', ']');
      if (end < 0) break;
      cursor = end;
    }
    this.index = cursor;

    for (let count = 0; count < 4; count += 1) {
      const group = readGroup(this.source, this.index);
      if (!group) break;
      this.index = group.end;
      this.sub(group.content, this.marks);
    }
  }
}

function parseInline(source: string, ctx: ParseContext, marks: MarkState = {}): DocNode[] {
  return new InlineParser(source, ctx, marks).parse();
}

// ---------------------------------------------------------------------------
// Blocos
// ---------------------------------------------------------------------------

interface EnvironmentResult {
  nodes: DocNode[];
  end: number;
}

/** Localiza o `\end{ambiente}` correspondente, respeitando aninhamento. */
function findEnvironmentEnd(
  source: string,
  from: number,
  env: string,
): { start: number; end: number } | null {
  const beginToken = `\\begin{${env}}`;
  const endToken = `\\end{${env}}`;
  let depth = 1;
  let index = from;

  while (index < source.length) {
    const nextBegin = source.indexOf(beginToken, index);
    const nextEnd = source.indexOf(endToken, index);
    if (nextEnd < 0) return null;
    if (nextBegin >= 0 && nextBegin < nextEnd) {
      depth += 1;
      index = nextBegin + beginToken.length;
      continue;
    }
    depth -= 1;
    if (depth === 0) return { start: nextEnd, end: nextEnd + endToken.length };
    index = nextEnd + endToken.length;
  }
  return null;
}

function paragraphNode(source: string, ctx: ParseContext): DocNode | null {
  const normalized = source.replace(/[ \t]+/g, ' ').trim();
  if (!normalized) return null;
  const content = parseInline(normalized, ctx);
  if (content.length === 0) return null;
  return { type: 'paragraph', content };
}

function parseHeading(
  source: string,
  start: number,
  ctx: ParseContext,
): { node: DocNode | null; end: number } {
  const match = /^\\(chapter|section|subsection|subsubsection)(?![A-Za-z])\*?/.exec(source.slice(start));
  if (!match) return { node: null, end: start + 1 };

  const levels: Record<string, number> = {
    chapter: 1, section: 2, subsection: 3, subsubsection: 4,
  };
  const level = levels[match[1] ?? ''] ?? 2;
  let index = start + match[0].length;

  // Título curto opcional: \section[Curto]{Completo}
  index = skipWhitespace(source, index);
  index = readOptionalArgs(source, index, 1).end;
  index = skipWhitespace(source, index);

  let titleSource = '';
  const group = readGroup(source, index);
  if (group) {
    titleSource = group.content;
    index = group.end;
  } else {
    const lineEnd = source.indexOf('\n', index);
    titleSource = source.slice(index, lineEnd < 0 ? source.length : lineEnd);
    index = lineEnd < 0 ? source.length : lineEnd;
  }

  const rawLabels: string[] = [];
  titleSource = titleSource.replace(/\\label\s*\{([^{}]*)\}/g, (_match, raw: string) => {
    rawLabels.push(raw);
    return '';
  });

  // `\label` logo depois do título.
  for (let guard = 0; guard < 3; guard += 1) {
    const cursor = skipWhitespace(source, index);
    const label = /^\\label\s*\{([^{}]*)\}/.exec(source.slice(cursor));
    if (!label) break;
    rawLabels.push(label[1] ?? '');
    index = cursor + label[0].length;
  }

  const content = parseInline(titleSource.trim(), ctx);
  const title = textOf(content).replace(/\s+/g, ' ').trim();

  let label: string | null = null;
  for (const raw of rawLabels) {
    const clean = raw.trim();
    if (!clean) continue;
    label = ctx.labels.get(clean)?.label ?? uniqueLabel(normalizeLatexLabel(clean, 'section'), ctx.usedLabels);
    break;
  }
  if (!label && title) label = uniqueLabel(sectionLabel(title), ctx.usedLabels);

  if (!title && !label) return { node: null, end: index };

  return {
    node: {
      type: 'heading',
      attrs: { level, label },
      ...(content.length > 0 ? { content } : {}),
    },
    end: index,
  };
}

/** Divide o corpo de um ambiente de lista nos `\item` de primeiro nível. */
function parseList(body: string, ordered: boolean, start: number, ctx: ParseContext): DocNode {
  const items: DocNode[] = [];
  let current: string | null = null;
  let depth = 0;
  let braceDepth = 0;
  let index = 0;

  const pushCurrent = () => {
    if (current === null) return;
    const source = current.replace(/^\s*\[[^\]]*\]/, '').trim();
    current = null;
    const content = parseBlocks(source, ctx);
    items.push({
      type: 'listItem',
      content: content.length > 0 ? content : [{ type: 'paragraph' }],
    });
  };

  while (index < body.length) {
    const char = body.charAt(index);
    if (char === '\\') {
      const match = /^\\(begin|end)\s*\{([^{}]*)\}/.exec(body.slice(index));
      if (match) {
        if (match[1] === 'begin') depth += 1;
        else depth = Math.max(0, depth - 1);
        if (current !== null) current += match[0];
        index += match[0].length;
        continue;
      }
      const item = /^\\item\b/.exec(body.slice(index));
      if (item && depth === 0 && braceDepth === 0) {
        pushCurrent();
        current = '';
        index += item[0].length;
        continue;
      }
      if (current !== null) current += char;
      index += 1;
      continue;
    }
    if (char === '{') braceDepth += 1;
    else if (char === '}') braceDepth = Math.max(0, braceDepth - 1);
    if (current !== null) current += char;
    index += 1;
  }
  pushCurrent();

  if (items.length === 0) {
    return {
      type: ordered ? 'orderedList' : 'bulletList',
      content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
    };
  }

  return {
    type: ordered ? 'orderedList' : 'bulletList',
    ...(ordered && start > 1 ? { attrs: { start } } : {}),
    content: items,
  };
}

function parseMathEnvironment(body: string, env: string, ctx: ParseContext): DocNode | null {
  const rawLabels: string[] = [];
  let latex = body
    .replace(/\\label\s*\{([^{}]*)\}/g, (_match, raw: string) => {
      rawLabels.push(raw);
      return '';
    })
    .replace(/\\(?:nonumber|notag)\b/g, '')
    .replace(/\\intertext\s*\{[^{}]*\}/g, '')
    .trim();

  if (!latex) return null;

  const lower = env.toLowerCase().replace(/\*$/, '');
  if (lower === 'align' || lower === 'alignat' || lower === 'eqnarray' || lower === 'flalign') {
    latex = `\\begin{aligned}\n${latex}\n\\end{aligned}`;
  } else if (lower === 'gather' || lower === 'multline') {
    latex = `\\begin{gathered}\n${latex}\n\\end{gathered}`;
  }

  let label: string | null = null;
  const raw = rawLabels.find((value) => value.trim().length > 0);
  if (raw) {
    const clean = raw.trim();
    label = ctx.labels.get(clean)?.label ?? uniqueLabel(normalizeLatexLabel(clean, 'equation'), ctx.usedLabels);
  }

  return { type: 'mathBlock', attrs: { latex, label } };
}

/** Largura padrão da figura no editor (% da largura do texto). */
const DEFAULT_FIGURE_WIDTH = 80;

function clampFigureWidth(value: number): number {
  return Math.min(100, Math.max(10, Math.round(value)));
}

/**
 * Largura da figura a partir das opções do `\includegraphics`:
 * `width=0.6\linewidth`, `width=0.6\textwidth`, `width=60%`.
 */
function readFigureWidth(options: readonly string[]): number {
  for (const option of options) {
    const match = /(?:^|,)\s*width\s*=\s*([^,]+)/i.exec(option);
    const value = (match?.[1] ?? '').trim();
    if (!value) continue;

    const percent = /^(\d+(?:\.\d+)?)\s*%$/.exec(value);
    if (percent?.[1]) return clampFigureWidth(Number(percent[1]));

    const bareWidth = /^\\(?:linewidth|textwidth|columnwidth|hsize)$/.exec(value);
    if (bareWidth) return 100;

    const fraction = /^(\d*\.?\d+)\s*\\(?:linewidth|textwidth|columnwidth|hsize)\b/.exec(value);
    if (fraction?.[1]) return clampFigureWidth(Number(fraction[1]) * 100);
  }
  return DEFAULT_FIGURE_WIDTH;
}

interface IncludeGraphics {
  /** Caminho como escrito no trecho (`figuras/arquitetura.png`). */
  filename: string;
  width: number;
  end: number;
}

/** Lê um `\includegraphics[opções]{arquivo}` que comece em `start`. */
function readIncludeGraphics(source: string, start: number): IncludeGraphics | null {
  const match = /^\\includegraphics\*?/.exec(source.slice(start));
  if (!match) return null;
  const cursor = start + match[0].length;
  const options = readOptionalArgs(source, cursor, 1);
  const argument = readArgument(source, options.end);
  if (!argument) return { filename: '', width: DEFAULT_FIGURE_WIDTH, end: options.end };
  return {
    filename: argument.content.trim(),
    width: readFigureWidth(options.values),
    end: argument.end,
  };
}

/** `fig-arquitetura` a partir de `figuras/Arquitetura do sistema.png`. */
function figureLabelFromFilename(filename: string, used: Set<string>): string {
  const base = (filename.split(/[\\/]/).pop() ?? '').replace(/\.[^.]+$/, '');
  return uniqueLabel(slugLabel('fig', base), used);
}

function figureNode(attrs: {
  caption: string;
  label: string;
  width: number;
}): DocNode {
  return {
    type: 'figure',
    attrs: {
      imageId: '',
      caption: attrs.caption,
      label: attrs.label,
      width: attrs.width,
      source: '',
    },
  };
}

/**
 * `\begin{figure} … \end{figure}`: a imagem não vem no texto colado, então o
 * nó fica sem imagem e o usuário envia o arquivo pelo próprio cartão.
 */
function parseFigure(body: string, ctx: ParseContext): DocNode[] {
  const caption = findCommandArgument(body, ['caption']);
  const captionText = caption
    ? textOf(parseInline(caption.content.trim(), ctx)).replace(/\s+/g, ' ').trim()
    : '';

  const rawLabel = (/\\label\s*\{([^{}]*)\}/.exec(body)?.[1] ?? '').trim();
  let label = '';
  if (rawLabel) {
    label = ctx.labels.get(rawLabel)?.label
      ?? uniqueLabel(normalizeLatexLabel(rawLabel, 'figure'), ctx.usedLabels);
  }

  const graphicsStart = body.search(/\\includegraphics\b/);
  const graphics = graphicsStart >= 0 ? readIncludeGraphics(body, graphicsStart) : null;

  if (!label) {
    if (captionText) label = uniqueLabel(slugLabel('fig', captionText), ctx.usedLabels);
    else if (graphics?.filename) label = figureLabelFromFilename(graphics.filename, ctx.usedLabels);
  }

  return [
    figureNode({
      caption: captionText,
      label,
      width: graphics?.width ?? DEFAULT_FIGURE_WIDTH,
    }),
  ];
}

interface TabularRow {
  cells: DocNode[][];
}

function cleanCellSource(cell: string): string {
  let out = cell;
  // \multicolumn{n}{spec}{texto} e \multirow{n}{largura}{texto}: só o texto importa.
  out = out.replace(
    /\\(?:multicolumn|multirow)\s*\{[^{}]*\}\s*\{[^{}]*\}\s*/g,
    '',
  );
  out = out.replace(/\\(?:hline|toprule|midrule|bottomrule|addlinespace|endhead|endfirsthead|endfoot|endlastfoot)\b/g, ' ');
  out = out.replace(/\\cline\s*\{[^{}]*\}/g, ' ');
  out = out.replace(/\\cmidrule\s*(?:\([^)]*\))?\s*\{[^{}]*\}/g, ' ');
  out = out.replace(/\\rowcolor\s*\{[^{}]*\}/g, ' ');
  return out.trim();
}

function parseTabularRows(body: string, ctx: ParseContext): TabularRow[] {
  const cleaned = body
    .replace(/\\(?:hline|toprule|midrule|bottomrule|addlinespace|endhead|endfirsthead|endfoot|endlastfoot)\b/g, ' ')
    .replace(/\\cline\s*\{[^{}]*\}/g, ' ')
    .replace(/\\cmidrule\s*(?:\([^)]*\))?\s*\{[^{}]*\}/g, ' ')
    .replace(/\\rowcolor\s*\{[^{}]*\}/g, ' ');
  const rows = splitTopLevel(cleaned, '\\\\');

  const out: TabularRow[] = [];
  for (const row of rows) {
    const source = row.replace(/^\s*\[[^\]]*\]/, '').trim();
    if (!source) continue;
    const cells = splitTopLevel(source, '&').map((cell) => {
      const text = cleanCellSource(cell);
      return parseInline(text, ctx);
    });
    out.push({ cells });
  }
  return out;
}

/** Remove a indentação comum das linhas (a do trecho colado dentro do texto). */
function dedent(text: string): string {
  const lines = text.split('\n');
  while (lines.length > 0 && (lines[0] ?? '').trim().length === 0) lines.shift();
  while (lines.length > 0 && (lines[lines.length - 1] ?? '').trim().length === 0) lines.pop();
  const indents = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0);
  const common = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((line) => line.slice(common)).join('\n');
}

function cellNode(content: DocNode[], type: 'tableHeader' | 'tableCell'): DocNode {
  return {
    type,
    content: [{ type: 'paragraph', ...(content.length > 0 ? { content } : {}) }],
  };
}

function parseTable(body: string, ctx: ParseContext, ownRows = false): DocNode[] {
  const caption = findCommandArgument(body, ['caption']);
  const source = findCommandArgument(body, ['fonte', 'source']);

  const labelMatch = /\\label\s*\{([^{}]*)\}/.exec(body);
  let label: string | null = null;
  if (labelMatch?.[1]) {
    const raw = labelMatch[1].trim();
    label = ctx.labels.get(raw)?.label ?? uniqueLabel(normalizeLatexLabel(raw, 'table'), ctx.usedLabels);
  }

  let rows: TabularRow[];
  if (ownRows) {
    rows = parseTabularRows(body, ctx);
  } else {
    const tabular = findEnvironment(body, ['tabular', 'tabular*', 'tabularx', 'longtable', 'array']);
    if (!tabular) {
      const captionContent = caption ? parseInline(caption.content.trim(), ctx) : [];
      if (captionContent.length === 0) return [];
      return [{ type: 'paragraph', content: captionContent }];
    }
    rows = parseTabularRows(tabular.body, ctx);
  }

  if (rows.length === 0) return [];

  const columns = Math.max(...rows.map((row) => row.cells.length));
  const matrix = rows.map((row) => {
    const cells = [...row.cells];
    while (cells.length < columns) cells.push([]);
    return cells;
  });

  const header = matrix[0] ?? [];
  const tableRows: DocNode[] = [
    { type: 'tableRow', content: header.map((cell) => cellNode(cell, 'tableHeader')) },
    ...matrix.slice(1).map((row) => ({
      type: 'tableRow',
      content: row.map((cell) => cellNode(cell, 'tableCell')),
    })),
  ];

  const captionText = caption ? textOf(parseInline(caption.content.trim(), ctx)).trim() : '';
  const sourceText = source ? textOf(parseInline(source.content.trim(), ctx)).trim() : '';

  return [
    {
      type: 'table',
      attrs: {
        caption: captionText,
        label,
        source: sourceText,
        variant: 'table',
      },
      content: tableRows,
    },
  ];
}

interface FoundEnvironment {
  body: string;
  end: number;
}

/** Primeiro ambiente da lista encontrado em `source` (sem variantes com `*`). */
function findEnvironment(source: string, names: readonly string[]): FoundEnvironment | null {
  for (const name of names) {
    const token = `\\begin{${name}}`;
    const start = source.indexOf(token);
    if (start < 0) continue;

    let cursor = start + token.length;
    cursor = readOptionalArgs(source, cursor, 2).end;
    const required = ENVIRONMENT_ARGUMENTS[name] ?? 0;
    for (let count = 0; count < required; count += 1) {
      const index = skipWhitespace(source, cursor);
      const group = readGroup(source, index);
      if (!group) break;
      cursor = group.end;
    }

    const end = findEnvironmentEnd(source, cursor, name);
    if (!end) continue;
    return { body: source.slice(cursor, end.start), end: end.end };
  }
  return null;
}

function parseCodeBlock(body: string, language: string | null, lineNumbers = false): DocNode {
  const content = dedent(body);
  return {
    type: 'codeBlock',
    // A linguagem do LaTeX vem como nome de sintaxe (`Python`, `C++`, `sh`);
    // o contrato guarda o id de CODE_LANGUAGES (null = texto simples).
    attrs: { language: normalizeCodeLanguage(language), lineNumbers },
    ...(content ? { content: [{ type: 'text', text: content }] } : {}),
  };
}

function parseEnvironment(source: string, start: number, ctx: ParseContext): EnvironmentResult {
  const match = /^\\begin\s*\{([^{}]*)\}/.exec(source.slice(start));
  if (!match) return { nodes: [], end: start + 1 };

  const env = (match[1] ?? '').trim();
  const lower = env.toLowerCase().replace(/\*$/, '');

  let cursor = start + match[0].length;
  const optionals = readOptionalArgs(source, cursor, 2);
  cursor = optionals.end;

  const required = ENVIRONMENT_ARGUMENTS[env.toLowerCase()] ?? 0;
  const extra: string[] = [];
  for (let count = 0; count < required; count += 1) {
    const index = skipWhitespace(source, cursor);
    const group = readGroup(source, index);
    if (!group) break;
    extra.push(group.content);
    cursor = group.end;
  }

  const bodyEnd = findEnvironmentEnd(source, cursor, env);
  const end = bodyEnd ? bodyEnd.end : source.length;
  const body = bodyEnd ? source.slice(cursor, bodyEnd.start) : source.slice(cursor);

  switch (lower) {
    case 'document':
    case 'center':
    case 'flushleft':
    case 'flushright':
    case 'minipage':
    case 'multicols':
    case 'adjustbox':
    case 'landscape':
    case 'small':
    case 'footnotesize':
    case 'smaller':
    case 'abstract':
    case 'resumo':
      return { nodes: parseBlocks(body, ctx), end };

    case 'itemize':
    case 'description': {
      const list = parseList(body, false, 1, ctx);
      return { nodes: [list], end };
    }

    case 'enumerate': {
      const startValue = readEnumerateStart(optionals.values);
      return { nodes: [parseList(body, true, startValue, ctx)], end };
    }

    case 'quote':
    case 'quotation': {
      const blocks = parseBlocks(body, ctx);
      return {
        nodes: [{ type: 'blockquote', content: blocks.length > 0 ? blocks : [{ type: 'paragraph' }] }],
        end,
      };
    }

    case 'verbatim':
    case 'lstlisting':
    case 'minted':
    case 'alltt': {
      const language = env === 'minted'
        ? (extra[0] ?? '').trim() || null
        : readListingLanguage(optionals.values);
      // `numbers=left` (lstlisting) e `linenos` (minted) ligam a numeração;
      // `verbatim` não tem opções, então o bloco fica sem números.
      const lineNumbers = env === 'minted'
        ? hasMintedLineNumbers(optionals.values)
        : hasListingLineNumbers(optionals.values);
      return { nodes: [parseCodeBlock(body, language, lineNumbers)], end };
    }

    case 'comment':
      return { nodes: [], end };

    case 'figure':
      return { nodes: parseFigure(body, ctx), end };

    case 'table':
      return { nodes: parseTable(body, ctx), end };

    case 'tabular':
    case 'tabularx':
    case 'longtable':
    case 'array':
      return { nodes: parseTable(body, ctx, true), end };

    case 'thebibliography':
      return { nodes: parseBibliography(body, ctx), end };

    case 'equation':
    case 'align':
    case 'alignat':
    case 'gather':
    case 'multline':
    case 'eqnarray':
    case 'displaymath':
    case 'flalign':
    case 'math': {
      const node = parseMathEnvironment(body, env, ctx);
      return { nodes: node ? [node] : [], end };
    }

    default:
      return { nodes: parseBlocks(body, ctx), end };
  }
}

function readEnumerateStart(optionals: string[]): number {
  for (const value of optionals) {
    const match = /(?:^|,)\s*start\s*=\s*(\d+)/.exec(value);
    if (match?.[1]) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return 1;
}

function readListingLanguage(optionals: string[]): string | null {
  for (const value of optionals) {
    const match = /(?:^|,)\s*language\s*=\s*\{?([A-Za-z0-9+#-]+)\}?/.exec(value);
    if (match?.[1]) return match[1];
  }
  return null;
}

/** `lstlisting` com `numbers=left` (ou `lines=left`) numera as linhas. */
function hasListingLineNumbers(optionals: string[]): boolean {
  return optionals.some((value) => /(?:^|,)\s*(?:numbers|lines)\s*=\s*left\b/.test(value));
}

/** `minted` numera as linhas com a opção `linenos` (ou `linenos=true`). */
function hasMintedLineNumbers(optionals: string[]): boolean {
  return optionals.some((value) => /(?:^|,)\s*linenos(?:\s*=\s*true)?\s*(?:,|$)/.test(value));
}

function parseBibliography(body: string, ctx: ParseContext): DocNode[] {
  const parts = body.split(/\\bibitem\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}/);
  const nodes: DocNode[] = [];
  for (const part of parts) {
    const source = part.replace(/\s+/g, ' ').trim();
    if (!source) continue;
    const node = paragraphNode(source, ctx);
    if (node) nodes.push(node);
  }
  return nodes;
}

/** Maths em bloco com `$$ … $$`. */
function parseDollarMath(
  source: string,
  start: number,
  ctx: ParseContext,
): { node: DocNode | null; end: number } {
  const end = source.indexOf('$$', start + 2);
  if (end < 0) return { node: null, end: start + 2 };
  const node = parseMathEnvironment(source.slice(start + 2, end), 'displaymath', ctx);
  return { node, end: end + 2 };
}

/** Maths em bloco com `\\[ … \\]`. */
function parseBracketMath(
  source: string,
  start: number,
  ctx: ParseContext,
): { node: DocNode | null; end: number } {
  const end = source.indexOf('\\]', start + 2);
  if (end < 0) return { node: null, end: start + 2 };
  const node = parseMathEnvironment(source.slice(start + 2, end), 'displaymath', ctx);
  return { node, end: end + 2 };
}

function parseBlocks(source: string, ctx: ParseContext): DocNode[] {
  const nodes: DocNode[] = [];
  let buffer = '';
  let index = 0;

  const flush = () => {
    const raw = buffer;
    buffer = '';
    const node = paragraphNode(raw, ctx);
    if (node) nodes.push(node);
  };

  while (index < source.length) {
    const char = source.charAt(index);

    if (char === '\n') {
      const blank = /^\n[ \t]*\n[ \t]*/.exec(source.slice(index));
      if (blank) {
        flush();
        index += blank[0].length;
        continue;
      }
      buffer += ' ';
      index += 1;
      continue;
    }

    if (char === '\\') {
      const rest = source.slice(index);

      if (/^\\begin\s*\{/.test(rest)) {
        flush();
        const environment = parseEnvironment(source, index, ctx);
        nodes.push(...environment.nodes);
        index = environment.end;
        continue;
      }

      const endMatch = /^\\end\s*\{[^{}]*\}/.exec(rest);
      if (endMatch) {
        index += endMatch[0].length;
        continue;
      }

      if (/^\\(chapter|section|subsection|subsubsection)(?![A-Za-z])\*?/.test(rest)) {
        flush();
        const heading = parseHeading(source, index, ctx);
        if (heading.node) nodes.push(heading.node);
        index = heading.end;
        continue;
      }

      const graphics = /^\\includegraphics\*?/.exec(rest);
      if (graphics) {
        // `\includegraphics` fora de `figure`: também é uma figura à espera da imagem.
        const parsed = readIncludeGraphics(source, index);
        if (parsed) {
          flush();
          nodes.push(
            figureNode({
              caption: '',
              label: parsed.filename ? figureLabelFromFilename(parsed.filename, ctx.usedLabels) : '',
              width: parsed.width,
            }),
          );
          index = parsed.end;
          continue;
        }
      }

      const item = /^\\item\b/.exec(rest);
      if (item) {
        flush();
        index += item[0].length;
        continue;
      }

      const par = /^\\par\b/.exec(rest);
      if (par) {
        flush();
        index += par[0].length;
        continue;
      }

      if (rest.startsWith('\\[')) {
        flush();
        const math = parseBracketMath(source, index, ctx);
        if (math.node) nodes.push(math.node);
        index = math.end;
        continue;
      }
    }

    if (char === '$' && source.charAt(index + 1) === '$') {
      flush();
      const math = parseDollarMath(source, index, ctx);
      if (math.node) nodes.push(math.node);
      index = math.end;
      continue;
    }

    buffer += char;
    index += 1;
  }

  flush();
  return nodes;
}

// ---------------------------------------------------------------------------
// Níveis de título
// ---------------------------------------------------------------------------

/** O nível 1 é o título do capítulo do editMytex; o trecho colado começa no 2. */
const PASTED_HEADING_MIN = 2;
const PASTED_HEADING_MAX = 4;

function headingLevelOf(node: DocNode): number {
  const raw = node.attrs?.level;
  const level = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(level) ? Math.trunc(level) : 1;
}

/**
 * Desloca os títulos do trecho para que o mais alto vire nível 2.
 *
 * Assim `\chapter` + `\section` viram 2 + 3, um trecho só com `\section` fica
 * em 2 e os níveis mais profundos param em 4 — nenhum título colado ocupa o
 * lugar do título do capítulo.
 */
function shiftPastedHeadings(nodes: DocNode[]): DocNode[] {
  const levels: number[] = [];
  const collect = (list: DocNode[]): void => {
    for (const node of list) {
      if (node.type === 'heading') levels.push(headingLevelOf(node));
      if (node.content) collect(node.content);
    }
  };
  collect(nodes);
  if (levels.length === 0) return nodes;

  const shift = PASTED_HEADING_MIN - Math.min(...levels);
  const apply = (list: DocNode[]): DocNode[] =>
    list.map((node) => {
      const next: DocNode = { ...node };
      if (node.type === 'heading') {
        const level = headingLevelOf(node) + shift;
        next.attrs = {
          ...(node.attrs ?? {}),
          level: Math.min(PASTED_HEADING_MAX, Math.max(PASTED_HEADING_MIN, level)),
        };
      }
      if (node.content) next.content = apply(node.content);
      return next;
    });
  return apply(nodes);
}

// ---------------------------------------------------------------------------
// Entrada principal
// ---------------------------------------------------------------------------

/**
 * Converte um trecho LaTeX no documento do editor.
 *
 * Nunca lança exceção: chaves desbalanceadas, ambientes desconhecidos e
 * comandos inventados degradam para texto limpo.
 */
export function latexToDoc(input: string, options: LatexToDocOptions = {}): LatexToDocResult {
  const ctx: ParseContext = {
    labels: new Map(),
    usedLabels: new Set(options.existingLabels ?? []),
  };

  let content: DocNode[] = [];
  try {
    const source = prepareSource(input ?? '');
    registerLabels(source, ctx);
    content = shiftPastedHeadings(parseBlocks(source, ctx));
  } catch {
    // Chaves desbalanceadas ou ambiente truncado: degrada para texto limpo.
    content = degradeToParagraphs(input ?? '');
  }

  return { doc: { type: 'doc', content } };
}
