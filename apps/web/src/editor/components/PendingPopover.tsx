import type { Editor } from '@tiptap/core';
import { useEditorMenu } from '../menus/editorMenuStore';
import { FloatingMenu } from '../menus/FloatingMenu';

/** Ação rápida ao clicar em um trecho marcado como pendente. */
export function PendingPopover({ editor }: { editor: Editor }) {
  const popover = useEditorMenu((state) => state.pendingPopover);
  const setPopover = useEditorMenu((state) => state.setPendingPopover);

  if (!popover) return null;

  const anchor = () => new DOMRect(popover.x, popover.y, 0, 0);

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
      anchor={anchor}
      role="menu"
      ariaLabel="Pendência"
      className="pending-popover"
      minWidth={200}
      onClose={() => setPopover(null)}
    >
      <button type="button" className="pending-popover__button" onClick={complete}>
        Concluir pendência
      </button>
    </FloatingMenu>
  );
}
