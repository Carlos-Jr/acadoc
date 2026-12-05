/**
 * Verificação do documento antes de gerar o PDF ou de entregar o texto.
 *
 * A função é pura: recebe o projeto, os capítulos com conteúdo, as imagens, a
 * bibliografia e as siglas, e devolve a lista de problemas encontrados. Cada
 * problema traz um código estável, uma mensagem acionável em português, o
 * capítulo relacionado e, quando existe, o rótulo/chave para navegar até o
 * ponto ou a aba de configurações que resolve o problema.
 *
 * Só os capítulos incluídos no PDF são verificados: a verificação acompanha
 * exatamente o que o leitor verá.
 */
import { ABSTRACT_LIMITS, DOCUMENT_TERMS, type DocumentTerms } from '../defaults.js';
import type {
  AcademicInfo,
  Acronym,
  BibEntry,
  BibEntryType,
  Chapter,
  ChapterContent,
  DocumentIssue,
  DocumentLanguage,
  DocumentSettings,
  ImageAsset,
  IssueSeverity,
  Project,
} from '../types.js';
import {
  collectPendingRuns,
  countWords,
  excerpt,
  headingLevel,
  nodeText,
  normalizeWhitespace,
  stringAttr,
  textWithoutHeadings,
  walkNodes,
} from './traverse.js';
import { t } from '../i18n/index.js';

export interface CheckDocumentInput {
  project: Project;
  chapters: Chapter[];
  images: ImageAsset[];
  bib: BibEntry[];
  acronyms: Acronym[];
}

type PushIssue = (issue: DocumentIssue) => void;

type LabelKind = 'figure' | 'table' | 'chart' | 'equation' | 'section';

interface ElementInfo {
  label: string;
  caption: string;
  source: string;
  imageId: string;
  /** Número da figura na ordem do documento (só figuras). */
  number: number;
  /** Tabelas: quadro (variant 'chart') ou tabela. */
  chart?: boolean;
}

interface HeadingInfo {
  level: number;
  label: string;
}

interface ChapterFacts {
  chapter: Chapter;
  headings: HeadingInfo[];
  figures: ElementInfo[];
  tables: ElementInfo[];
  equations: number;
  crossRefs: string[];
  citationKeys: string[];
  acronymKeys: string[];
  hintCount: number;
  paragraphTexts: string[];
  pendingRuns: string[];
}

interface LabelCount {
  label: string;
  kind: LabelKind;
  chapterId: string;
  count: number;
}

function makeIssue(
  code: string,
  severity: IssueSeverity,
  message: string,
  options: {
    chapterId?: string | null;
    target?: string | null;
    settingsTab?: DocumentIssue['settingsTab'];
  } = {},
): DocumentIssue {
  return {
    code,
    severity,
    message,
    chapterId: options.chapterId ?? null,
    target: options.target ?? null,
    settingsTab: options.settingsTab ?? null,
  };
}

