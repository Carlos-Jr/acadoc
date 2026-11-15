import { useMemo, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { MessageSquarePlus, X } from 'lucide-react';
import { errorMessage } from '../../api/client';
import { useToast } from '../../ui';
import { AssistantBubbleButton } from '../../assistant';
import { computeAnchor } from '../comments/anchors';
import { useCreateComment } from '../hooks/useComments';
import { documentRect } from '../menus/anchor';
import { FloatingMenu } from '../menus/FloatingMenu';

export interface SelectionMenuProps {
  editor: Editor;
  projectId: string;
  chapterId: string;
}

interface ComposerState {
  from: number;
  to: number;
  quote: string;
  rect: DOMRect | null;
}

/**
 * Menu flutuante da seleção: comentar (também no modo somente leitura) e o
 * botão do assistente, quando o módulo está disponível.
 */
export function SelectionMenu({ editor, projectId, chapterId }: SelectionMenuProps) {
  const toast = useToast();
  const createComment = useCreateComment(projectId);
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [body, setBody] = useState('');

  const selection = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      from: current.state.selection.from,
      to: current.state.selection.to,
      empty: current.state.selection.empty,
    }),
  });

  const rect = useMemo(
    () => (selection.empty ? null : documentRect(editor, selection.from, selection.to)),
    [editor, selection.from, selection.to, selection.empty],
  );

  const openComposer = () => {
    if (selection.empty) return;
    const anchor = computeAnchor(editor.state.doc, selection.from, selection.to);
    if (!anchor.quote) return;
    setBody('');
    setComposer({
      from: selection.from,
      to: selection.to,
      quote: anchor.quote,
      rect,
    });
  };

  const submit = () => {
    if (!composer || !body.trim()) return;
    const full = computeAnchor(editor.state.doc, composer.from, composer.to);
    createComment.mutate(
      {
        chapterId,
        anchor: {
          quote: full.quote || composer.quote,
          prefix: full.prefix,
          suffix: full.suffix,
        },
        body: body.trim(),
      },
      {
        onSuccess: () => {
          toast.push('Comentário adicionado.');
          setComposer(null);
          setBody('');
          // Fecha o menu de seleção: o destaque do comentário já aparece no texto.
          editor.commands.setTextSelection(editor.state.selection.to);
        },
        onError: (error) =>
          toast.push(errorMessage(error, 'Não foi possível adicionar o comentário.'), 'error'),
      },
    );
  };

  if (composer) {
    return (
      <FloatingMenu
        anchor={() => composer.rect}
        placement="top-start"
        role="dialog"
        ariaLabel="Novo comentário"
        className="comment-composer"
        minWidth={320}
        onClose={() => setComposer(null)}
      >
        <div className="comment-composer__header">
          <span>Comentar trecho</span>
          <button
            type="button"
            className="comment-composer__close"
            aria-label="Fechar comentário"
            onClick={() => setComposer(null)}
          >
            <X size={15} />
          </button>
        </div>
        <blockquote className="comment-composer__quote">{composer.quote}</blockquote>
        <textarea
          className="comment-composer__text"
          aria-label="Texto do comentário"
          placeholder="O que precisa ser revisado neste trecho?"
          rows={3}
          autoFocus
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit();
          }}
        />
        <div className="comment-composer__actions">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setComposer(null)}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={!body.trim() || createComment.isPending}
            onClick={submit}
          >
            Comentar
          </button>
        </div>
      </FloatingMenu>
    );
  }

  if (selection.empty || !rect) return null;

  return (
    <FloatingMenu
      anchor={() => rect}
      placement="top-start"
      role="menu"
      ariaLabel="Ações do trecho"
      className="selection-menu"
      minWidth={0}
    >
      <button
        type="button"
        className="selection-menu__button"
        aria-label="Comentar"
        onMouseDown={(event) => event.preventDefault()}
        onClick={openComposer}
      >
        <MessageSquarePlus size={15} aria-hidden="true" />
        Comentar
      </button>
      {AssistantBubbleButton ? (
        <span className="selection-menu__assistant">
          <AssistantBubbleButton editor={editor} projectId={projectId} chapterId={chapterId} />
        </span>
      ) : null}
    </FloatingMenu>
  );
}
