import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentLanguage, ProjectRole } from '@editmytex/shared';
import { projectsApi } from '../../api/client';
import { queryKeys } from '../../api/keys';

export interface DocumentContext {
  /** Idioma do texto do documento (a interface continua em português). */
  language: DocumentLanguage;
  /** Papel do usuário no projeto; `reviewer` abre o editor somente leitura. */
  role: ProjectRole;
  /** `true` enquanto o projeto ainda não chegou do cache. */
  loading: boolean;
}

/**
 * Idioma e papel do usuário no projeto.
 *
 * Usa o mesmo cache da página do editor (`useProject`), sem disparar uma nova
 * requisição quando os dados já estão carregados; qualquer atualização feita
 * pelas configurações (por exemplo, trocar o idioma) reflete na hora.
 */
export function useDocumentContext(projectId: string | undefined): DocumentContext {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.project(projectId ?? ''),
    queryFn: () =>
      projectsApi.get(projectId ?? '').then((result) => result.project),
    enabled: Boolean(projectId) && client.getQueryData(queryKeys.project(projectId ?? '')) === undefined,
    staleTime: Infinity,
  });

  const cached = projectId ? client.getQueryData(queryKeys.project(projectId)) : undefined;
  const project = query.data ?? (cached as typeof query.data | undefined);

  return {
    language: project?.settings?.language === 'en' ? 'en' : 'pt-BR',
    role: project?.role ?? 'owner',
    loading: query.isLoading && !project,
  };
}
