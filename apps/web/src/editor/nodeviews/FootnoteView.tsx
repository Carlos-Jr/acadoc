import { useCallback, useEffect, useRef, useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import { FloatingMenu } from '../menus/FloatingMenu';
import { footnoteNumberAt } from '../numbering';
import { t } from '@editmytex/shared';

/**
 * Nota de rodapé: número sobrescrito no texto; clicar abre o campo de edição
 * junto do número. A numeração acompanha o capítulo em tempo real (ignora
 * notas removidas).
 *
 * Uma nota recém-inserida abre já em edição e com o campo focado; Enter ou Esc
 * confirma o texto e devolve o cursor para depois da nota. Confirmar uma nota
 * vazia remove o nó, sem deixar resíduo no texto.
 */
export function FootnoteView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const text = typeof node.attrs.text === 'string' ? node.attrs.text : '';
  const [open, setOpen] = useState(text.trim().length === 0);
  const [draft, setDraft] = useState(text);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const closing = useRef(false);

  const number = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      footnoteNumberAt(current.state.doc, getPos() ?? 0) ?? 0,
  });

  useEffect(() => {
    setDraft(text);
  }, [text]);

  // O nó acabou de ser inserido (ou o usuário clicou no número): o campo de
  // texto recebe o foco e o cursor fica no fim do texto existente.
  useEffect(() => {
    if (!open) return;
    const focus = () => {
      const element = fieldRef.current;
      if (!element) return;
      element.focus({ preventScroll: true });
      const end = element.value.length;
      try {
        element.setSelectionRange(end, end);
      } catch {
        // Alguns navegadores de teste não expõem setSelectionRange.
      }
    };
    const frame = window.requestAnimationFrame(focus);
    const timer = window.setTimeout(focus, 40);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [open]);

  const position = useCallback((): number | null => {
    if (typeof getPos !== 'function') return null;
    const value = getPos();
    return typeof value === 'number' ? value : null;
  }, [getPos]);

  /** Coloca o cursor logo depois da nota (fim do trecho). */
  const focusAfterNote = useCallback(
    (pos: number | null) => {
      const after = pos === null ? null : pos + node.nodeSize;
      window.requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const target =
          after === null
            ? editor.state.selection.from
            : Math.min(Math.max(0, after), editor.state.doc.content.size);
        editor.chain().focus().setTextSelection(target).run();
      });
    },
    [editor, node.nodeSize],
  );

  const confirm = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const pos = position();
    const value = draft.trim();
    setOpen(false);
    if (!value) {
      // Nota vazia não fica no documento: remove e deixa o cursor no lugar.
      deleteNode();
      window.requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        const target =
          pos === null
            ? editor.state.selection.from
            : Math.min(Math.max(0, pos), editor.state.doc.content.size);
        editor.chain().focus().setTextSelection(target).run();
      });
    } else {
      updateAttributes({ text: value });
      focusAfterNote(pos);
    }
    window.setTimeout(() => {
      closing.current = false;
    }, 0);
  }, [deleteNode, draft, editor, focusAfterNote, position, updateAttributes]);

  const close = useCallback(() => {
    if (draft.trim() !== text.trim()) confirm();
    else {
      setOpen(false);
      focusAfterNote(position());
    }
  }, [confirm, draft, focusAfterNote, position, text]);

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
          aria-label={t('Nota de rodapé {0}', { 0: number || '' }).trim()}
          title={text || t('Nota de rodapé')}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => {
            if (open) close();
            else setOpen(true);
          }}
        >
          {number || '•'}
        </button>
      </span>

      {open ? (
        <FloatingMenu
          anchor={anchor}
          role="dialog"
          ariaLabel={t('Editar nota de rodapé')}
          className="footnote-popover"
          minWidth={300}
          scrollTarget={editor.view.dom}
          onClose={close}
        >
          <div className="footnote-popover__header">{t('Nota de rodapé')}</div>
          <textarea
            ref={fieldRef}
            className="footnote-popover__text"
            aria-label={t('Texto da nota de rodapé')}
            placeholder={t('Escreva a nota que aparecerá no pé da página')}
            rows={3}
            value={draft}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                confirm();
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
              <Trash2 size={14} aria-hidden="true" /> {t('Remover')}
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={confirm}
            >
              {t('Salvar nota')}
            </button>
          </div>
        </FloatingMenu>
      ) : null}
    </NodeViewWrapper>
  );
}
