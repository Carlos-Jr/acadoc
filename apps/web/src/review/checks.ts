/**
 * Verificação do documento: carga dos dados e funções puras de agrupamento.
 *
 * O painel da barra lateral é só a apresentação; a lógica vive aqui, sem React,
 * para que outros painéis (como o do Assistente) possam chamar a mesma
 * verificação e reaproveitar os mesmos agrupamentos.
 */
import type {
  Acronym,
  BibEntry,
  Chapter,
  DocumentIssue,
  ImageAsset,
  IssueSeverity,
  Project,
} from '@editmytex/shared';
import { t, checkDocument } from '@editmytex/shared';
import { ApiError, bibApi, chaptersApi, imagesApi, projectsApi } from '../api/client';
import { checkTextStyleForChapters, textIssueLocation } from './textChecks';

export interface ReviewData {
  project: Project;
  chapters: Chapter[];
  images: ImageAsset[];
  bib: BibEntry[];
  acronyms: Acronym[];
}

/** Carrega tudo o que a verificação precisa. */
export async function loadReviewData(projectId: string): Promise<ReviewData> {
  const [{ project }, { chapters: summaries }] = await Promise.all([
    projectsApi.get(projectId),
    chaptersApi.list(projectId),
  ]);

  const [chapterResponses, { images }, { entries }, acronyms] = await Promise.all([
    Promise.all(summaries.map((summary) => chaptersApi.get(projectId, summary.id))),
    imagesApi.list(projectId),
    bibApi.list(projectId),
    loadAcronyms(projectId),
  ]);

  return {
    project,
    chapters: chapterResponses.map((response) => response.chapter),
    images,
    bib: entries,
    acronyms,
  };
}

