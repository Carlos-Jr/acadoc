/** Chaves de consulta do React Query, centralizadas para evitar divergências. */
export const queryKeys = {
  me: ['me'] as const,
  users: ['users'] as const,
  projects: ['projects'] as const,
  project: (projectId: string) => ['project', projectId] as const,
  chapters: (projectId: string) => ['project', projectId, 'chapters'] as const,
  chapter: (projectId: string, chapterId: string) =>
    ['project', projectId, 'chapter', chapterId] as const,
  images: (projectId: string) => ['project', projectId, 'images'] as const,
  bibliography: (projectId: string) => ['project', projectId, 'bibliography'] as const,
  compileJob: (projectId: string, jobId: string) =>
    ['project', projectId, 'compile', jobId] as const,
};
