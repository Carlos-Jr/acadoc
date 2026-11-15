/** Busca, ordenação e rótulos dos cartões de projeto. */
import type { ProjectRole, ProjectSummary } from '@acadoc/shared';

export type ProjectSort = 'recent' | 'title';

export const PROJECT_SORT_OPTIONS: Array<{ value: ProjectSort; label: string }> = [
  { value: 'recent', label: 'Mais recentes' },
  { value: 'title', label: 'Título (A–Z)' },
];

export const PROJECT_ROLE_LABELS: Record<ProjectRole, string> = {
  owner: 'Dono',
  editor: 'Editor',
  reviewer: 'Revisor',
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

/** O papel permite editar título, configurações e duplicar. */
export function canEditProject(project: ProjectSummary): boolean {
  return project.role === 'owner' || project.role === 'editor';
}
