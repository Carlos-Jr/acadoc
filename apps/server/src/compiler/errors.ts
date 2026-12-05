import {
  t,
  decodeLatexText,
  type CompileErrorCharacter,
  type CompileErrorDetails,
  type CompileErrorLocation,
} from '@editmytex/shared';

const ENGINE_NOT_FOUND =
  t('O motor de PDF não foi encontrado. Verifique a instalação do pdflatex, do XeLaTeX ou do Tectonic.');

/** Ocorrências do caractere listadas nos detalhes. */
const MAX_OCCURRENCES = 20;
/** Caracteres de cada lado do ponto do erro no trecho mostrado. */
const EXCERPT_RADIUS = 80;
/** Linhas do registro guardadas em `latexError`. */
const MAX_LATEX_ERROR_LINES = 24;

export interface FriendlyErrorInput {
  /** Saída combinada (stdout + stderr) da ferramenta que falhou. */
  log: string;
  timedOut: boolean;
  /** `true` quando o executável não pôde ser iniciado. */
  spawnFailed: boolean;
  /** Ferramenta que falhou ao iniciar. */
  tool?: 'pandoc' | 'engine';
  /** Etapa que falhou. */
  stage?: 'tex' | 'pdf';
  /** `.tex` intermediário, quando existir. */
  tex?: string;
  /** Capítulos do projeto, para ligar o título encontrado no `.tex` ao capítulo. */
  chapters?: Array<{ id: string; title: string }>;
}

export interface CompileErrorReport {
  /** Mensagem curta para o usuário. */
  message: string;
  /** Onde e por que falhou; `null` quando não há o que detalhar. */
  details: CompileErrorDetails | null;
}

/** Traduz a falha do Pandoc/LaTeX em uma mensagem curta para o usuário. */
export function friendlyCompileError(input: FriendlyErrorInput): string {
  return describeCompileError(input).message;
}

/**
 * Traduz a falha do Pandoc/LaTeX em uma mensagem para o usuário e nos
 * detalhes que a interface e o Assistente usam para apontar o problema:
 * capítulo, trecho do texto, caractere e o erro como o LaTeX relatou.
 */
