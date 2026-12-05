/** Busca, ordenação e rótulos dos cartões de projeto. */
import type { ProjectRole, ProjectSummary } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export type ProjectSort = 'recent' | 'title';

export const PROJECT_SORT_OPTIONS: Array<{ value: ProjectSort; label: string }> = [
  { value: 'recent', label: t('Mais recentes') },
  { value: 'title', label: t('Título (A–Z)') },
];

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  owner: t('Dono'),
  editor: t('Editor'),
  reviewer: t('Revisor'),
};

/** Remove acentos e caixa para comparar títulos. */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Filtra pelo título, ignorando acentos e maiúsculas. */
export function filterProjects(
  projects: ProjectSummary[],
  query: string,
): ProjectSummary[] {
  const needle = normalizeSearch(query);
  if (!needle) return projects;
  return projects.filter((project) => normalizeSearch(project.title).includes(needle));
}

/** Ordena por edição recente ou por título. */
export function sortProjects(projects: ProjectSummary[], sort: ProjectSort): ProjectSummary[] {
  const list = [...projects];
  if (sort === 'title') {
    return list.sort((left, right) =>
      left.title.localeCompare(right.title, 'pt-BR', { sensitivity: 'base' }),
    );
  }
  return list.sort(
    (left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime(),
  );
}

/** Um projeto é compartilhado quando o usuário não é o dono. */
export function isSharedProject(project: ProjectSummary): boolean {
  return project.role !== 'owner';
}

/** Abas da tela de projetos: os meus documentos e os compartilhados comigo. */
export type ProjectsTab = 'mine' | 'shared';

export const PROJECT_TAB_LABELS: Record<ProjectsTab, string> = {
  mine: t('Meus documentos'),
  shared: t('Compartilhados comigo'),
};

/** Separa os projetos pela aba a que pertencem. */
export function projectsForTab(
  projects: ProjectSummary[],
  tab: ProjectsTab,
): ProjectSummary[] {
  return projects.filter((project) =>
    tab === 'shared' ? isSharedProject(project) : !isSharedProject(project),
  );
}

/** Quantos projetos há em cada aba, sem aplicar a busca. */
export function countProjectsByTab(projects: ProjectSummary[]): Record<ProjectsTab, number> {
  const counts: Record<ProjectsTab, number> = { mine: 0, shared: 0 };
  for (const project of projects) {
    counts[isSharedProject(project) ? 'shared' : 'mine'] += 1;
  }
  return counts;
}

/** O papel permite editar título, configurações e duplicar. */
export function canEditProject(project: ProjectSummary): boolean {
  return project.role === 'owner' || project.role === 'editor';
}
