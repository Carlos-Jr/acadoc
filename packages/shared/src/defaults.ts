import type { DocumentSettings, TemplateId } from './types.js';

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

export function defaultSettings(template: TemplateId, title = ''): DocumentSettings {
  const isArticle = template === 'artigo';
  return {
    template,
    info: {
      title, subtitle: '', authors: [], advisor: '', coAdvisor: '',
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
      bibliography: true,
    },
    citationStyle: 'abnt',
    fontSize: 12,
    lineSpacing: isArticle ? 1 : 1.5,
    paper: 'a4',
  };
}
