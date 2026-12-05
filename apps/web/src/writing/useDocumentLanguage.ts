import { useEffect, useState } from 'react';
import type { DocumentLanguage } from '@editmytex/shared';
import { projectsApi } from '../api/client';

/**
 * Idioma do texto do documento. Usa a prop quando informada; caso contrário,
 * busca o projeto uma vez. Enquanto carrega, assume português (idioma padrão).
 */
export function useDocumentLanguage(
  projectId: string | undefined,
  override?: DocumentLanguage,
): DocumentLanguage {
  const [fetched, setFetched] = useState<DocumentLanguage | null>(null);

  useEffect(() => {
    if (override || !projectId) return;
    let active = true;
    projectsApi
      .get(projectId)
      .then((result) => {
        if (active) setFetched(result.project.settings.language);
      })
      .catch(() => {
        // Sem o projeto, mantém o idioma padrão.
      });
    return () => {
      active = false;
    };
  }, [projectId, override]);

  return override ?? fetched ?? 'pt-BR';
}
