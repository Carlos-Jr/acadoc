import {
  collectLabels,
  DOCUMENT_TERMS,
  docToMarkdown,
  projectNumbering,
  type Acronym,
  type Chapter,
  type ChapterContent,
  type DocumentLanguage,
  type ImageAsset,
  type LabelKind,
  type MarkdownContext,
  type NumberedItem,
  type BibEntryInput,
  type CitationStyle,
} from '@editmytex/shared';

export interface DocumentMarkdownOptions {
  /** Siglas do projeto, usadas para expandir a primeira ocorrência. */
  acronyms?: Acronym[];
  language?: DocumentLanguage;
  /** Inclui o marcador das referências (posicionado antes de apêndices e anexos). */
  bibliography?: boolean;
  /** Template de artigo: usa \section* no lugar de \chapter*. */
  article?: boolean;
  /**
   * Emite os comandos de estrutura do LaTeX (`\postextual`, `\appendix` e os
   * ambientes de apêndice/anexo). Desligado na exportação em Markdown, que não
   * pode carregar LaTeX cru.
   */
  latexBlocks?: boolean;
  target?: 'latex' | 'markdown';
  /** Estilo de citação e bibliografia: nos estilos numéricos a citação narrativa escreve os autores. */
  citationStyle?: CitationStyle;
  bib?: BibEntryInput[];
}

export interface DocumentMarkdown {
  markdown: string;
  /** Siglas efetivamente usadas, na ordem de compilação. */
  usedAcronyms: Acronym[];
  /** Numeração por rótulo, na ordem de compilação (usada na exportação). */
  numbering: Map<string, NumberedItem>;
}

/**
 * Numeração dos capítulos na ordem de compilação (figuras, tabelas, equações e
 * seções), com a mesma regra exibida no editor.
 */
export function documentNumbering(chapters: Chapter[]): Map<string, NumberedItem> {
  return projectNumbering(
    chapters.map((chapter) => ({
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      content: chapter.content,
      included: true,
      kind: chapter.kind,
    })),
  ).byLabel;
}

/**
 * Concatena os capítulos no Markdown final, na ordem de compilação:
 * capítulos numerados, referências, apêndices e anexos.
 *
 * O título de cada capítulo vira um heading de nível 1. Se o conteúdo já
 * começa com um heading de nível 1, ele é preservado.
 */
export function buildDocumentMarkdown(
  chapters: Chapter[],
  images: ImageAsset[],
  options: DocumentMarkdownOptions = {},
): DocumentMarkdown {
  const language = options.language ?? 'pt-BR';
  const terms = DOCUMENT_TERMS[language];
  const target = options.target ?? 'latex';
  const latexBlocks = options.latexBlocks ?? true;

  const numbered = chapters.filter((chapter) => chapter.kind === 'chapter');
  const appendices = chapters.filter((chapter) => chapter.kind === 'appendix');
  const annexes = chapters.filter((chapter) => chapter.kind === 'annex');

  const labelKinds = collectLabels(chapters.map((chapter) => chapter.content));
  collectSectionKinds(chapters, labelKinds);

  const numbering = documentNumbering([...numbered, ...appendices, ...annexes]);
  const acronymState = { seen: new Set<string>() };
  const context: MarkdownContext = {
    images,
    labelKinds,
    numbering,
    acronyms: options.acronyms ?? [],
    acronymState,
    language,
    target,
    citationStyle: options.citationStyle,
    bibEntries: options.bib,
  };

  const render = (chapter: Chapter): string => renderChapter(chapter, context);
  const blocks: string[] = [];

  for (const chapter of numbered) blocks.push(render(chapter));

  // Os elementos pós-textuais (referências, apêndices e anexos) começam com o
  // \postextual do abnTeX2, emitido uma única vez antes do primeiro deles.
  const hasReferences = options.bibliography === true
    && chapters.some((chapter) => hasCitation(chapter.content));
  const hasPostextual = latexBlocks
    && options.article !== true
    && (hasReferences || appendices.length > 0 || annexes.length > 0);
  let postextualEmitted = false;
  const openPostextual = (): void => {
    if (!hasPostextual || postextualEmitted) return;
    postextualEmitted = true;
    blocks.push(latexBlock('\\postextual'));
  };

  if (hasReferences) {
    openPostextual();
    blocks.push(referencesBlock(terms.references, options.article === true));
  }

  if (options.article === true) {
    // Artigos não têm o ambiente de apêndices do abntex2; usamos \appendix
    // para que as referências cruzadas produzam as letras A, B, ...
    if (appendices.length > 0) {
      if (latexBlocks) blocks.push(latexBlock('\\appendix'));
      for (const chapter of appendices) blocks.push(render(chapter));
    }
    if (annexes.length > 0) {
      if (latexBlocks) blocks.push(latexBlock('\\appendix'));
      for (const chapter of annexes) blocks.push(render(chapter));
    }
  } else if (!latexBlocks) {
    for (const chapter of appendices) blocks.push(render(chapter));
    for (const chapter of annexes) blocks.push(render(chapter));
  } else {
    if (appendices.length > 0) {
      openPostextual();
      blocks.push(latexBlock('\\clearpage\n\\begin{apendicesenv}'));
      for (const chapter of appendices) blocks.push(render(chapter));
      blocks.push(latexBlock('\\end{apendicesenv}'));
    }

    if (annexes.length > 0) {
      openPostextual();
      blocks.push(latexBlock('\\clearpage\n\\begin{anexosenv}'));
      for (const chapter of annexes) blocks.push(render(chapter));
      blocks.push(latexBlock('\\end{anexosenv}'));
    }
  }

  const usedAcronyms = (options.acronyms ?? []).filter((acronym) => acronymState.seen.has(acronym.key));

  return {
    markdown: `${blocks.filter((block) => block.length > 0).join('\n\n')}\n`,
    usedAcronyms,
    numbering,
  };
}

