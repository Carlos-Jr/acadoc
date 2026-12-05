import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Bold, Italic, Link2, MessageSquarePlus, X } from 'lucide-react';
import { errorMessage } from '../../api/client';
import { useToast } from '../../ui';
import { AssistantBubbleButton } from '../../assistant';
import { computeAnchor } from '../comments/anchors';
import { useCreateComment } from '../hooks/useComments';
import { anchorAt, documentRect } from '../menus/anchor';
import { FloatingMenu } from '../menus/FloatingMenu';
import { t } from '@editmytex/shared';

export interface SelectionMenuProps {
  editor: Editor;
  projectId: string;
  chapterId: string;
}

interface ComposerState {
  from: number;
  to: number;
  quote: string;
}

/**
 * Endereço digitado no campo de link, pronto para o editor.
 *
 * Aceita http(s), mailto e tel; um domínio solto ("exemplo.com") ganha
 * `https://`; um endereço de e-mail ganha `mailto:`. Qualquer outra coisa é
 * recusada (o editor nunca recebe um endereço executável).
 */
export function normalizeLinkHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(value)) return value;
  if (/^[^\s@]+\.[^\s]+$/.test(value)) return `https://${value}`;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return `mailto:${value}`;
  return null;
}

/**
 * Menu flutuante da seleção: formatação do trecho, link, comentar (também no
 * modo somente leitura) e o botão do assistente, quando o módulo está
 * disponível.
 *
 * O menu some ao perder a seleção ou o foco do texto (inclusive ao clicar na
 * barra de ferramentas) e acompanha a rolagem do cartão do editor.
 */
