import {
  DOCUMENT_TERMS,
  normalizeFooter,
  type AcademicInfo,
  type Acronym,
  type AuthorDetail,
  type DocumentLanguage,
  type FooterPosition,
  type FooterSettings,
  type Project,
  type TemplateId,
} from '@editmytex/shared';
import type { ContentKinds } from './chapters.js';

export type MetadataValue = string | number | boolean | MetadataValue[] | MetadataMap;

export interface MetadataMap {
  [key: string]: MetadataValue;
}

export interface BuildMetadata {
  [key: string]: MetadataValue;
}

export interface MetadataOptions {
  /** Siglas efetivamente usadas no documento (já filtradas e ordenadas). */
  acronyms?: Acronym[];
  /** Caminho relativo do logotipo da instituição já copiado para o build (ex.: images/logo.png). */
  logoPath?: string | null;
}

/**
 * Monta as variáveis do template a partir das configurações do documento.
 *
 * Quando a contagem de conteúdo é informada, as listas de figuras e tabelas
 * são desligadas se não houver itens correspondentes. Todos os termos visíveis
 * no PDF vêm de `DOCUMENT_TERMS`, conforme o idioma do documento.
 */
export function buildMetadata(
  project: Project,
  content?: ContentKinds,
  options: MetadataOptions = {},
): BuildMetadata {
  const { settings } = project;
  const info = settings.info;
  const language = settings.language ?? 'pt-BR';
  const terms = DOCUMENT_TERMS[language];
  const isArticle = settings.template === 'artigo';
  const english = language === 'en';
  const preamble = info.preamble.trim() || defaultPreamble(settings.template, info, language);
  const documentTitle = escapeLatex(info.title.trim() || project.title.trim());

  const primary = english
    ? { text: info.abstractEn, keywords: info.keywordsEn, label: terms.abstract, keywordsLabel: terms.keywords }
    : { text: info.abstractPt, keywords: info.keywordsPt, label: terms.abstract, keywordsLabel: terms.keywords };

  const secondary = english
    ? { text: info.abstractPt, keywords: info.keywordsPt, label: terms.abstractSecondary, keywordsLabel: terms.keywordsSecondary }
    : { text: info.abstractEn, keywords: info.keywordsEn, label: terms.abstractSecondary, keywordsLabel: terms.keywordsSecondary };

  const metadata: BuildMetadata = {
    title: documentTitle,
    subtitle: escapeLatex(info.subtitle.trim()),
    authors: info.authors.map((author) => escapeLatex(author.trim())).filter(Boolean),
    advisor: escapeLatex(info.advisor.trim()),
    coAdvisor: escapeLatex(info.coAdvisor.trim()),
    advisorInstitution: escapeLatex((info.advisorInstitution ?? '').trim()),
    coAdvisorInstitution: escapeLatex((info.coAdvisorInstitution ?? '').trim()),
    // Orientador e coorientador também na capa (opcional).
    advisorsOnCover:
      Boolean(settings.elements.advisorsOnCover) && Boolean(info.advisor.trim() || info.coAdvisor.trim()),
    logo: options.logoPath ?? '',
    institution: escapeLatex(info.institution.trim()),
    faculty: escapeLatex(info.faculty.trim()),
    program: escapeLatex(info.program.trim()),
    city: escapeLatex(info.city.trim()),
    year: escapeLatex(info.year.trim()),
    preamble: escapeLatexParagraphs(preamble),

    // Resumo/abstract na ordem do idioma do documento.
    abstractPt: escapeLatexParagraphs(info.abstractPt),
    keywordsPt: info.keywordsPt.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    abstractEn: escapeLatexParagraphs(info.abstractEn),
    keywordsEn: info.keywordsEn.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    abstractPrimary: escapeLatexParagraphs(primary.text),
    keywordsPrimary: primary.keywords.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    abstractPrimaryLabel: escapeLatex(primary.label),
    keywordsPrimaryLabel: escapeLatex(primary.keywordsLabel),
    abstractSecondary: escapeLatexParagraphs(secondary.text),
    keywordsSecondary: secondary.keywords.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    abstractSecondaryLabel: escapeLatex(secondary.label),
    keywordsSecondaryLabel: escapeLatex(secondary.keywordsLabel),

    // Elementos pré-textuais opcionais.
    dedication: escapeLatexParagraphs(settings.pretextual?.dedication ?? ''),
    acknowledgments: escapeLatexParagraphs(settings.pretextual?.acknowledgments ?? ''),
    epigraph: escapeLatexParagraphs(settings.pretextual?.epigraph ?? ''),
    epigraphAuthor: escapeLatex((settings.pretextual?.epigraphAuthor ?? '').trim()),

    // Termos do documento (fonte única: DOCUMENT_TERMS).
    contentsTitle: escapeLatex(terms.contents),
    referencesTitle: escapeLatex(terms.references),
    listOfFiguresTitle: escapeLatex(terms.listOfFigures),
    listOfTablesTitle: escapeLatex(terms.listOfTables),
    listOfChartsTitle: escapeLatex(terms.listOfCharts),
    chartName: escapeLatex(terms.chart),
    listOfAcronymsTitle: escapeLatex(terms.listOfAcronyms),
    dedicationTitle: escapeLatex(terms.dedication),
    acknowledgmentsTitle: escapeLatex(terms.acknowledgments),
    sourceLabel: escapeLatex(terms.source),
    figureName: escapeLatex(terms.figure),
    tableName: escapeLatex(terms.table),
    sectionName: escapeLatex(terms.section),
    equationName: escapeLatex(terms.equation),
    appendixName: escapeLatex(terms.appendix),
    annexName: escapeLatex(terms.annex),
    appendixNameUpper: escapeLatex(terms.appendix.toLocaleUpperCase(language)),
    annexNameUpper: escapeLatex(terms.annex.toLocaleUpperCase(language)),

    // Idioma: babel, locale do CSL e condicionais do template.
    language,
    lang: english ? 'en-US' : 'pt-BR',
    languageEnglish: english,
    babelLang: english ? 'english' : 'brazilian',

    cover: settings.elements.cover,
    titlePage: settings.elements.titlePage,
    abstract: settings.elements.abstract,
    toc: settings.elements.toc,
    lof: settings.elements.listOfFigures && (content ? content.figures > 0 : true),
    lot: settings.elements.listOfTables && (content ? content.tables > 0 : true),
    loq: (settings.elements.listOfCharts ?? true) && (content ? content.charts > 0 : false),
    // O template carrega fancyvrb/fvextra apenas quando há bloco de código.
    codeBlocks: content ? content.codeBlocks > 0 : false,
    bibliography: settings.elements.bibliography,
    fontsize: settings.fontSize,
    linespacing: settings.lineSpacing,
    paper: settings.paper,
    article: isArticle,
    articleLayout: settings.articleLayout,
    articleLayoutAbnt: isArticle && settings.articleLayout === 'abnt',
    articleLayoutIeee: isArticle && settings.articleLayout === 'ieee',
    articleLayoutSbc: isArticle && settings.articleLayout === 'sbc',
    twoColumn: isArticle && settings.articleLayout === 'ieee',
  };

  const acronymList = buildAcronymList(options.acronyms ?? [], language);
  if (settings.elements.listOfAcronyms && acronymList.length > 0) {
    metadata.acronyms = acronymList;
  }

  metadata.authorDetails = resolveAuthorDetails(info).map((detail) => ({
    name: detail.name.trim(),
    affiliation: detail.affiliation.trim(),
    email: detail.email.trim(),
  }));

  addFooterMetadata(metadata, settings, documentTitle);

  return metadata;
}

