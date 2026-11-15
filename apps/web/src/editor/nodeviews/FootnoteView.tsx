import { useEffect, useRef, useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import { FloatingMenu } from '../menus/FloatingMenu';
import { footnoteNumberAt } from '../numbering';

/**
 * Nota de rodapé: número sobrescrito no texto; clicar abre o campo de edição
 * junto do número. A numeração acompanha o capítulo em tempo real (ignora
 * notas removidas).
 */
export function FootnoteView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
  const [open, setOpen] = useState(text.trim().length === 0);
  const [draft, setDraft] = useState(text);
  const anchorRef = useRef<HTMLSpanElement | null>(null);

  const number = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      footnoteNumberAt(current.state.doc, getPos() ?? 0) ?? 0,
  });

  useEffect(() => {
    setDraft(text);
  }, [text]);

  const anchor = () => {
    const element = anchorRef.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return new DOMRect(rect.left, rect.top, rect.width, rect.height);
  };

  return (
    <NodeViewWrapper as="span" className="footnote-node" contentEditable={false}>
      <span ref={anchorRef} className="footnote-node__anchor">
        <button
          type="button"
          className="footnote-ref"
          aria-label={`Nota de rodapé ${number || ''}`.trim()}
          title={text || 'Nota de rodapé'}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => setOpen((value) => !value)}
        >
          {number || '•'}
        </button>
      </span>

      {open ? (
        <FloatingMenu
          anchor={anchor}
          role="dialog"
          ariaLabel="Editar nota de rodapé"
          className="footnote-popover"
          minWidth={300}
          onClose={() => setOpen(false)}
        >
          <div className="footnote-popover__header">Nota de rodapé</div>
          <textarea
            className="footnote-popover__text"
            aria-label="Texto da nota de rodapé"
            placeholder="Escreva a nota que aparecerá no pé da página"
            rows={3}
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setOpen(false);
              }
            }}
          />
          <div className="footnote-popover__actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm footnote-popover__remove"
              onClick={() => {
                setOpen(false);
                deleteNode();
              }}
            >
              <Trash2 size={14} aria-hidden="true" /> Remover
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => {
                updateAttributes({ text: draft.trim() });
                setOpen(false);
              }}
            >
              Salvar nota
            </button>
          </div>
        </FloatingMenu>
      ) : null}
    </NodeViewWrapper>
  );
}