export function describeCompileError(input: FriendlyErrorInput): CompileErrorReport {
  if (input.timedOut) {
    return {
      message: t('A geração do PDF demorou demais e foi interrompida. Tente novamente.'),
      details: null,
    };
  }

  if (input.spawnFailed) {
    return {
      message: input.tool === 'engine'
        ? ENGINE_NOT_FOUND
        : t('O Pandoc não foi encontrado. Verifique a instalação do Pandoc.'),
      details: null,
    };
  }

  const log = withoutEngineWarnings(input.log);
  const lower = log.toLowerCase();
  const latexError = latexErrorExcerpt(log);
  const character = unicodeCharacter(log);
  const doc = input.tex ? new TexDocument(input.tex, input.chapters ?? []) : null;
  const index = doc ? doc.errorLineIndex(log, character) : null;
  const location = doc && index !== null
    ? doc.locationAt(index, character ? doc.lines[index]!.indexOf(character.char) : doc.errorColumn(index, log), character)
    : null;
  const where = whereText(location);
  const excerpt = location?.excerpt ? t(' Trecho: "{excerpt}".', { excerpt: location.excerpt }) : '';

  const report = (message: string): CompileErrorReport => ({
    message,
    details: { location, character: null, occurrences: [], latexError },
  });

  if (!/pdf-engine/.test(lower)
    && /(imagem|image|\.png|\.jpe?g|\.gif|\.pdf|\.eps|images\/)/.test(lower)
    && /(not found|não encontrad|no such file|cannot find|can't find|could not fetch|cannot fetch|does not exist)/.test(lower)) {
    return report(t('Imagem não encontrada{where}. Verifique se todas as figuras do documento ainda estão disponíveis.', { where }));
  }

  if (/(xelatex|tectonic|lualatex|pdflatex).*(not found|não encontrad)|(not found|não encontrad).*(xelatex|tectonic|lualatex|pdflatex)/.test(lower)) {
    return { message: ENGINE_NOT_FOUND, details: null };
  }

  if (/--pdf-engine|pdf engine/.test(lower) && /(must be one of|unknown|not found|does not exist|inválid)/.test(lower)) {
    return { message: ENGINE_NOT_FOUND, details: null };
  }

  if (/font.*not found|fontspec error|the font .* cannot be found/.test(lower)) {
    return report(t('Uma fonte necessária para gerar o PDF não foi encontrada. Verifique a instalação das fontes do sistema.'));
  }

  // Caractere sem representação na codificação usada pelo motor.
  if (character || /unicode character|not set up for use with latex/.test(lower)) {
    const occurrences = doc && character ? doc.occurrencesOf(character) : [];
    return {
      message: unicodeMessage(character, location, occurrences.length),
      details: { location, character, occurrences, latexError },
    };
  }

  if (/(file|package|class).*(not found|não encontrad)|can't find file|cannot find file|\.sty' not found|\.cls' not found/.test(lower)) {
    return report(t('Um recurso necessário para gerar o PDF (pacote LaTeX) não foi encontrado. Verifique a instalação do TeX Live.'));
  }

  if (input.stage === 'pdf' && /createprocess|posix_spawn|does not exist|no such file|cannot execute|could not execute/.test(lower)) {
    return { message: ENGINE_NOT_FOUND, details: null };
  }

  if (/undefined control sequence|command .* undefined|missing \$ inserted|runaway argument|extra \}|paragraph ended before|misplaced alignment|double superscript|double subscript/.test(lower)) {
    const equation = /equation|math|missing \$|\\label|\\begin\{equation\}/.test(lower)
      || (doc !== null && index !== null && doc.isNearEquation(index));

    if (equation) {
      return report(t('Uma equação contém um comando inválido{where}.{excerpt} Revise a equação e tente novamente.', { where, excerpt }));
    }

    return report(t('O texto contém um comando que não pôde ser interpretado{where}.{excerpt} Revise o conteúdo e tente novamente.', { where, excerpt }));
  }

  if (/latex error|package .* error|emergency stop|fatal error/.test(lower)) {
    return report(t('Não foi possível gerar o PDF{where}.{excerpt} Verifique o conteúdo do documento.', { where, excerpt }));
  }

  return report(t('Não foi possível gerar o PDF. O registro completo da compilação foi salvo para consulta.'));
}

// ---------------------------------------------------------------------------
// Mensagens
// ---------------------------------------------------------------------------

function whereText(location: CompileErrorLocation | null): string {
  if (!location) return '';
  if (location.area === 'front') return t(' nas informações do documento (capa, resumo ou elementos pré-textuais)');
  if (location.area === 'references') return t(' nas referências bibliográficas');
  if (!location.chapter) return '';
  const section = location.section ? t(', seção "{section}"', { section: location.section }) : '';
  return t(' no capítulo "{chapter}"{section}', { chapter: location.chapter, section });
}

function unicodeMessage(
  character: CompileErrorCharacter | null,
  location: CompileErrorLocation | null,
  occurrences: number,
): string {
  const where = whereText(location);
  const excerpt = location?.excerpt ? t(' Trecho: "{excerpt}".', { excerpt: location.excerpt }) : '';
  const more = occurrences > 1 ? t(' Ele aparece em {occurrences} trechos do documento.', { occurrences }) : '';

  if (!character) {
    return t('O texto contém um caractere que não pôde ser representado no PDF{where}.{excerpt} Substitua-o por um caractere comum e tente novamente.', { where, excerpt });
  }

  const description = [character.codePoint, character.name].filter(Boolean).join(', ');
  if (character.invisible) {
    return t('O texto contém um caractere invisível ({description}) que não pôde ser representado no PDF{where}.{excerpt}{more} Apague o trecho e digite-o novamente, ou use "Mostrar no texto" para localizá-lo.', { description, where, excerpt, more });
  }

  return t('O caractere "{char}" ({description}) não pôde ser representado no PDF{where}.{excerpt}{more} Substitua-o por um caractere comum (ou use a formatação do editor, como sobrescrito ou equação) e tente novamente.', { char: character.char, description, where, excerpt, more });
}

// ---------------------------------------------------------------------------
// Registro do motor
// ---------------------------------------------------------------------------