// ---------------------------------------------------------------------------
// Rodapé
// ---------------------------------------------------------------------------

/**
 * Os leiautes SBC e IEEE seguem o padrão da publicação e ignoram o rodapé
 * configurável; só o template acadêmico (abnTeX2 e artigo genérico) o aplica.
 */
function footerSupported(settings: Project['settings']): boolean {
  if (settings.template !== 'artigo') return true;
  return settings.articleLayout !== 'sbc' && settings.articleLayout !== 'ieee';
}

/**
 * Distribui os itens ligados do rodapé pelas três posições, na ordem em que
 * aparecem na interface (número, título e capítulo). Dois itens na mesma
 * posição ficam juntos, separados por " · " no template.
 *
 * Cada item vira `{ page: true }` (número da página), `{ mark: true }` (marca
 * do capítulo atual) ou `{ text }` (texto já escapado para o LaTeX).
 */
function footerPositions(
  footer: FooterSettings,
  documentTitle: string,
): Record<FooterPosition, MetadataMap[]> {
  const positions: Record<FooterPosition, MetadataMap[]> = { left: [], center: [], right: [] };
  const add = (item: MetadataMap, position: FooterPosition) => {
    positions[position].push(item);
  };

  if (footer.pageNumber.enabled) add({ page: true }, footer.pageNumber.position);
  if (footer.documentTitle.enabled && documentTitle) {
    add({ text: documentTitle }, footer.documentTitle.position);
  }
  if (footer.sectionName.enabled) add({ mark: true }, footer.sectionName.position);

  return positions;
}

