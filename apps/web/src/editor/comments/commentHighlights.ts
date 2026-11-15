/**
 * Destaques dos comentários abertos no capítulo.
 *
 * As âncoras são localizadas por citação de texto (quote + prefix + suffix),
 * então continuam no lugar certo depois de pequenas edições. Clicar em um
 * destaque emite `acadoc:focus-comment` para o painel de revisão.
 */
import { Extension } from '@tiptap/core';
import type { Comment } from '@acadoc/shared';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { commentRanges } from '../comments/anchors';

export interface CommentHighlightsState {
  comments: Comment[];
}

interface CommentHighlightsMeta {
  comments?: Comment[];
}

export const commentHighlightsKey = new PluginKey<CommentHighlightsState>('acadocComments');

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commentHighlights: {
      /** Atualiza os comentários destacados no documento. */
      setCommentHighlights: (comments: Comment[]) => ReturnType;
    };
  }
}

export const CommentHighlights = Extension.create({
  name: 'commentHighlights',

  addProseMirrorPlugins() {
    return [
      new Plugin<CommentHighlightsState>({
        key: commentHighlightsKey,
        state: {
          init: () => ({ comments: [] }),
          apply(transaction, previous) {
            const meta = transaction.getMeta(commentHighlightsKey) as
              | CommentHighlightsMeta
              | undefined;
            if (meta?.comments) return { comments: meta.comments };
            return previous;
          },
        },
        props: {
          decorations(state) {
            const plugin = commentHighlightsKey.getState(state);
            if (!plugin || plugin.comments.length === 0) return null;

            const decorations = commentRanges(state.doc, plugin.comments).map((range) =>
              Decoration.inline(range.from, range.to, {
                class: 'comment-highlight',
                'data-comment-id': range.commentId,
              }),
            );
            return decorations.length > 0 ? DecorationSet.create(state.doc, decorations) : null;
          },
        },
      }),
    ];
  },

  addCommands() {
    return {
      setCommentHighlights:
        (comments: Comment[]) =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(state.tr.setMeta(commentHighlightsKey, { comments }));
          }
          return true;
        },
    };
  },
});