/** Verifica o documento inteiro e devolve os problemas na ordem em que devem ser lidos. */
export function checkDocument(input: CheckDocumentInput): DocumentIssue[] {
  const { project, chapters, images, bib, acronyms } = input;
  const settings = project.settings;
  const language: DocumentLanguage = settings.language ?? 'pt-BR';
  const terms = DOCUMENT_TERMS[language] ?? DOCUMENT_TERMS['pt-BR'];
  const issues: DocumentIssue[] = [];
  const push: PushIssue = (issue) => issues.push(issue);

  checkAbstract(settings, language, push);
  checkRequiredInfo(settings, push);

  const included = chapters.filter((chapter) => chapter.included !== false);
  const labels = new Map<string, LabelCount>();
  const facts = included.map((chapter) => collectFacts(chapter, labels));

  // A numeração das figuras é contínua e segue a ordem dos capítulos incluídos.
  let figureNumber = 0;
  for (const fact of facts) {
    for (const figure of fact.figures) {
      figureNumber += 1;
      figure.number = figureNumber;
    }
  }

  const referencedLabels = new Set(
    facts.flatMap((fact) => fact.crossRefs).filter((target) => target.length > 0),
  );
  const citedKeys = new Set(facts.flatMap((fact) => fact.citationKeys));
  const usedAcronyms = new Set(facts.flatMap((fact) => fact.acronymKeys));
  const usedImages = new Set(
    facts.flatMap((fact) => fact.figures.map((figure) => figure.imageId)).filter(Boolean),
  );
  const bibKeys = new Set(bib.map((entry) => entry.key));
  const acronymKeys = new Set(acronyms.map((acronym) => acronym.key));
  const imageIds = new Set(images.map((image) => image.id));

  for (const fact of facts) {
    checkChapter(
      fact,
      { terms, labels, referencedLabels, bibKeys, acronymKeys, imageIds },
      push,
    );
  }

  for (const label of labels.values()) {
    if (label.count < 2) continue;
    push(
      makeIssue(
        'duplicate_label',
        'error',
        t('O rótulo "{label}" aparece em {count} elementos; cada rótulo deve ser único no projeto.', { label: label.label, count: label.count }),
        { chapterId: label.chapterId, target: label.label },
      ),
    );
  }

  checkBibliography(bib, citedKeys, push);

  for (const acronym of acronyms) {
    if (usedAcronyms.has(acronym.key)) continue;
    push(
      makeIssue(
        'acronym_unused',
        'info',
        t('A sigla "{key}" está cadastrada, mas não aparece no texto.', { key: acronym.key }),
        { target: acronym.key },
      ),
    );
  }

  for (const image of images) {
    if (usedImages.has(image.id)) continue;
    push(
      makeIssue(
        'image_unused',
        'info',
        t('A imagem "{filename}" não é usada em nenhuma figura.', { filename: image.filename }),
        { target: image.id },
      ),
    );
  }

  const citationCount = facts.reduce((total, fact) => total + fact.citationKeys.length, 0);
  if (settings.elements?.bibliography === false && citationCount > 0) {
    push(
      makeIssue(
        'no_bibliography_but_citations',
        'warning',
        t('Há citações no texto, mas a lista de {references} está desligada em Configurações do documento.', { references: terms.references }),
        { settingsTab: 'elementos' },
      ),
    );
  }

  return issues;
}

// ---------------------------------------------------------------------------
// Configurações do documento
// ---------------------------------------------------------------------------

function field(text: string | undefined | null): string {
  return typeof text === 'string' ? text.trim() : '';
}

function checkAbstract(
  settings: DocumentSettings,
  language: DocumentLanguage,
  push: PushIssue,
): void {
  const elements = settings.elements;
  if (elements && elements.abstract === false) return;

  const info = settings.info;
  const limits = ABSTRACT_LIMITS[settings.template] ?? ABSTRACT_LIMITS.dissertacao;
  const primaryLanguage = language === 'en' ? 'en' : 'pt-BR';
  const secondaryLanguage: DocumentLanguage = primaryLanguage === 'en' ? 'pt-BR' : 'en';

  const primaryAbstract = field(primaryLanguage === 'en' ? info.abstractEn : info.abstractPt);
  const primaryKeywords = primaryLanguage === 'en' ? info.keywordsEn ?? [] : info.keywordsPt ?? [];
  const secondaryAbstract = field(primaryLanguage === 'en' ? info.abstractPt : info.abstractEn);
  const secondaryKeywords = primaryLanguage === 'en' ? info.keywordsPt ?? [] : info.keywordsEn ?? [];

  const primaryTerms = DOCUMENT_TERMS[primaryLanguage];
  const secondaryTerms = DOCUMENT_TERMS[secondaryLanguage];

  checkAbstractText(primaryAbstract, primaryTerms.abstract, limits, true, push);
  checkKeywords(primaryKeywords, primaryTerms.keywords, limits, push);

  if (secondaryAbstract) {
    checkAbstractText(secondaryAbstract, secondaryTerms.abstract, limits, false, push);
    checkKeywords(secondaryKeywords, secondaryTerms.keywords, limits, push);
  }
}

function checkAbstractText(
  text: string,
  label: string,
  limits: { min: number; max: number },
  required: boolean,
  push: PushIssue,
): void {
  if (!text) {
    if (!required) return;
    push(
      makeIssue(
        'abstract_length',
        'warning',
        t('O campo "{label}" está vazio. Preencha-o em Configurações do documento.', { label }),
        { settingsTab: 'informacoes' },
      ),
    );
    return;
  }

  const words = countWords(text);
  if (words < limits.min || words > limits.max) {
    push(
      makeIssue(
        'abstract_length',
        'warning',
        t('O campo "{label}" tem {words} palavras; o recomendado é entre {min} e {max}.', { label, words, min: limits.min, max: limits.max }),
        { settingsTab: 'informacoes' },
      ),
    );
  }
}