function addFooterMetadata(
  metadata: BuildMetadata,
  settings: Project['settings'],
  documentTitle: string,
): void {
  if (!footerSupported(settings)) return;

  const footer = normalizeFooter(settings.footer);
  const positions = footerPositions(footer, documentTitle);
  const enabled = positions.left.length + positions.center.length + positions.right.length > 0;
  // Sem nenhum item ligado o PDF fica como antes (sem estilo de página próprio).
  if (!enabled) return;

  // No artigo genérico o número da página fica no rodapé central, como no
  // padrão da classe. Se o usuário não escolhe outra posição, ele continua ali
  // para a página não ficar sem número.
  const article = settings.template === 'artigo';
  if (article && !footer.pageNumber.enabled) positions.center.unshift({ page: true });

  metadata.footerEnabled = true;
  if (positions.left.length > 0) metadata.footerLeft = positions.left;
  if (positions.center.length > 0) metadata.footerCenter = positions.center;
  if (positions.right.length > 0) metadata.footerRight = positions.right;
  if (footer.sectionName.enabled) metadata.footerSectionMark = true;
  // O número impresso no rodapé deixa o cabeçalho sem ele (nunca nos dois lugares).
  metadata.footerPageInFooter = [...positions.left, ...positions.center, ...positions.right]
    .some((item) => item.page === true);
}

/** Serializa as variáveis em YAML (strings entre aspas, arrays em fluxo). */
export function metadataToYaml(metadata: BuildMetadata): string {
  const lines = Object.entries(metadata).map(([key, value]) => {
    return `${key}: ${yamlValue(value)}`;
  });

  return `${lines.join('\n')}\n`;
}

