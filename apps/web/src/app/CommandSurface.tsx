/**
 * Superfície de comandos do aplicativo.
 *
 * Montada uma vez em `App`: registra as fontes fixas (aplicação, editor e
 * texto) e renderiza a paleta. O contexto (projeto, capítulo, editor, papel,
 * idioma e seleção) é publicado pela página do editor com
 * `<CommandContextProvider>`.
 */
import { useEffect } from 'react';
import { useAssistantStatus } from '../assistant';
import { CommandPalette } from '../commands';
import { TextColorDialog } from './TextColorDialog';
import { useStyleReview } from '../writing';
import { useAuth } from './AuthContext';
import { registerAppCommands } from './commands/sources';

export function CommandSurface() {
  const { user, isAdmin } = useAuth();
  const { enabled: styleReviewEnabled } = useStyleReview();
  const { enabled: assistantEnabled } = useAssistantStatus();

  useEffect(() => {
    return registerAppCommands({ isAdmin, styleReviewEnabled, assistantEnabled });
  }, [assistantEnabled, isAdmin, styleReviewEnabled]);

  return (
    <>
      <CommandPalette userId={user?.id ?? null} />
      <TextColorDialog />
    </>
  );
}
