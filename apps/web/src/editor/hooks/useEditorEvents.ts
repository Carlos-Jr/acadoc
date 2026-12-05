import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { Comment } from '@editmytex/shared';
import { insertAcronym, insertCitation, insertFigure } from '../insert';
import { locateAnchor } from '../comments/anchors';
import { useProjectData } from '../projectStore';
import { useEditorMenu } from '../menus/editorMenuStore';
import type { AcronymSuggestion } from '../menus/editorMenuStore';
import { detectAcronymSuggestion } from '../acronymSuggest';

function findLabelPosition(editor: Editor, label: string): number | null {
  let found: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    const value = typeof node.attrs.label === 'string' ? node.attrs.label : '';
    if (value && value === label) {
      found = pos;
      return false;
    }
    return true;
  });
  return found;
}

function flash(editor: Editor, position: number): void {
  try {
    const dom = editor.view.nodeDOM(position);
    const element = dom instanceof HTMLElement ? dom : dom?.parentElement;
    if (!element) return;
    element.classList.add('editmytex-flash');
    window.setTimeout(() => element.classList.remove('editmytex-flash'), 1600);
  } catch {
    // Posição sem DOM (nó removido no meio da animação): nada a destacar.
  }
}

/**
 * `editmytex:scroll-to` — rola até um rótulo ou posição e destaca o elemento por
 * alguns instantes (usado pelo painel Estrutura).
 */
export function useScrollToTarget(editor: Editor | null): void {
  useEffect(() => {
    if (!editor) return;
    let clearFlash: number | null = null;

    const highlightRange = (from: number, to: number) => {
      editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
      editor.commands.flashCommentRange(from, to);
      flash(editor, from);
      if (clearFlash !== null) window.clearTimeout(clearFlash);
      clearFlash = window.setTimeout(() => {
        clearFlash = null;
        if (!editor.isDestroyed) editor.commands.clearCommentFlash();
      }, 1600);
    };

    const onScrollTo = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          label?: string;
          pos?: number;
          commentId?: string;
          quote?: string;
          prefix?: string;
          suffix?: string;
        }>
      ).detail;
      if (!detail) return;

      // Trecho comentado: a âncora por citação acha a posição exata mesmo que
      // o comentário não esteja na lista aberta; o destaque fica visível.
      if (detail.quote) {
        const range = locateAnchor(editor.state.doc, {
          quote: detail.quote,
          prefix: detail.prefix ?? '',
          suffix: detail.suffix ?? '',
        });
        if (range) {
          highlightRange(range.from, range.to);
          return;
        }
      }

      if (detail.commentId) {
        const element = editor.view.dom.querySelector<HTMLElement>(
          `[data-comment-id="${CSS.escape(detail.commentId)}"]`,
        );
        if (element) {
          element.scrollIntoView({ block: 'center' });
          element.classList.add('editmytex-flash');
          window.setTimeout(() => element.classList.remove('editmytex-flash'), 1600);
          return;
        }
      }

      let position: number | null = null;
      if (typeof detail.pos === 'number') position = detail.pos;
      else if (detail.label) position = findLabelPosition(editor, detail.label);

      if (position === null) return;

      const clamped = Math.min(Math.max(0, position), editor.state.doc.content.size);
      editor.chain().setTextSelection(clamped + 1).scrollIntoView().run();
      flash(editor, clamped);
    };

    window.addEventListener('editmytex:scroll-to', onScrollTo);
    return () => {
      if (clearFlash !== null) window.clearTimeout(clearFlash);
      window.removeEventListener('editmytex:scroll-to', onScrollTo);
    };
  }, [editor]);
}

/** `editmytex:insert` — inserções pedidas pelos painéis (sigla, citação, figura). */
export function useExternalInserts(editor: Editor | null): void {
  useEffect(() => {
    if (!editor) return;

    const onInsert = (event: Event) => {
      const detail = (event as CustomEvent<{ type?: string; attrs?: Record<string, unknown> }>)
        .detail;
      if (!detail?.type) return;
      const attrs = detail.attrs ?? {};

      if (detail.type === 'acronym') {
        const key = typeof attrs.key === 'string' ? attrs.key : '';
        if (key) insertAcronym(editor, key);
        return;
      }

      if (detail.type === 'citation') {
        const keys = Array.isArray(attrs.keys)
          ? attrs.keys.filter((key): key is string => typeof key === 'string')
          : typeof attrs.key === 'string'
            ? [attrs.key]
            : [];
        if (keys.length > 0) {
          insertCitation(editor, {
            keys,
            mode: attrs.mode === 'narrative' ? 'narrative' : 'parenthetical',
            locator: typeof attrs.locator === 'string' ? attrs.locator : null,
          });
        }
        return;
      }

      if (detail.type === 'figure') {
        const imageId = typeof attrs.imageId === 'string' ? attrs.imageId : '';
        const image = useProjectData.getState().images.find((item) => item.id === imageId);
        if (image) {
          insertFigure(editor, image, {
            caption: typeof attrs.caption === 'string' ? attrs.caption : undefined,
            label: typeof attrs.label === 'string' ? attrs.label : undefined,
          });
        }
      }
    };

    window.addEventListener('editmytex:insert', onInsert);
    return () => window.removeEventListener('editmytex:insert', onInsert);
  }, [editor]);
}

/** Modo foco: estado vindo do evento e da classe `focus-mode` no <body>. */
export function useFocusMode(): [boolean, (on: boolean) => void] {
  const [focus, setFocus] = useState(
    () => typeof document !== 'undefined' && document.body.classList.contains('focus-mode'),
  );

  useEffect(() => {
    const apply = (on: boolean) => {
      setFocus(on);
      document.body.classList.toggle('focus-mode', on);
    };

    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ on?: boolean }>).detail;
      if (typeof detail?.on === 'boolean') apply(detail.on);
    };

    const observer = new MutationObserver(() => {
      setFocus(document.body.classList.contains('focus-mode'));
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('editmytex:focus-mode', onEvent);
    return () => {
      observer.disconnect();
      window.removeEventListener('editmytex:focus-mode', onEvent);
    };
  }, []);

  return [focus, setFocus];
}