/**
 * Remove avisos do motor que não são erros de compilação.
 *
 * O fvextra (quebra de linhas dos blocos de código) carrega o `lineno.sty`,
 * que o XeTeX lê com um byte fora do UTF-8 e avisa a cada compilação
 * ("Invalid UTF-8 byte or sequence"). O aviso não altera o PDF e não pode ser
 * confundido com um caractere que o texto não conseguiu representar.
 */
function withoutEngineWarnings(log: string): string {
  if (!log.includes('Invalid UTF-8 byte')) return log;
  return log
    .split('\n')
    .filter((line) => !/\.sty:\d+: Invalid UTF-8 byte or sequence/.test(line))
    .join('\n');
}

/**
 * O erro como o LaTeX o relatou: do primeiro `! …` até o contexto `l.NNN`
 * (e a linha seguinte, que traz o resto do texto). Sem `!`, as últimas linhas
 * da saída, sem os avisos de opção obsoleta do Pandoc.
 */
export function latexErrorExcerpt(log: string): string | null {
  const lines = log.replace(/\r\n?/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.startsWith('! '));

  let picked: string[];
  if (start >= 0) {
    picked = [];
    for (let index = start; index < lines.length && picked.length < MAX_LATEX_ERROR_LINES; index += 1) {
      const line = lines[index]!;
      picked.push(line);
      if (/^l\.\d+/.test(line)) {
        const next = lines[index + 1];
        if (next !== undefined && next.trim() !== '') picked.push(next);
        break;
      }
    }
  } else {
    picked = lines
      .filter((line) => line.trim() !== '' && !/^\[WARNING\] Deprecated/.test(line))
      .slice(-12);
  }

  const text = picked
    .map((line) => line.replace(/\s+$/, ''))
    // "[falhou]" é a marca do próprio editMytex no registro, não do LaTeX.
    .filter((line) => line !== '[falhou]')
    // As linhas só de espaços que o TeX imprime no contexto não dizem nada.
    .filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''))
    .join('\n')
    .trim();
  return text === '' ? null : text;
}

/** Caractere citado em "Unicode character X (U+XXXX)". */
function unicodeCharacter(log: string): CompileErrorCharacter | null {
  const match = /unicode character\s.*?\(U\+([0-9A-F]{4,6})\)/i.exec(log);
  if (!match) return null;
  const code = Number.parseInt(match[1]!, 16);
  if (!Number.isFinite(code) || code > 0x10ffff) return null;
  return describeCharacter(String.fromCodePoint(code));
}

export function describeCharacter(char: string): CompileErrorCharacter {
  const code = char.codePointAt(0) ?? 0;
  return {
    char,
    codePoint: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
    name: characterName(code),
    invisible: isInvisible(code),
  };
}

const SUPERSCRIPT_NAMES: Record<number, string> = {
  0x207a: t('sinal de mais sobrescrito'),
  0x207b: t('sinal de menos sobrescrito'),
  0x207c: t('sinal de igual sobrescrito'),
  0x207d: t('parêntese sobrescrito'),
  0x207e: t('parêntese sobrescrito'),
  0x207f: t('letra n sobrescrita'),
  0x2071: t('letra i sobrescrita'),
  0x208a: t('sinal de mais subscrito'),
  0x208b: t('sinal de menos subscrito'),
  0x208c: t('sinal de igual subscrito'),
  0x208d: t('parêntese subscrito'),
  0x208e: t('parêntese subscrito'),
};

const CHARACTER_NAMES: Record<number, string> = {
  0x00a0: t('espaço não separável'),
  0x00ad: t('hífen condicional'),
  0x200b: t('espaço de largura zero'),
  0x200c: t('separador de largura zero'),
  0x200d: t('união de largura zero'),
  0x200e: t('marca de direção da esquerda para a direita'),
  0x200f: t('marca de direção da direita para a esquerda'),
  0x2028: t('separador de linha'),
  0x2029: t('separador de parágrafo'),
  0x202f: t('espaço estreito não separável'),
  0x2060: t('união de palavras'),
  0xfeff: t('marca de ordem de bytes (BOM)'),
  0xfffd: t('caractere de substituição (texto corrompido)'),
  0x2009: t('espaço fino'),
  0x200a: t('espaço capilar'),
  0x2002: t('espaço médio'),
  0x2003: t('espaço largo'),
  0x2212: t('sinal de menos'),
  0x2032: t('linha (minuto)'),
  0x2033: t('linha dupla (segundo)'),
  0x2713: t('sinal de visto'),
  0x2717: t('sinal de xis'),
  0x2022: 'marcador',
  0x25cf: t('círculo preto'),
  0x2605: 'estrela',
};