function yamlValue(value: MetadataValue): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.map((item) => yamlValue(item)).join(', ')}]`;

  const fields = Object.entries(value).map(([key, item]) => `${key}: ${yamlValue(item)}`);
  return `{${fields.join(', ')}}`;
}

/** Escapa caracteres reservados do LaTeX em textos vindos das configurações. */
export function escapeLatex(text: string): string {
  const replacements: Record<string, string> = {
    '\\': '\\textbackslash{}',
    '&': '\\&',
    '%': '\\%',
    '$': '\\$',
    '#': '\\#',
    '_': '\\_',
    '{': '\\{',
    '}': '\\}',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}',
  };

  return Array.from(text, (char) => replacements[char] ?? char).join('');
}

function escapeLatexParagraphs(text: string): string {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map((paragraph) => escapeLatex(paragraph.replace(/\s*\r?\n\s*/g, ' ').trim()))
    .filter(Boolean)
    .join('\n\n');
}

// ---------------------------------------------------------------------------
// Siglas
// ---------------------------------------------------------------------------

/** Monta as linhas da lista de abreviaturas e siglas, em ordem alfabética. */
function buildAcronymList(acronyms: Acronym[], language: DocumentLanguage): MetadataMap[] {
  return [...acronyms]
    .sort((a, b) => a.key.localeCompare(b.key, language))
    .map((acronym) => ({ key: acronym.key, long: acronym.long.trim() }));
}

// ---------------------------------------------------------------------------
// Autores
// ---------------------------------------------------------------------------

function resolveAuthorDetails(info: AcademicInfo): AuthorDetail[] {
  const details = (info.authorDetails ?? []).filter((detail) => detail.name.trim().length > 0);
  if (details.length > 0) return details;

  const affiliation = info.institution.trim() || info.faculty.trim();
  return info.authors
    .filter((author) => author.trim().length > 0)
    .map((name) => ({ name: name.trim(), affiliation, email: '' }));
}

// ---------------------------------------------------------------------------
// Natureza do trabalho (folha de rosto)
// ---------------------------------------------------------------------------

/** Texto padrão da folha de rosto quando o usuário não informou um. */
export function defaultPreamble(
  template: TemplateId,
  info: AcademicInfo,
  language: DocumentLanguage = 'pt-BR',
): string {
  if (template === 'artigo') return '';

  return language === 'en'
    ? defaultPreambleEnglish(template, info)
    : defaultPreamblePortuguese(template, info);
}

function programPhrase(info: AcademicInfo, language: DocumentLanguage): string {
  const program = info.program.trim();
  if (!program) return language === 'en' ? 'Graduate Program' : 'Programa de Pós-Graduação';

  const alreadyNamed = language === 'en'
    ? /^graduate program\b/i.test(program)
    : /^programa\b/i.test(program);

  if (alreadyNamed) return program;
  return language === 'en' ? `Graduate Program in ${program}` : `Programa de Pós-Graduação em ${program}`;
}

/** Área de concentração: o nome do programa sem o prefixo institucional. */
function studyArea(info: AcademicInfo): string {
  const program = info.program.trim();
  if (program) {
    return program
      .replace(/^programa de p[óo]s-gradua[çc][ãa]o em\s+/i, '')
      .replace(/^graduate program in\s+/i, '')
      .trim();
  }

  return info.faculty.trim();
}

function institutionSuffix(info: AcademicInfo, language: DocumentLanguage): string {
  const institution = info.institution.trim();
  if (!institution) return '';
  return language === 'en' ? ` of ${institution}` : ` da ${institution}`;
}

function degreeSuffix(area: string, language: DocumentLanguage): string {
  if (!area) return '';
  return language === 'en' ? ` of ${area}` : ` em ${area}`;
}

function defaultPreamblePortuguese(template: TemplateId, info: AcademicInfo): string {
  const program = programPhrase(info, 'pt-BR');
  const where = `${program}${institutionSuffix(info, 'pt-BR')}`;
  const area = degreeSuffix(studyArea(info), 'pt-BR');

  switch (template) {
    case 'tcc':
      return `Trabalho de Conclusão de Curso apresentado ao ${where} como requisito parcial para a obtenção do título de graduação.`;
    case 'dissertacao':
      return `Dissertação apresentada ao ${where} como requisito parcial para a obtenção do título de Mestre${area}.`;
    case 'tese':
      return `Tese apresentada ao ${where} como requisito parcial para a obtenção do título de Doutor${area}.`;
    default:
      return '';
  }
}

function defaultPreambleEnglish(template: TemplateId, info: AcademicInfo): string {
  const program = programPhrase(info, 'en');
  const where = `${program}${institutionSuffix(info, 'en')}`;
  const area = degreeSuffix(studyArea(info), 'en');

  switch (template) {
    case 'tcc':
      return `Final paper submitted to the ${where} as a partial requirement for the undergraduate degree.`;
    case 'dissertacao':
      return `Dissertation submitted to the ${where} as a partial requirement for the degree of Master${area}.`;
    case 'tese':
      return `Doctoral dissertation submitted to the ${where} as a partial requirement for the degree of Doctor${area}.`;
    default:
      return '';
  }
}