function checkKeywords(
  keywords: string[],
  label: string,
  limits: { keywordsMin: number; keywordsMax: number },
  push: PushIssue,
): void {
  const count = keywords.filter((keyword) => field(keyword)).length;
  if (count >= limits.keywordsMin && count <= limits.keywordsMax) return;
  push(
    makeIssue(
      'keywords_count',
      'warning',
      t('O campo "{label}" tem {count} {0}; o recomendado é entre {keywordsMin} e {keywordsMax}.', { label, count, 0: count === 1 ? t('item') : t('itens'), keywordsMin: limits.keywordsMin, keywordsMax: limits.keywordsMax }),
      { settingsTab: 'informacoes' },
    ),
  );
}

function checkRequiredInfo(settings: DocumentSettings, push: PushIssue): void {
  const info: AcademicInfo = settings.info;
  const isArticle = settings.template === 'artigo';
  const details = info.authorDetails ?? [];
  const names = [
    ...(info.authors ?? []),
    ...details.map((detail) => detail.name),
  ]
    .map((name) => field(name))
    .filter(Boolean);

  const require = (present: boolean, target: string, message: string) => {
    if (present) return;
    push(
      makeIssue('missing_required_info', 'error', message, {
        target,
        settingsTab: 'informacoes',
      }),
    );
  };

  if (isArticle) {
    require(Boolean(field(info.title)), 'title', t('Informe o título do artigo.'));
    require(names.length > 0, 'authors', t('Informe ao menos um autor do artigo.'));

    if (settings.articleLayout === 'ieee' || settings.articleLayout === 'sbc') {
      for (const name of unique(names)) {
        const detail = details.find(
          (candidate) => normalizeName(candidate.name) === normalizeName(name),
        );
        require(
          Boolean(field(detail?.affiliation)),
          'affiliation',
          `Informe a afiliação de ${name}.`,
        );
      }
    }
    return;
  }

  require(names.length > 0, 'authors', t('Informe o autor do trabalho.'));
  require(Boolean(field(info.title)), 'title', t('Informe o título do trabalho.'));
  require(Boolean(field(info.institution)), 'institution', t('Informe a instituição.'));
  require(Boolean(field(info.program)), 'program', t('Informe o programa de pós-graduação.'));
  require(Boolean(field(info.advisor)), 'advisor', t('Informe o orientador.'));
  require(Boolean(field(info.city)), 'city', t('Informe a cidade.'));
  require(Boolean(field(info.year)), 'year', t('Informe o ano.'));
}

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = normalizeName(value);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Fatos do capítulo
// ---------------------------------------------------------------------------

function contentOf(chapter: Chapter): ChapterContent {
  return chapter.content ?? { type: 'doc', content: [] };
}

function collectFacts(chapter: Chapter, labels: Map<string, LabelCount>): ChapterFacts {
  const facts: ChapterFacts = {
    chapter,
    headings: [],
    figures: [],
    tables: [],
    equations: 0,
    crossRefs: [],
    citationKeys: [],
    acronymKeys: [],
    hintCount: 0,
    paragraphTexts: [],
    pendingRuns: [],
  };

  const registerLabel = (label: string, kind: LabelKind) => {
    const existing = labels.get(label);
    if (existing) {
      existing.count += 1;
      return;
    }
    labels.set(label, { label, kind, chapterId: chapter.id, count: 1 });
  };

  walkNodes(contentOf(chapter), (node) => {
    switch (node.type) {
      case 'heading': {
        const label = stringAttr(node, 'label');
        if (label) registerLabel(label, 'section');
        facts.headings.push({
          level: headingLevel(node),
          label,
        });
        break;
      }
      case 'figure': {
        const label = stringAttr(node, 'label');
        if (label) registerLabel(label, 'figure');
        facts.figures.push({
          label,
          caption: stringAttr(node, 'caption'),
          source: stringAttr(node, 'source'),
          imageId: stringAttr(node, 'imageId'),
          number: 0,
        });
        break;
      }
      case 'table': {
        const label = stringAttr(node, 'label');
        const chart = node.attrs?.variant === 'chart';
        if (label) registerLabel(label, chart ? 'chart' : 'table');
        facts.tables.push({
          label,
          caption: stringAttr(node, 'caption'),
          source: stringAttr(node, 'source'),
          imageId: '',
          number: 0,
          chart,
        });
        break;
      }
      case 'mathBlock': {
        const label = stringAttr(node, 'label');
        const latex = stringAttr(node, 'latex');
        if (label) registerLabel(label, 'equation');
        if (latex) facts.equations += 1;
        break;
      }
      case 'crossRef': {
        facts.crossRefs.push(stringAttr(node, 'target'));
        break;
      }
      case 'citation': {
        const keys = Array.isArray(node.attrs?.keys) ? node.attrs.keys : [];
        for (const key of keys) {
          if (typeof key === 'string' && key.trim()) facts.citationKeys.push(key.trim());
        }
        break;
      }
      case 'acronym': {
        const key = stringAttr(node, 'key');
        if (key) facts.acronymKeys.push(key);
        break;
      }
      case 'hint': {
        facts.hintCount += 1;
        break;
      }
      case 'paragraph': {
        const text = nodeText(node);
        if (countWords(text) > 0) facts.paragraphTexts.push(text);
        break;
      }
      default:
        break;
    }
  });

  facts.pendingRuns = collectPendingRuns(contentOf(chapter));
  return facts;
}