function characterName(code: number): string | null {
  if (CHARACTER_NAMES[code]) return CHARACTER_NAMES[code]!;
  if (SUPERSCRIPT_NAMES[code]) return SUPERSCRIPT_NAMES[code]!;
  if (code === 0x2070 || (code >= 0x2074 && code <= 0x2079)) return t('algarismo sobrescrito');
  if (code >= 0x2080 && code <= 0x2089) return t('algarismo subscrito');
  if (code >= 0x1d400 && code <= 0x1d7ff) return t('letra ou algarismo matemático estilizado');
  if (code >= 0x1f000 && code <= 0x1faff) return 'emoji';
  if ((code >= 0x2600 && code <= 0x27bf) || code === 0xfe0f) return t('símbolo ou emoji');
  if (code >= 0xe000 && code <= 0xf8ff) return t('caractere de uso privado (de uma fonte específica)');
  if (code >= 0x4e00 && code <= 0x9fff) return t('ideograma chinês, japonês ou coreano');
  if (code < 0x20 || (code >= 0x7f && code < 0xa0)) return t('caractere de controle');
  return null;
}

function isInvisible(code: number): boolean {
  return code < 0x20
    || (code >= 0x7f && code < 0xa0)
    || code === 0x00a0
    || code === 0x00ad
    || (code >= 0x2000 && code <= 0x200f)
    || (code >= 0x2028 && code <= 0x202f)
    || (code >= 0x2060 && code <= 0x2064)
    || code === 0xfeff
    || code === 0xfe0f;
}

/** Mostra caracteres invisíveis como `[U+200B]` no trecho. */
function visible(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    out += isInvisible(code) && char !== ' ' && char !== '\n' && char !== '\t'
      ? `[${describeCharacter(char).codePoint}]`
      : char;
  }
  return out;
}

interface TexContext {
  /** Linha informada pelo TeX (1 = primeira). */
  line: number;
  /** Texto lido até o erro, como o TeX o mostra. */
  before: string;
}

/** Contexto `l.NNN texto` impresso pelo TeX no ponto do erro. */
function texContext(log: string): TexContext | null {
  const match = /^l\.(\d+) ?(.*)$/m.exec(log);
  if (!match) return null;
  const line = Number(match[1]);
  if (!Number.isFinite(line)) return null;
  return { line, before: match[2] ?? '' };
}

function errorLine(log: string): number | null {
  const patterns = [
    /\b[\w.-]+\.tex:(\d+):/,
    /^l\.(\d+)/m,
    /on input line (\d+)/,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(log);
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value)) return value;
    }
  }

  return null;
}

