import type { Editor } from '@tiptap/core';
import { useEditorMenu } from '../menus/editorMenuStore';
import { FloatingMenu } from '../menus/FloatingMenu';
import { anchorAt } from '../menus/anchor';

/** Ação rápida ao clicar em um trecho marcado como pendente. */
export function PendingPopover({ editor }: { editor: Editor }) {
  const popover = useEditorMenu((state) => state.pendingPopover);
  const setPopover = useEditorMenu((state) => state.setPendingPopover);

  if (!popover) return null;

  const complete = () => {
    editor
      .chain()
      .focus()
      .setTextSelection(popover.pos)
      .extendMarkRange('pending')
      .unsetMark('pending')
      .run();
    setPopover(null);
  };

  return (
    <FloatingMenu
      anchor={anchorAt(editor, popover.pos)}
      role="menu"
      ariaLabel="Pendência"
      className="pending-popover"
      minWidth={200}
      scrollTarget={editor.view.dom}
      onClose={() => setPopover(null)}
    >
      <button type="button" className="pending-popover__button" onClick={complete}>
        Concluir pendência
      </button>
    </FloatingMenu>
  );
}
