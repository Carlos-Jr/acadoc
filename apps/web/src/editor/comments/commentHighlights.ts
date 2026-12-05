/**
 * Destaques dos comentários abertos no capítulo.
 *
 * As âncoras são localizadas por citação de texto (quote + prefix + suffix),
 * então continuam no lugar certo depois de pequenas edições. Clicar em um
 * destaque emite `editmytex:focus-comment` para o painel de revisão.
 *
 * O plugin também desenha um destaque temporário para o trecho pedido por
 * `editmytex:scroll-to`, mesmo quando o comentário não está na lista aberta.
 */
import { Extension } from '@tiptap/core';
import type { Comment } from '@editmytex/shared';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { commentRanges } from '../comments/anchors';

export interface FlashRange {
  from: number;
  to: number;
}

export interface CommentHighlightsState {
  comments: Comment[];
  flash: FlashRange | null;
}

interface CommentHighlightsMeta {
  comments?: Comment[];
  flash?: FlashRange | null;
}

export const commentHighlightsKey = new PluginKey<CommentHighlightsState>('editmytexComments');

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commentHighlights: {
      /** Atualiza os comentários destacados no documento. */
      setCommentHighlights: (comments: Comment[]) => ReturnType;
      /** Destaca temporariamente um trecho (usado por `editmytex:scroll-to`). */
      flashCommentRange: (from: number, to: number) => ReturnType;
      /** Remove o destaque temporário. */
      clearCommentFlash: () => ReturnType;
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
          init: () => ({ comments: [], flash: null }),
          apply(transaction, previous) {
            const meta = transaction.getMeta(commentHighlightsKey) as
              | CommentHighlightsMeta
              | undefined;
            if (!meta) return previous;
            return {
              comments: meta.comments ?? previous.comments,
              flash: meta.flash === undefined ? previous.flash : meta.flash,
            };
          },
        },
        props: {
          decorations(state) {
            const plugin = commentHighlightsKey.getState(state);
            if (!plugin) return null;

            const decorations = commentRanges(state.doc, plugin.comments).map((range) =>
              Decoration.inline(range.from, range.to, {
                class: 'comment-highlight',
                'data-comment-id': range.commentId,
              }),
            );

            if (plugin.flash) {
              const { from, to } = plugin.flash;
              if (from < to && to <= state.doc.content.size) {
                decorations.push(
                  Decoration.inline(from, to, { class: 'comment-flash-range' }),
                );
              }
            }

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
      flashCommentRange:
        (from: number, to: number) =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(state.tr.setMeta(commentHighlightsKey, { flash: { from, to } }));
          }
          return true;
        },
      clearCommentFlash:
        () =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(state.tr.setMeta(commentHighlightsKey, { flash: null }));
          }
          return true;
        },
    };
  },
});