async function loadAcronyms(projectId: string): Promise<Acronym[]> {
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/acronyms`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      'error',
      t('Não foi possível carregar as siglas do projeto.'),
    );
  }
  const body = (await response.json()) as { acronyms?: Acronym[] };
  return body.acronyms ?? [];
}

/**
 * Roda a verificação sobre dados já carregados. Função pura: o mesmo resultado
 * para os mesmos dados, sem rede nem estado de interface.
 */
export function evaluateDocument(data: ReviewData): DocumentIssue[] {
  const included = data.chapters.filter((chapter) => chapter.included !== false);
  return [
    ...checkDocument({
      project: data.project,
      chapters: data.chapters,
      images: data.images,
      bib: data.bib,
      acronyms: data.acronyms,
    }),
    ...checkTextStyleForChapters(included),
  ];
}

/**
 * Dispara o evento que leva o editor até o ponto do problema.
 *
 * Nas verificações textuais o alvo é o título da seção; depois que o capítulo
 * abre, repetimos a rolagem com o trecho exato (o editor localiza por citação).
 */
export function navigateToIssue(issue: DocumentIssue): boolean {
  if (!issue.chapterId) return false;
  window.dispatchEvent(
    new CustomEvent('editmytex:navigate', {
      detail: { chapterId: issue.chapterId, target: issue.target },
    }),
  );

  const location = textIssueLocation(issue);
  if (location) {
    const scroll = () => {
      window.dispatchEvent(
        new CustomEvent('editmytex:scroll-to', {
          detail: { ...location },
        }),
      );
    };
    window.setTimeout(scroll, 160);
    window.setTimeout(scroll, 800);
  }
  return true;
}

/** Dispara o evento que abre as configurações na aba certa. */
export function openIssueSettings(tab: NonNullable<DocumentIssue['settingsTab']>): void {
  window.dispatchEvent(new CustomEvent('editmytex:open-settings', { detail: { tab } }));
}

export const SEVERITY_LABEL: Record<IssueSeverity, string> = {
  error: t('Erro'),
  warning: t('Aviso'),
  info: t('Sugestão'),
};

/** Ordem de exibição das categorias dentro de cada capítulo. */
export const CATEGORY_ORDER = [
  t('Configurações'),
  t('Estrutura'),
  t('Texto'),
  t('Referências cruzadas'),
  t('Figuras e tabelas'),
  t('Referências'),
  t('Siglas'),
];

export function categoryFor(code: string): string {
  switch (code) {
    case 'abstract_length':
    case 'keywords_count':
    case 'missing_required_info':
    case 'no_bibliography_but_citations':
      return t('Configurações');
    case 'empty_chapter':
    case 'chapter_without_text_after_heading':
    case 'heading_skip':
    case 'very_long_paragraph':
    case 'pending_marker':
    case 'hints_remaining':
      return t('Estrutura');
    case 'sentence_start_lowercase':
    case 'punctuation_without_space':
      return t('Texto');
    case 'broken_crossref':
    case 'duplicate_label':
      return t('Referências cruzadas');
    case 'figure_without_image':
    case 'figure_without_caption':
    case 'figure_without_source':
    case 'figure_not_referenced':
    case 'table_without_caption':
    case 'table_without_source':
    case 'table_not_referenced':
    case 'image_unused':
      return t('Figuras e tabelas');
    case 'missing_bib_entry':
    case 'unused_bib_entry':
    case 'bib_missing_fields':
    case 'duplicate_bib_entry':
      return t('Referências');
    case 'undefined_acronym':
    case 'acronym_unused':
      return t('Siglas');
    default:
      return t('Outros');
  }
}

export interface IssueCategory {
  name: string;
  issues: DocumentIssue[];
}

export interface IssueGroup {
  key: string;
  title: string;
  categories: IssueCategory[];
}

function categoryIndex(name: string): number {
  const index = CATEGORY_ORDER.indexOf(name);
  return index === -1 ? CATEGORY_ORDER.length : index;
}

/**
 * Agrupa erros e avisos por capítulo (na ordem do documento) e, dentro dele,
 * por categoria. Problemas sem capítulo formam o grupo "Documento" no topo.
 */
export function groupIssues(
  issues: DocumentIssue[],
  chapters: ReadonlyArray<{ id: string; title: string }> = [],
): IssueGroup[] {
  const chapterOrder = new Map<string, number>();
  chapters.forEach((chapter, index) => chapterOrder.set(chapter.id, index));

  const chapterTitles = new Map<string, string>();
  chapters.forEach((chapter) => chapterTitles.set(chapter.id, chapter.title.trim()));

  const groups = new Map<string, { title: string; order: number; issues: DocumentIssue[] }>();
  for (const issue of issues) {
    const key = issue.chapterId ?? '__documento';
    const existing = groups.get(key);
    if (existing) {
      existing.issues.push(issue);
      continue;
    }
    groups.set(key, {
      title: issue.chapterId ? chapterTitles.get(issue.chapterId) || t('Capítulo') : t('Documento'),
      order: issue.chapterId ? (chapterOrder.get(issue.chapterId) ?? Number.MAX_SAFE_INTEGER) : -1,
      issues: [issue],
    });
  }

  return [...groups.entries()]
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([key, group]) => {
      const byCategory = new Map<string, DocumentIssue[]>();
      for (const issue of group.issues) {
        const category = categoryFor(issue.code);
        const list = byCategory.get(category);
        if (list) list.push(issue);
        else byCategory.set(category, [issue]);
      }

      const categories = [...byCategory.entries()]
        .map(([name, categoryIssues]) => ({ name, issues: categoryIssues }))
        .sort((a, b) => categoryIndex(a.name) - categoryIndex(b.name));

      return { key, title: group.title, categories };
    });
}

/** Nome de cada sugestão para o título agregado ("28 imagens não usadas"). */
const SUGGESTION_TITLES: Record<string, [singular: string, plural: string]> = {
  image_unused: [t('imagem não usada'), t('imagens não usadas')],
  unused_bib_entry: [t('referência não citada'), t('referências não citadas')],
  acronym_unused: [t('sigla não usada'), t('siglas não usadas')],
  hints_remaining: [t('dica da estrutura guiada'), t('dicas da estrutura guiada')],
  figure_without_source: [t('figura sem fonte'), t('figuras sem fonte')],
  table_without_source: [t('tabela sem fonte'), t('tabelas sem fonte')],
  very_long_paragraph: [t('parágrafo muito longo'), t('parágrafos muito longos')],
  chapter_without_text_after_heading: [t('título sem texto'), t('títulos sem texto')],
  sentence_start_lowercase: [t('frase com inicial minúscula'), t('frases com inicial minúscula')],
  punctuation_without_space: [t('pontuação sem espaço'), t('pontuações sem espaço')],
};

export interface SuggestionGroup {
  code: string;
  label: string;
  issues: DocumentIssue[];
}

/**
 * Agrupa as sugestões por tipo. O título já carrega a contagem, para que
 * dezenas de itens iguais não ocupem a lista com linhas repetidas.
 */
export function groupSuggestions(issues: DocumentIssue[]): SuggestionGroup[] {
  const byCode = new Map<string, DocumentIssue[]>();
  for (const issue of issues) {
    const list = byCode.get(issue.code);
    if (list) list.push(issue);
    else byCode.set(issue.code, [issue]);
  }

  return [...byCode.entries()]
    .map(([code, groupIssues]) => {
      const names = SUGGESTION_TITLES[code];
      const label = names
        ? `${groupIssues.length} ${groupIssues.length === 1 ? names[0] : names[1]}`
        : groupIssues.length === 1
          ? groupIssues[0]!.message
          : `${groupIssues.length} ${(categoryFor(code) || 'outros').toLowerCase()}`;
      return { code, label, issues: groupIssues };
    })
    .sort((a, b) => b.issues.length - a.issues.length);
}

/** Separa o que pede ação (erros e avisos) do que é sugestão. */
export function splitIssues(issues: DocumentIssue[]): {
  problems: DocumentIssue[];
  suggestions: DocumentIssue[];
} {
  return {
    problems: issues.filter((issue) => issue.severity !== 'info'),
    suggestions: issues.filter((issue) => issue.severity === 'info'),
  };
}

/** "3 erros", "1 aviso"… */
export function plural(value: number, singular: string, pluralForm: string): string {
  return `${value} ${value === 1 ? singular : pluralForm}`;
}
