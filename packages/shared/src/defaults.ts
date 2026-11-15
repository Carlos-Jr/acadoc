import type { DocumentLanguage, DocumentSettings, TemplateId } from './types.js';

export const TEMPLATE_LABELS: Record<TemplateId, string> = {
  artigo: 'Artigo científico',
  tcc: 'Trabalho de Conclusão de Curso (TCC)',
  dissertacao: 'Dissertação de mestrado',
  tese: 'Tese de doutorado',
};

export const DEFAULT_CHAPTERS: Record<TemplateId, string[]> = {
  artigo: ['Introdução', 'Fundamentação', 'Metodologia', 'Resultados', 'Conclusão'],
  tcc: ['Introdução', 'Fundamentação teórica', 'Metodologia', 'Resultados', 'Conclusão'],
  dissertacao: ['Introdução', 'Revisão da literatura', 'Metodologia', 'Resultados e discussão', 'Conclusão'],
  tese: ['Introdução', 'Revisão da literatura', 'Metodologia', 'Resultados', 'Discussão', 'Conclusão'],
};

export const DEFAULT_CHAPTERS_EN: Record<TemplateId, string[]> = {
  artigo: ['Introduction', 'Related Work', 'Method', 'Results', 'Conclusion'],
  tcc: ['Introduction', 'Theoretical Background', 'Method', 'Results', 'Conclusion'],
  dissertacao: ['Introduction', 'Literature Review', 'Method', 'Results and Discussion', 'Conclusion'],
  tese: ['Introduction', 'Literature Review', 'Method', 'Results', 'Discussion', 'Conclusion'],
};

export function defaultChapters(template: TemplateId, language: DocumentLanguage = 'pt-BR'): string[] {
  return language === 'en' ? DEFAULT_CHAPTERS_EN[template] : DEFAULT_CHAPTERS[template];
}

export function defaultSettings(template: TemplateId, title = '', language: DocumentLanguage = 'pt-BR'): DocumentSettings {
  const isArticle = template === 'artigo';
  return {
    template,
    language,
    articleLayout: 'abnt',
    info: {
      title, subtitle: '', authors: [], authorDetails: [], advisor: '', coAdvisor: '', advisorInstitution: '', coAdvisorInstitution: '', logoImageId: null,
      institution: '', faculty: '', program: '', city: '', year: String(new Date().getFullYear()),
      preamble: '', abstractPt: '', keywordsPt: [], abstractEn: '', keywordsEn: [],
    },
    elements: {
      cover: !isArticle,
      titlePage: !isArticle,
      abstract: true,
      toc: !isArticle,
      listOfFigures: !isArticle,
      listOfTables: !isArticle,
      listOfCharts: !isArticle,
      advisorsOnCover: false,
      listOfAcronyms: !isArticle,
      bibliography: true,
    },
    pretextual: { dedication: '', acknowledgments: '', epigraph: '', epigraphAuthor: '' },
    citationStyle: 'abnt',
    fontSize: 12,
    lineSpacing: isArticle ? 1 : 1.5,
    paper: 'a4',
  };
}

/** Faixas recomendadas de palavras no resumo (ABNT NBR 6028) e de palavras-chave */
export const ABSTRACT_LIMITS: Record<TemplateId, { min: number; max: number; keywordsMin: number; keywordsMax: number }> = {
  artigo: { min: 100, max: 250, keywordsMin: 3, keywordsMax: 5 },
  tcc: { min: 150, max: 500, keywordsMin: 3, keywordsMax: 5 },
  dissertacao: { min: 150, max: 500, keywordsMin: 3, keywordsMax: 5 },
  tese: { min: 150, max: 500, keywordsMin: 3, keywordsMax: 5 },
};

/** Fonte padrão de figuras e tabelas quando o campo está vazio */
export const DEFAULT_FIGURE_SOURCE = 'Elaborado pelo autor';

/**
 * Termos que aparecem no TEXTO do documento (editor e PDF usam exatamente estes).
 * Fonte única: o compilador e o editor devem importar daqui.
 */
export interface DocumentTerms {
  figure: string; table: string; chart: string; equation: string; section: string;
  appendix: string; annex: string; source: string; defaultSource: string;
  contents: string; references: string; listOfFigures: string; listOfTables: string; listOfCharts: string; listOfAcronyms: string;
  abstract: string; keywords: string; abstractSecondary: string; keywordsSecondary: string;
  dedication: string; acknowledgments: string;
  /** Conjunção entre os dois últimos autores em citação narrativa */
  and: string;
  etAl: string;
  /** Abreviação de página em localizadores de citação */
  page: string;
}

export const DOCUMENT_TERMS: Record<DocumentLanguage, DocumentTerms> = {
  'pt-BR': {
    figure: 'Figura', table: 'Tabela', chart: 'Quadro', equation: 'Equação', section: 'Seção',
    appendix: 'Apêndice', annex: 'Anexo', source: 'Fonte', defaultSource: 'Elaborado pelo autor',
    contents: 'Sumário', references: 'Referências', listOfFigures: 'Lista de figuras',
    listOfTables: 'Lista de tabelas', listOfCharts: 'Lista de quadros', listOfAcronyms: 'Lista de abreviaturas e siglas',
    abstract: 'Resumo', keywords: 'Palavras-chave', abstractSecondary: 'Abstract', keywordsSecondary: 'Keywords',
    dedication: 'Dedicatória', acknowledgments: 'Agradecimentos',
    and: 'e', etAl: 'et al.', page: 'p.',
  },
  en: {
    figure: 'Figure', table: 'Table', chart: 'Chart', equation: 'Equation', section: 'Section',
    appendix: 'Appendix', annex: 'Annex', source: 'Source', defaultSource: 'Prepared by the author',
    contents: 'Contents', references: 'References', listOfFigures: 'List of figures',
    listOfTables: 'List of tables', listOfCharts: 'List of charts', listOfAcronyms: 'List of abbreviations and acronyms',
    abstract: 'Abstract', keywords: 'Keywords', abstractSecondary: 'Resumo', keywordsSecondary: 'Palavras-chave',
    dedication: 'Dedication', acknowledgments: 'Acknowledgments',
    and: 'and', etAl: 'et al.', page: 'p.',
  },
};

export const LANGUAGE_LABELS: Record<DocumentLanguage, string> = {
  'pt-BR': 'Português (Brasil)',
  en: 'Inglês',
};
