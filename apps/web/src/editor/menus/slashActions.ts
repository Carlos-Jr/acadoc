import type { Editor } from '@tiptap/core';
import type { Range } from '@tiptap/core';
import type { Command, CommandContext } from '../../commands/types';
import { getCommandContext } from '../../commands/registry';

/**
 * Executa um comando do menu "/".
 *
 * O texto digitado depois da barra (`/eq`, por exemplo) é removido antes da
 * ação, então o comando roda exatamente na posição em que a barra estava.
 */
export function runSlashCommand({
  editor,
  range,
  command,
}: {
  editor: Editor;
  range: Range;
  command: Command;
}): void {
  editor.chain().focus().deleteRange(range).run();

  const base: CommandContext = getCommandContext() ?? {
    projectId: null,
    chapterId: null,
    editor,
    role: null,
    language: 'pt-BR',
    hasSelection: false,
    navigate: () => undefined,
  };

  void command.run({
    ...base,
    editor,
    hasSelection: !editor.state.selection.empty,
  });
}