// ---------------------------------------------------------------------------
// Regras por capítulo
// ---------------------------------------------------------------------------

interface ChapterContext {
  terms: DocumentTerms;
  labels: Map<string, LabelCount>;
  referencedLabels: Set<string>;
  bibKeys: Set<string>;
  acronymKeys: Set<string>;
  imageIds: Set<string>;
}

function checkChapter(fact: ChapterFacts, context: ChapterContext, push: PushIssue): void {
  const { chapter } = fact;
  const terms = context.terms;
  const body = normalizeWhitespace(textWithoutHeadings(contentOf(chapter)));
  const hasStructuredContent =
    fact.figures.length > 0 || fact.tables.length > 0 || fact.equations > 0;

  // Sem texto e sem nenhum bloco de conteúdo: o capítulo está por começar.
  if (!body && !hasStructuredContent) {
    push(
      makeIssue('empty_chapter', 'warning', t('Este capítulo ainda não tem texto.'), {
        chapterId: chapter.id,
      }),
    );
  } else if (!body) {
    const hasTitleHeading = fact.headings.some((heading) => heading.level === 1);
    if (hasTitleHeading) {
      push(
        makeIssue(
          'chapter_without_text_after_heading',
          'info',
          t('O capítulo tem título, mas o corpo ainda não tem texto.'),
          { chapterId: chapter.id },
        ),
      );
    }
  }

  let previousLevel = 1;
  for (const heading of fact.headings) {
    if (heading.level > previousLevel + 1) {
      push(
        makeIssue(
          'heading_skip',
          'warning',
          t('Título {level} aparece logo após o Título {previousLevel}; falta o Título {0}.', { level: heading.level, previousLevel, 0: previousLevel + 1 }),
          { chapterId: chapter.id, target: heading.label || null },
        ),
      );
    }
    previousLevel = heading.level;
  }

  for (const paragraph of fact.paragraphTexts) {
    const words = countWords(paragraph);
    if (words <= LONG_PARAGRAPH_WORDS) continue;
    push(
      makeIssue(
        'very_long_paragraph',
        'info',
        t('O parágrafo tem {words} palavras; o recomendado é no máximo {LONG_PARAGRAPH_WORDS}. Começa com "{0}".', { words, LONG_PARAGRAPH_WORDS, 0: excerpt(paragraph) }),
        { chapterId: chapter.id },
      ),
    );
  }

  for (const run of fact.pendingRuns) {
    push(
      makeIssue(
        'pending_marker',
        'warning',
        t('Trecho marcado como pendente: "{0}".', { 0: excerpt(run) }),
        { chapterId: chapter.id },
      ),
    );
  }

  if (fact.hintCount > 0) {
    push(
      makeIssue(
        'hints_remaining',
        'info',
        t('Este capítulo ainda tem {hintCount} {0} da estrutura guiada.', { hintCount: fact.hintCount, 0: fact.hintCount === 1 ? t('dica') : t('dicas') }),
        { chapterId: chapter.id },
      ),
    );
  }

  checkFigureAndTableIssues(fact, context, terms, push);

  const seenCrossRefs = new Set<string>();
  for (const target of fact.crossRefs) {
    const key = target || 'sem-destino';
    if (seenCrossRefs.has(key)) continue;
    seenCrossRefs.add(key);

    if (!target) {
      push(
        makeIssue('broken_crossref', 'error', t('Há uma referência cruzada sem destino.'), {
          chapterId: chapter.id,
        }),
      );
      continue;
    }
    if (context.labels.has(target)) continue;

    push(
      makeIssue(
        'broken_crossref',
        'error',
        t('A referência cruzada para "{target}" aponta para um rótulo que não existe mais.', { target }),
        { chapterId: chapter.id, target },
      ),
    );
  }

  const seenCitations = new Set<string>();
  for (const key of fact.citationKeys) {
    if (context.bibKeys.has(key) || seenCitations.has(key)) continue;
    seenCitations.add(key);
    push(
      makeIssue(
        'missing_bib_entry',
        'error',
        t('A citação "{key}" não tem entrada na bibliografia.', { key }),
        { chapterId: chapter.id, target: key },
      ),
    );
  }

  const seenAcronyms = new Set<string>();
  for (const key of fact.acronymKeys) {
    if (context.acronymKeys.has(key) || seenAcronyms.has(key)) continue;
    seenAcronyms.add(key);
    push(
      makeIssue(
        'undefined_acronym',
        'error',
        t('A sigla "{key}" não está cadastrada no projeto.', { key }),
        { chapterId: chapter.id, target: key },
      ),
    );
  }
}