export function SelectionMenu({ editor, projectId, chapterId }: SelectionMenuProps) {
  const toast = useToast();
  const createComment = useCreateComment(projectId);
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [body, setBody] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkValue, setLinkValue] = useState('');
  const [dismissed, setDismissed] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selection = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      from: current.state.selection.from,
      to: current.state.selection.to,
      empty: current.state.selection.empty,
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      link: current.isActive('link'),
      editable: current.isEditable,
    }),
  });

  const rect = useMemo(
    () => (selection.empty ? null : documentRect(editor, selection.from, selection.to)),
    [editor, selection.from, selection.to, selection.empty],
  );
  // A âncora é viva: ao rolar, o menu acompanha o trecho (ou se esconde).
  const liveAnchor = useMemo(
    () => anchorAt(editor, selection.from, selection.to),
    [editor, selection.from, selection.to],
  );

  // Uma nova seleção reabre o menu mesmo depois de ele ter sido dispensado.
  useEffect(() => {
    setDismissed(false);
    setLinkOpen(false);
  }, [selection.from, selection.to]);

  useEffect(() => {
    const dom = editor.view.dom;
    const onFocus = () => setDismissed(false);
    const onBlur = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      // O foco foi para um campo/atalho do próprio menu (link, por exemplo).
      if (next && menuRef.current?.contains(next)) return;
      setDismissed(true);
      setLinkOpen(false);
    };
    editor.on('focus', onFocus);
    dom.addEventListener('blur', onBlur, true);
    return () => {
      editor.off('focus', onFocus);
      dom.removeEventListener('blur', onBlur, true);
    };
  }, [editor]);

  const openComposer = () => {
    if (selection.empty) return;
    const anchor = computeAnchor(editor.state.doc, selection.from, selection.to);
    if (!anchor.quote) return;
    setBody('');
    setComposer({
      from: selection.from,
      to: selection.to,
      quote: anchor.quote,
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
          toast.push(t('Comentário adicionado.'));
          setComposer(null);
          setBody('');
          // Fecha o menu de seleção: o destaque do comentário já aparece no texto.
          editor.commands.setTextSelection(editor.state.selection.to);
        },
        onError: (error) =>
          toast.push(errorMessage(error, t('Não foi possível adicionar o comentário.')), 'error'),
      },
    );
  };

  const openLink = () => {
    const href = editor.getAttributes('link').href;
    setLinkValue(typeof href === 'string' ? href : '');
    setLinkOpen(true);
  };

  const applyLink = () => {
    const href = normalizeLinkHref(linkValue);
    if (!href) {
      toast.push(t('Digite um endereço válido, como exemplo.com ou https://exemplo.com.'), 'error');
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    setLinkOpen(false);
  };

  const removeLink = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkOpen(false);
  };

  if (composer) {
    return (
      <FloatingMenu
        anchor={anchorAt(editor, composer.from, composer.to)}
        placement="top-start"
        role="dialog"
        ariaLabel={t('Novo comentário')}
        className="comment-composer"
        minWidth={320}
        scrollTarget={editor.view.dom}
        onClose={() => setComposer(null)}
      >
        <div className="comment-composer__header">
          <span>{t('Comentar trecho')}</span>
          <button
            type="button"
            className="comment-composer__close"
            aria-label={t('Fechar comentário')}
            onClick={() => setComposer(null)}
          >
            <X size={15} />
          </button>
        </div>
        <blockquote className="comment-composer__quote">{composer.quote}</blockquote>
        <textarea
          className="comment-composer__text"
          aria-label={t('Texto do comentário')}
          placeholder={t('O que precisa ser revisado neste trecho?')}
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
            {t('Cancelar')}
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={!body.trim() || createComment.isPending}
            onClick={submit}
          >
            {t('Comentar')}
          </button>
        </div>
      </FloatingMenu>
    );
  }

  if (selection.empty || !rect) return null;

  return (
    <FloatingMenu
      ref={menuRef}
      anchor={liveAnchor}
      placement="top-start"
      role="menu"
      ariaLabel={t('Ações do trecho')}
      className={linkOpen ? 'selection-menu selection-menu--form' : 'selection-menu'}
      minWidth={0}
      scrollTarget={editor.view.dom}
      hidden={dismissed}
    >
      {linkOpen ? (
        <form
          className="selection-menu__link"
          onSubmit={(event) => {
            event.preventDefault();
            applyLink();
          }}
        >
          <Link2 size={14} aria-hidden="true" />
          <input
            className="selection-menu__link-input"
            aria-label={t('Endereço do link')}
            placeholder="exemplo.com"
            autoFocus
            value={linkValue}
            onChange={(event) => setLinkValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                setLinkOpen(false);
              }
            }}
          />
          <button type="submit" className="selection-menu__button">
            {t('Aplicar')}
          </button>
          {selection.link ? (
            <button
              type="button"
              className="selection-menu__button selection-menu__button--quiet"
              onClick={removeLink}
            >
              {t('Remover')}
            </button>
          ) : null}
          <button
            type="button"
            className="selection-menu__icon"
            aria-label={t('Fechar campo de link')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setLinkOpen(false)}
          >
            <X size={13} />
          </button>
        </form>
      ) : (
        <>
          {selection.editable ? (
            <>
              <button
                type="button"
                className="selection-menu__icon"
                aria-label={t('Negrito')}
                aria-pressed={selection.bold}
                title={t('Negrito (Ctrl+B)')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor.chain().focus().toggleBold().run()}
              >
                <Bold size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="selection-menu__icon"
                aria-label={t('Itálico')}
                aria-pressed={selection.italic}
                title={t('Itálico (Ctrl+I)')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => editor.chain().focus().toggleItalic().run()}
              >
                <Italic size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="selection-menu__icon"
                aria-label={t('Link')}
                aria-pressed={selection.link}
                title={t('Link')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={openLink}
              >
                <Link2 size={15} aria-hidden="true" />
              </button>
              <span className="selection-menu__divider" aria-hidden="true" />
            </>
          ) : null}
          <button
            type="button"
            className="selection-menu__button"
            aria-label={t('Comentar')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={openComposer}
          >
            <MessageSquarePlus size={15} aria-hidden="true" />
            {t('Comentar')}
          </button>
          {AssistantBubbleButton ? (
            <span className="selection-menu__assistant">
              <AssistantBubbleButton editor={editor} projectId={projectId} chapterId={chapterId} />
            </span>
          ) : null}
        </>
      )}
    </FloatingMenu>
  );
}