/**
 * Rolagem tipo máquina de escrever: com o modo foco ativo e a opção ligada
 * (classe `typewriter` no <body>), a linha do cursor fica no centro vertical.
 */
export function useTypewriter(
  editor: Editor | null,
  scrollRef: React.RefObject<HTMLDivElement | null>,
  active: boolean,
): void {
  useEffect(() => {
    if (!editor || !active) return;

    const onTransaction = () => {
      if (!document.body.classList.contains('typewriter')) return;
      const scroller = scrollRef.current;
      if (!scroller) return;
      try {
        const coords = editor.view.coordsAtPos(editor.state.selection.from);
        const rect = scroller.getBoundingClientRect();
        const delta = coords.top - (rect.top + rect.height / 2);
        if (Math.abs(delta) > 4) scroller.scrollTop += delta;
      } catch {
        // Sem layout (testes): mantém a posição atual.
      }
    };

    editor.on('transaction', onTransaction);
    return () => {
      editor.off('transaction', onTransaction);
    };
  }, [editor, scrollRef, active]);
}

/** Clique em um destaque de comentário → painel de revisão. */
export function useCommentClicks(editor: Editor | null): void {
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const element = target?.closest('[data-comment-id]');
      const commentId = element?.getAttribute('data-comment-id');
      if (!commentId) return;
      window.dispatchEvent(new CustomEvent('editmytex:focus-comment', { detail: { commentId } }));
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [editor]);
}

/** Clique em trecho marcado como pendente → ação "Concluir pendência". */
export function usePendingClicks(editor: Editor | null): void {
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const element = target?.closest('[data-editmytex-pending]');
      if (!element) return;
      let position = 0;
      try {
        position = editor.view.posAtDOM(element, 0);
      } catch {
        position = editor.state.selection.from;
      }
      useEditorMenu.getState().setPendingPopover({
        x: event.clientX,
        y: event.clientY,
        pos: position,
      });
    };
    dom.addEventListener('click', onClick);
    return () => dom.removeEventListener('click', onClick);
  }, [editor]);
}

/** Mantém os destaques de comentários sincronizados com a lista carregada. */
export function useCommentHighlights(editor: Editor | null, comments: Comment[] | undefined): void {
  useEffect(() => {
    if (!editor) return;
    editor.commands.setCommentHighlights(comments ?? []);
  }, [editor, comments]);
}

/** Completa os rótulos de seção quando o índice do projeto fica pronto. */
export function useHeadingLabelSync(editor: Editor | null): void {
  const indexReady = useProjectData((state) => state.indexReady);

  useEffect(() => {
    if (!editor || !indexReady || !editor.isEditable) return;
    editor.commands.ensureHeadingLabels();
  }, [editor, indexReady]);
}

/** Avisa o histórico (W7) de que o usuário está digitando, no máximo 1×/s. */
export function useUserTyping(editor: Editor | null, chapterId: string): void {
  useEffect(() => {
    if (!editor) return;
    let last = 0;

    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) return;
      const now = Date.now();
      if (now - last < 1000) return;
      last = now;
      window.dispatchEvent(
        new CustomEvent('editmytex:user-typing', { detail: { chapterId } }),
      );
    };

    editor.on('transaction', onTransaction);
    return () => {
      editor.off('transaction', onTransaction);
    };
  }, [editor, chapterId]);
}

/**
 * Sugestão discreta de converter uma sigla digitada em nó `acronym`.
 *
 * Vale para a chave ("LLM") e para a forma por extenso cadastrada; aparece como
 * um aviso pequeno junto ao cursor e pode ser dispensada digitando normalmente.
 */
export function useAcronymSuggestions(editor: Editor | null): void {
  useEffect(() => {
    if (!editor) return;

    const onTransaction = ({ transaction }: { transaction: { docChanged: boolean } }) => {
      if (!transaction.docChanged) {
        // Mover o cursor descarta a sugestão pendente.
        if (useEditorMenu.getState().acronymSuggestion) {
          useEditorMenu.getState().setAcronymSuggestion(null);
        }
        return;
      }
      const { $from } = editor.state.selection;
      if (!$from.parent.isTextblock) {
        useEditorMenu.getState().setAcronymSuggestion(null);
        return;
      }
      const before = $from.parent.textBetween(0, $from.parentOffset, '\n', ' ');
      const suggestion = detectAcronymSuggestion(
        before,
        useProjectData.getState().acronyms,
        $from.pos,
      );
      const current = useEditorMenu.getState().acronymSuggestion;
      const same =
        current &&
        suggestion &&
        current.from === suggestion.from &&
        current.to === suggestion.to &&
        current.acronym.key === suggestion.acronym.key;
      if (!same) useEditorMenu.getState().setAcronymSuggestion(suggestion);
    };

    editor.on('transaction', onTransaction);
    return () => {
      editor.off('transaction', onTransaction);
    };
  }, [editor]);
}

/** Converte o trecho sugerido em um nó de sigla. */
export function acceptAcronymSuggestion(editor: Editor, suggestion: AcronymSuggestion): void {
  editor
    .chain()
    .focus()
    .insertContentAt(
      { from: suggestion.from, to: suggestion.to },
      { type: 'acronym', attrs: { key: suggestion.acronym.key } },
    )
    .run();
  useEditorMenu.getState().setAcronymSuggestion(null);
}
