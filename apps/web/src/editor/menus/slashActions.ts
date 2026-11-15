import type { Editor } from '@tiptap/core';
import type { Range } from '@tiptap/core';
import { insertFootnote } from '../insert';
import { anchorAt } from './anchor';
import { useEditorMenu } from './editorMenuStore';
import type { SlashCommand } from './slashCommands';

/**
 * Executa um comando do menu "/".
 *
 * O texto digitado depois da barra (`/eq`, por exemplo) é removido antes da
 * ação. Seletores abrem junto do cursor, na posição em que a barra estava.
 */
export function runSlashCommand({
  editor,
  range,
  command,
}: {
  editor: Editor;
  range: Range;
  command: SlashCommand;
}): void {
  const position = range.from;
  editor.chain().focus().deleteRange(range).run();
  const menu = useEditorMenu.getState();

  switch (command.id) {
    case 'heading1':
      editor.chain().focus().setHeading({ level: 1 }).run();
      break;
    case 'heading2':
      editor.chain().focus().setHeading({ level: 2 }).run();
      break;
    case 'heading3':
      editor.chain().focus().setHeading({ level: 3 }).run();
      break;
    case 'bulletList':
      editor.chain().focus().toggleBulletList().run();
      break;
    case 'orderedList':
      editor.chain().focus().toggleOrderedList().run();
      break;
    case 'blockquote':
      editor.chain().focus().toggleBlockquote().run();
      break;
    case 'separator':
      editor.chain().focus().setHorizontalRule().run();
      break;
    case 'table':
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run();
      break;
    case 'figure':
      menu.openPicker('figure', anchorAt(editor, position));
      break;
    case 'equation':
      menu.setEquationOpen(true);
      break;
    case 'inlineEquation':
      menu.openPicker('inlineEquation', anchorAt(editor, position));
      break;
    case 'citation':
      menu.openPicker('citation', anchorAt(editor, position));
      break;
    case 'crossref':
      menu.openPicker('crossref', anchorAt(editor, position));
      break;
    case 'footnote':
      insertFootnote(editor);
      break;
    case 'acronym':
      menu.openPicker('acronym', anchorAt(editor, position));
      break;
    case 'assistant':
      window.dispatchEvent(
        new CustomEvent('acadoc:assistant', {
          detail: { mode: 'continue', editor, pos: position },
        }),
      );
      break;
    case 'focus':
      window.dispatchEvent(new CustomEvent('acadoc:focus-mode', { detail: { on: true } }));
      break;
  }
}