/** Compatibilidade: Markdown de todos os capítulos, sem posicionar as referências. */
export function buildChaptersMarkdown(chapters: Chapter[], images: ImageAsset[]): string {
  return buildDocumentMarkdown(chapters, images, { bibliography: false }).markdown;
}

function renderChapter(chapter: Chapter, context: MarkdownContext): string {
  const body = docToMarkdown(chapter.content, context);
  if (hasLevelOneHeading(chapter.content)) return body;

  const title = escapeChapterTitle(chapter.title) || 'Capítulo';
  const heading = docToMarkdown(
    {
      type: 'doc',
      content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] }],
    },
    context,
  );

  return body ? `${heading}\n\n${body}` : heading;
}

/** Marcador lido pelo Pandoc/citeproc, posicionado antes de apêndices e anexos. */
function referencesBlock(title: string, article: boolean): string {
  const heading = article ? '\\section*' : '\\chapter*';
  const tocLevel = article ? 'section' : 'chapter';
  const latex = [
    '\\clearpage',
    '\\phantomsection',
    `${heading}{${title}}`,
    `\\addcontentsline{toc}{${tocLevel}}{${title}}`,
  ].join('\n');

  return `${latexBlock(latex)}\n\n::: {#refs}\n:::`;
}

function latexBlock(latex: string): string {
  return ['```{=latex}', latex, '```'].join('\n');
}

/**
 * Numera as seções por tipo de capítulo: 'section' para capítulos,
 * 'appendix' e 'annex' para os pós-textuais.
 */
function collectSectionKinds(chapters: Chapter[], kinds: Map<string, LabelKind>): void {
  for (const chapter of chapters) {
    const kind: LabelKind = chapter.kind === 'appendix'
      ? 'appendix'
      : chapter.kind === 'annex'
        ? 'annex'
        : 'section';
    visitHeadingLabels(chapter.content, kind, kinds);
  }
}

function visitHeadingLabels(node: ChapterContent, kind: LabelKind, kinds: Map<string, LabelKind>): void {
  if (node.type === 'hint') return;

  if (node.type === 'heading') {
    const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
    if (label) kinds.set(label, kind);
  }

  for (const child of node.content ?? []) visitHeadingLabels(child, kind, kinds);
}

function hasCitation(node: ChapterContent): boolean {
  if (node.type === 'citation') {
    const keys = node.attrs?.keys;
    return Array.isArray(keys) && keys.some((key) => typeof key === 'string' && key.trim().length > 0);
  }

  return (node.content ?? []).some(hasCitation);
}

export interface ContentKinds {
  figures: number;
  tables: number;
  /** Quadros (tabelas com variant 'chart'), com lista própria. */
  charts: number;
  /** Blocos de código: o template só carrega fancyvrb/fvextra quando existem. */
  codeBlocks: number;
}

/**
 * Conta figuras, tabelas e blocos de código nos capítulos incluídos.
 *
 * As listas pré-textuais só devem ser geradas quando há itens; a contagem
 * considera qualquer nó aninhado (listas, citações em bloco etc.) e ignora
 * o conteúdo de dicas de escrita (`hint`).
 */
export function countContentKinds(chapters: Chapter[]): ContentKinds {
  const kinds: ContentKinds = { figures: 0, tables: 0, charts: 0, codeBlocks: 0 };

  const visit = (node: ChapterContent): void => {
    if (node.type === 'hint') return;

    if (node.type === 'figure') kinds.figures += 1;
    else if (node.type === 'table' && node.attrs?.variant === 'chart') kinds.charts += 1;
    else if (node.type === 'table') kinds.tables += 1;
    else if (node.type === 'codeBlock') kinds.codeBlocks += 1;

    for (const child of node.content ?? []) visit(child);
  };

  for (const chapter of chapters) visit(chapter.content);
  return kinds;
}

function hasLevelOneHeading(content: ChapterContent): boolean {
  return (content.content ?? []).some((node) => {
    if (node.type !== 'heading') return false;
    const level = typeof node.attrs?.level === 'number' ? node.attrs.level : Number(node.attrs?.level);
    return level === 1;
  });
}

function escapeChapterTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim();
}