/** Trecho final do contexto do TeX, para procurar no `.tex`. */
function contextNeedles(before: string): string[] {
  const clean = before.replace(/^\.\.\./, '').replace(/\s+$/, '');
  if (clean.trim().length < 4) return [];
  const tail = clean.slice(-40).trimStart();
  // O TeX escreve "\textbf {" onde o arquivo tem "\textbf{".
  const compact = tail.replace(/(\\[A-Za-z]+) (?=[{\\[])/g, '$1');
  return compact === tail ? [tail] : [tail, compact];
}

// ---------------------------------------------------------------------------
// Localização no `.tex`
// ---------------------------------------------------------------------------

const TOP_CHAPTER = /\\chapter\*?(?:\[[^\]]*\])?\{/;
const TOP_SECTION = /\\section\*?(?:\[[^\]]*\])?\{/;

class TexDocument {
  readonly lines: string[];
  private readonly top: RegExp;
  private readonly inner: RegExp;
  private readonly chapters: Array<{ id: string; title: string }>;

  constructor(tex: string, chapters: Array<{ id: string; title: string }>) {
    this.lines = tex.replace(/\r\n?/g, '\n').split('\n');
    this.chapters = chapters;
    // No livro os capítulos são \chapter; no artigo e no rascunho, \section.
    const hasChapters = this.lines.some((line) => TOP_CHAPTER.test(line));
    this.top = hasChapters ? TOP_CHAPTER : TOP_SECTION;
    this.inner = hasChapters
      ? /\\(?:sub)?section\*?(?:\[[^\]]*\])?\{/
      : /\\sub(?:sub)?section\*?(?:\[[^\]]*\])?\{/;
  }

  /**
   * Linha (índice 0) do erro. A numeração informada pelo TeX pode diferir em
   * algumas linhas da do `.tex` salvo (o Pandoc monta o arquivo do PDF à
   * parte), então o texto do contexto ou o próprio caractere decidem.
   */
  errorLineIndex(log: string, character: CompileErrorCharacter | null): number | null {
    const reported = errorLine(log);
    const near = (candidates: number[]): number | null => {
      if (candidates.length === 0) return null;
      if (reported === null) return candidates[0]!;
      return candidates.reduce((best, index) =>
        Math.abs(index + 1 - reported) < Math.abs(best + 1 - reported) ? index : best,
      );
    };

    if (character) {
      const found = near(this.indexesContaining(character.char));
      if (found !== null) return found;
    }

    const context = texContext(log);
    if (context) {
      for (const needle of contextNeedles(context.before)) {
        const found = near(this.indexesContaining(needle));
        if (found !== null) return found;
      }
    }

    if (reported !== null && reported >= 1 && reported <= this.lines.length) return reported - 1;
    return null;
  }

  /** Coluna do erro na linha: o fim do contexto do TeX, se aparecer nela. */
  errorColumn(index: number, log: string): number {
    const line = this.lines[index] ?? '';
    const context = texContext(log);
    if (context) {
      for (const needle of contextNeedles(context.before)) {
        const at = line.indexOf(needle);
        if (at >= 0) return at + needle.length;
      }
    }
    return line.length;
  }

  occurrencesOf(character: CompileErrorCharacter): CompileErrorLocation[] {
    const result: CompileErrorLocation[] = [];
    const seen = new Set<string>();
    // Um trecho por linha do `.tex`: duas ocorrências na mesma frase já
    // aparecem no mesmo trecho.
    for (const index of this.indexesContaining(character.char)) {
      const location = this.locationAt(index, this.lines[index]!.indexOf(character.char), character);
      const key = `${location.chapterId ?? location.chapter ?? location.area}\n${location.excerpt}`;
      if (seen.has(key)) continue;
      // Linhas vizinhas do mesmo parágrafo dão trechos sobrepostos.
      const at = location.excerpt.indexOf(character.char);
      const core = at >= 0 ? location.excerpt.slice(Math.max(0, at - 15), at + 15) : location.excerpt;
      if (result.some((kept) => kept.excerpt.includes(core))) continue;
      seen.add(key);
      result.push(location);
      if (result.length >= MAX_OCCURRENCES) break;
    }
    return result;
  }

  locationAt(
    index: number,
    column: number,
    character: CompileErrorCharacter | null,
  ): CompileErrorLocation {
    const { area, chapter, section } = this.headingsBefore(index);
    const chapterId = chapter ? this.chapterIdFor(chapter) : null;
    const { text: excerpt, before } = this.excerptAt(index, column < 0 ? 0 : column);
    return {
      area,
      chapter,
      chapterId,
      section,
      excerpt,
      search: area === 'chapter' ? searchText(character, before) : null,
    };
  }

  isNearEquation(index: number): boolean {
    const context = this.lines.slice(Math.max(0, index - 4), Math.min(this.lines.length, index + 4)).join('\n');
    return /\\begin\{(?:equation|align|gather|multline)\*?\}|\\\[|\\\(/.test(context);
  }

  private indexesContaining(text: string): number[] {
    const result: number[] = [];
    this.lines.forEach((line, index) => {
      if (line.includes(text)) result.push(index);
    });
    return result;
  }

  private headingsBefore(index: number): {
    area: CompileErrorLocation['area'];
    chapter: string | null;
    section: string | null;
  } {
    let section: string | null = null;
    let afterReferences = false;

    for (let current = Math.min(index, this.lines.length - 1); current >= 0; current -= 1) {
      const line = this.lines[current]!;
      if (/\\end\{CSLReferences\}/.test(line) && current < index) afterReferences = true;
      if (/\\begin\{CSLReferences\}/.test(line) && !afterReferences) {
        return { area: 'references', chapter: null, section: null };
      }
      if (section === null) {
        const inner = this.inner.exec(line);
        if (inner) section = plainLatex(bracedArgument(line, inner.index + inner[0].length - 1));
      }
      const top = this.top.exec(line);
      if (top) {
        return {
          area: 'chapter',
          chapter: plainLatex(bracedArgument(line, top.index + top[0].length - 1)),
          section,
        };
      }
    }

    return { area: 'front', chapter: null, section: null };
  }

  private chapterIdFor(title: string): string | null {
    const wanted = normalizeTitle(title);
    const found = this.chapters.find((chapter) => normalizeTitle(chapter.title) === wanted);
    return found?.id ?? null;
  }

  /**
   * Trecho em texto simples em volta da coluna: o parágrafo da linha (as
   * linhas vizinhas que não são comandos de estrutura), cortado nas palavras.
   */
  private excerptAt(index: number, column: number): { text: string; before: string } {
    const isText = (line: string | undefined): line is string =>
      line !== undefined && line.trim() !== '' && !/^\s*\\(?:begin|end|label|chapter|section|subsection|subsubsection|item|hline|caption|includegraphics|centering|phantomsection)\b/.test(line);

    let first = index;
    while (first > 0 && index - first < 4 && isText(this.lines[first - 1])) first -= 1;
    let last = index;
    while (last < this.lines.length - 1 && last - index < 4 && isText(this.lines[last + 1])) last += 1;

    let offset = 0;
    for (let current = first; current < index; current += 1) offset += this.lines[current]!.length + 1;
    const paragraph = this.lines.slice(first, last + 1).join(' ');
    const point = Math.min(paragraph.length, offset + column);

    let start = Math.max(0, point - EXCERPT_RADIUS);
    let end = Math.min(paragraph.length, point + EXCERPT_RADIUS);
    if (start > 0) {
      const space = paragraph.indexOf(' ', start);
      if (space >= 0 && space < point) start = space + 1;
    }
    if (end < paragraph.length) {
      const space = paragraph.lastIndexOf(' ', end);
      if (space > point) end = space;
    }

    const before = plainPart(paragraph.slice(start, point));
    const after = plainPart(paragraph.slice(point, end));
    const text = visible(`${start > 0 ? '…' : ''}${before}${after}${end < paragraph.length ? '…' : ''}`)
      .replace(/\s+/g, ' ')
      .trim();
    return { text, before };
  }
}

/** Texto para o "Localizar" do editor. */
function searchText(character: CompileErrorCharacter | null, before: string): string | null {
  if (character) return character.char;
  // As últimas palavras antes do erro, sem restos de LaTeX.
  const words = before.trim().split(/\s+/).filter((word) => !/[\\{}$^_]/.test(word));
  const picked = words.slice(-4).join(' ').trim();
  return picked.length >= 6 ? picked : null;
}

/** Converte um pedaço de LaTeX em texto, mantendo os espaços das pontas. */
function plainPart(raw: string): string {
  if (raw.trim() === '') return raw === '' ? '' : ' ';
  const lead = /^\s/.test(raw) ? ' ' : '';
  const trail = /\s$/.test(raw) ? ' ' : '';
  // Comandos cujo primeiro argumento é um identificador interno (rótulo,
  // âncora, chave da citação): o identificador some, o texto visível fica.
  const cleaned = raw
    .replace(/\\(?:label|hypertarget|phantomsection)(?:\{[^{}]*\})?/g, '')
    .replace(/\\(?:citeproc|hyperlink|href|hyperref)\{[^{}]*\}/g, '')
    .replace(/\\protect\b/g, '');
  return `${lead}${decodeLatexText(cleaned)}${trail}`;
}

/** Conteúdo do argumento entre chaves que começa em `open` (com chaves internas). */
function bracedArgument(line: string, open: number): string {
  let depth = 0;
  for (let index = open; index < line.length; index += 1) {
    const char = line[index];
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return line.slice(open + 1, index);
    }
  }
  return line.slice(open + 1);
}

function normalizeTitle(title: string): string {
  return title.normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

function plainLatex(text: string): string {
  return decodeLatexText(text).replace(/\s+/g, ' ').trim();
}