const LONG_PARAGRAPH_WORDS = 350;

function checkFigureAndTableIssues(
  fact: ChapterFacts,
  context: ChapterContext,
  terms: DocumentTerms,
  push: PushIssue,
): void {
  const chapterId = fact.chapter.id;
  const referencedLabels = context.referencedLabels;

  for (const figure of fact.figures) {
    const subject = figure.label
      ? `${terms.figure} "${figure.label}"`
      : t('Esta {figure}', { figure: terms.figure });

    if (!figure.imageId || !context.imageIds.has(figure.imageId)) {
      push(
        makeIssue(
          'figure_without_image',
          'error',
          t('{figure} {number} sem imagem: envie o arquivo na própria figura.', { figure: terms.figure, number: figure.number }),
          { chapterId, target: figure.label || null },
        ),
      );
    }

    if (!figure.caption) {
      push(
        makeIssue('figure_without_caption', 'error', t('{subject} está sem legenda.', { subject }), {
          chapterId,
          target: figure.label || null,
        }),
      );
    }

    if (!figure.source) {
      push(
        makeIssue(
          'figure_without_source',
          'info',
          t('{subject} não tem fonte; o PDF usará "{defaultSource}".', { subject, defaultSource: terms.defaultSource }),
          { chapterId, target: figure.label || null },
        ),
      );
    }

    if (!figure.label || !referencedLabels.has(figure.label)) {
      push(
        makeIssue(
          'figure_not_referenced',
          'warning',
          t('{subject} não é citada no texto; a ABNT recomenda citar cada uma no texto.', { subject }),
          { chapterId, target: figure.label || null },
        ),
      );
    }
  }

  for (const table of fact.tables) {
    // Quadros seguem as mesmas regras da ABNT para tabelas (legenda, fonte, citação no texto).
    const name = table.chart ? terms.chart : terms.table;
    const subject = table.label ? `${name} "${table.label}"` : `${table.chart ? t('Este') : t('Esta')} ${name}`;
    const cited = table.chart ? t('citado') : t('citada');
    const each = table.chart ? t('cada um') : t('cada uma');

    if (!table.caption) {
      push(
        makeIssue('table_without_caption', 'error', t('{subject} está sem legenda.', { subject }), {
          chapterId,
          target: table.label || null,
        }),
      );
    }

    if (!table.source) {
      push(
        makeIssue(
          'table_without_source',
          'info',
          t('{subject} não tem fonte; o PDF usará "{defaultSource}".', { subject, defaultSource: terms.defaultSource }),
          { chapterId, target: table.label || null },
        ),
      );
    }

    if (!table.label || !referencedLabels.has(table.label)) {
      push(
        makeIssue(
          'table_not_referenced',
          'warning',
          t('{subject} não é {cited} no texto; a ABNT recomenda citar {each} no texto.', { subject, cited, each }),
          { chapterId, target: table.label || null },
        ),
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Bibliografia
// ---------------------------------------------------------------------------

const BIB_REQUIRED_FIELDS: Partial<Record<BibEntryType, string[]>> = {
  article: ['author', 'title', 'journal', 'year'],
  inproceedings: ['author', 'title', 'booktitle', 'year'],
  mastersthesis: ['author', 'title', 'school', 'year'],
  phdthesis: ['author', 'title', 'school', 'year'],
  online: ['title', 'url', 'urldate'],
};

function bibField(entry: BibEntry, name: string): string {
  const fields = entry.fields ?? {};
  for (const [key, value] of Object.entries(fields)) {
    if (key.toLowerCase() !== name) continue;
    if (typeof value !== 'string') continue;
    const text = value.trim();
    if (text) return text;
  }
  return '';
}

function checkBibliography(entryList: BibEntry[], citedKeys: Set<string>, push: PushIssue): void {
  for (const entry of entryList) {
    if (!citedKeys.has(entry.key)) {
      push(
        makeIssue(
          'unused_bib_entry',
          'info',
          t('A referência "{key}" não é citada no texto.', { key: entry.key }),
          { target: entry.key },
        ),
      );
    }

    const missing = requiredFieldsFor(entry).filter((name) => !bibField(entry, name));
    if (missing.length === 0) continue;

    push(
      makeIssue(
        'bib_missing_fields',
        'warning',
        t('A referência "{key}" está sem campos obrigatórios: {0}.', { key: entry.key, 0: missing.join(', ') }),
        { target: entry.key },
      ),
    );
  }

  const reported = new Set<number>();
  for (let index = 0; index < entryList.length; index += 1) {
    const entry = entryList[index];
    if (!entry || reported.has(index)) continue;

    for (let previousIndex = 0; previousIndex < index; previousIndex += 1) {
      const previous = entryList[previousIndex];
      if (!previous) continue;

      const reason = duplicateReason(previous, entry);
      if (!reason) continue;

      reported.add(index);
      push(
        makeIssue(
          'duplicate_bib_entry',
          'warning',
          t('As referências "{key}" e "{0}" parecem duplicadas ({reason}).', { key: previous.key, 0: entry.key, reason }),
          { target: entry.key },
        ),
      );
      break;
    }
  }
}

function requiredFieldsFor(entry: BibEntry): string[] {
  if (entry.type === 'book') {
    const fields = ['title', 'publisher', 'year'];
    if (!bibField(entry, 'author') && !bibField(entry, 'editor')) fields.unshift(t('author ou editor'));
    return fields;
  }
  return BIB_REQUIRED_FIELDS[entry.type] ?? [];
}

function duplicateReason(previous: BibEntry, entry: BibEntry): string | null {
  const previousDoi = normalizeDoi(bibField(previous, 'doi'));
  const currentDoi = normalizeDoi(bibField(entry, 'doi'));
  if (previousDoi && currentDoi && previousDoi === currentDoi) {
    return t('mesmo DOI');
  }

  const previousTitle = normalizeTitle(bibField(previous, 'title'));
  const currentTitle = normalizeTitle(bibField(entry, 'title'));
  const previousYear = bibField(previous, 'year');
  const currentYear = bibField(entry, 'year');
  if (
    previousTitle &&
    currentTitle &&
    previousTitle === currentTitle &&
    previousYear &&
    previousYear === currentYear
  ) {
    return t('mesmo título e ano');
  }

  return null;
}

function normalizeDoi(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//, '')
    .replace(/^doi:\s*/, '');
}

function normalizeTitle(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------------------
// Resumo para a interface
// ---------------------------------------------------------------------------

export interface IssueSummary {
  errors: number;
  warnings: number;
  infos: number;
  total: number;
}

/** Contagem de problemas por severidade, para o resumo do diálogo de verificação. */
export function summarizeIssues(issues: DocumentIssue[]): IssueSummary {
  const summary: IssueSummary = { errors: 0, warnings: 0, infos: 0, total: issues.length };
  for (const issue of issues) {
    if (issue.severity === 'error') summary.errors += 1;
    else if (issue.severity === 'warning') summary.warnings += 1;
    else summary.infos += 1;
  }
  return summary;
}

/** Texto do resumo no singular/plural correto. */
export function summaryLabel(summary: IssueSummary): string {
  if (summary.total === 0) return t('Nenhum problema encontrado');
  const parts: string[] = [];
  if (summary.errors > 0) parts.push(`${summary.errors} ${summary.errors === 1 ? 'erro' : 'erros'}`);
  if (summary.warnings > 0)
    parts.push(`${summary.warnings} ${summary.warnings === 1 ? 'aviso' : 'avisos'}`);
  if (summary.infos > 0)
    parts.push(`${summary.infos} ${summary.infos === 1 ? t('sugestão') : t('sugestões')}`);
  return parts.join(' · ');
}
