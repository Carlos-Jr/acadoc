/**
 * Atualização dos painéis depois de uma ferramenta do servidor.
 *
 * `adicionar_referencia` e `adicionar_sigla` mudam dados do projeto: as
 * consultas de bibliografia e de siglas são invalidadas para os painéis
 * laterais mostrarem a entrada nova sem recarregar a página.
 */
import type { QueryClient } from '@tanstack/react-query';
import type { AssistantServerToolName } from '@editmytex/shared';

import { queryKeys } from '../../api/keys';

export function invalidateAfterAssistantTool(
  client: QueryClient,
  projectId: string,
  name: AssistantServerToolName,
  ok: boolean,
): boolean {
  if (!ok) return false;

  if (name === 'adicionar_referencia') {
    void client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) });
    return true;
  }

  if (name === 'adicionar_sigla') {
    void client.invalidateQueries({ queryKey: queryKeys.acronyms(projectId) });
    return true;
  }

  return false;
}
