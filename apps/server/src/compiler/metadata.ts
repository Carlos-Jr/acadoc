import type { AcademicInfo, Project, TemplateId } from '@acadoc/shared';

export interface BuildMetadata {
  [key: string]: string | number | boolean | string[];
}

/** Monta as variáveis do template a partir das configurações do documento. */
export function buildMetadata(project: Project): BuildMetadata {
  const { settings } = project;
  const info = settings.info;
  const isArticle = settings.template === 'artigo';
  const preamble = info.preamble.trim() || defaultPreamble(settings.template, info);

  return {
    title: escapeLatex(info.title.trim() || project.title.trim()),
    subtitle: escapeLatex(info.subtitle.trim()),
    authors: info.authors.map((author) => escapeLatex(author.trim())).filter(Boolean),
    advisor: escapeLatex(info.advisor.trim()),
    coAdvisor: escapeLatex(info.coAdvisor.trim()),
    institution: escapeLatex(info.institution.trim()),
    faculty: escapeLatex(info.faculty.trim()),
    program: escapeLatex(info.program.trim()),
    city: escapeLatex(info.city.trim()),
    year: escapeLatex(info.year.trim()),
    preamble: escapeLatexParagraphs(preamble),
    abstractPt: escapeLatexParagraphs(info.abstractPt),
    keywordsPt: info.keywordsPt.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    abstractEn: escapeLatexParagraphs(info.abstractEn),
    keywordsEn: info.keywordsEn.map((keyword) => escapeLatex(keyword.trim())).filter(Boolean),
    cover: settings.elements.cover,
    titlePage: settings.elements.titlePage,
    abstract: settings.elements.abstract,
    toc: settings.elements.toc,
    lof: settings.elements.listOfFigures,
    lot: settings.elements.listOfTables,
    bibliography: settings.elements.bibliography,
    fontsize: settings.fontSize,
    linespacing: settings.lineSpacing,
    paper: settings.paper,
    article: isArticle,
  };
}

/** Serializa as variáveis em YAML (strings entre aspas, arrays em fluxo). */
export function metadataToYaml(metadata: BuildMetadata): string {
  const lines = Object.entries(metadata).map(([key, value]) => {
    return `${key}: ${yamlValue(value)}`;
  });

  return `${lines.join('\n')}\n`;
}

function yamlValue(value: string | number | boolean | string[]): string {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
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

/** Texto padrão da folha de rosto quando o usuário não informou um. */
export function defaultPreamble(template: TemplateId, info: AcademicInfo): string {
  if (template === 'artigo') return '';

  const program = info.program.trim();
  const faculty = info.faculty.trim();
  const institution = info.institution.trim();
  const place = program || faculty || institution || 'programa de pós-graduação';

  const complements: string[] = [];
  if (faculty && faculty !== place) complements.push(faculty);
  if (institution && institution !== place && institution !== faculty) complements.push(institution);

  const where = complements.length > 0
    ? `${place} ${complements.map((item) => `da ${item}`).join(' ')}`
    : place;

  switch (template) {
    case 'tcc':
      return `Trabalho de Conclusão de Curso apresentado ao ${where} como requisito parcial para a obtenção do título de graduação.`;
    case 'dissertacao':
      return `Dissertação apresentada ao ${where} como requisito parcial para a obtenção do título de mestre.`;
    case 'tese':
      return `Tese apresentada ao ${where} como requisito parcial para a obtenção do título de doutor.`;
    default:
      return '';
  }
}
