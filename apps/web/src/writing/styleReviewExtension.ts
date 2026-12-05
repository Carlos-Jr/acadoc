import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { t, analyzeStyle, type DocumentLanguage, type StyleFinding } from '@editmytex/shared';
import { useStyleReviewStore } from './styleReviewStore';

/**
 * Revisão de estilo no editor: sublinha trechos com problemas e mostra uma dica
 * ao passar o mouse. O recálculo é adiado (debounce) e reaproveita a análise de
 * parágrafos que não mudaram.
 */

export interface StyleReviewOptions {
  /** Idioma do texto do documento. */
  language: DocumentLanguage;
  /** Espera antes de recalcular depois de uma alteração (ms). */
  debounceMs: number;
}

interface StyleReviewState {
  decorations: DecorationSet;
  /** Análises por texto de parágrafo, para não repetir trabalho. */
  cache: Map<string, StyleFinding[]>;
}

type StyleReviewRefresh = 'refresh' | { resetCache?: boolean };

export const styleReviewPluginKey = new PluginKey<StyleReviewState>('editmytexStyleReview');

function emptyState(): StyleReviewState {
  return { decorations: DecorationSet.empty, cache: new Map() };
}

function tipFor(finding: StyleFinding): string {
  return finding.suggestion ? t('{message} Sugestão: {suggestion}', { message: finding.message, suggestion: finding.suggestion }) : finding.message;
}

/**
 * Constrói as decorações de um documento, analisando apenas parágrafos cujo
 * texto ainda não está no cache.
 */
export function buildStyleReviewState(
  doc: ProseMirrorNode,
  language: DocumentLanguage,
  cache?: Map<string, StyleFinding[]>,
): StyleReviewState {
  const nextCache = new Map<string, StyleFinding[]>();
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (node.type.name !== 'paragraph') return true;

    // Texto com um marcador por átomo inline, alinhado às posições do documento.
    let text = '';
    const positions: number[] = [];
    node.forEach((child, offset) => {
      const docFrom = pos + 1 + offset;
      if (child.isText && child.text) {
        for (let index = 0; index < child.text.length; index += 1) {
          text += child.text[index];
          positions.push(docFrom + index);
        }
      } else if (child.isInline) {
        text += '\uFFFC';
        positions.push(docFrom);
      }
    });

    if (!text.trim()) return false;

    const findings = cache?.get(text) ?? analyzeStyle(text, language);
    nextCache.set(text, findings);
    if (findings.length === 0) return false;

    for (const finding of findings) {
      const start = Math.min(finding.from, positions.length - 1);
      const end = Math.min(finding.to, positions.length);
      const from = positions[start];
      if (from === undefined || end <= start) continue;
      const last = positions[end - 1];
      if (last === undefined) continue;

      const tip = tipFor(finding);
      decorations.push(
        Decoration.inline(from, last + 1, {
          class: `editmytex-style editmytex-style--${finding.tone} editmytex-style--${finding.kind}`,
          'data-style-kind': finding.kind,
          'data-style-tone': finding.tone,
          'data-style-message': finding.message,
          ...(finding.suggestion ? { 'data-style-suggestion': finding.suggestion } : {}),
          'data-style-tip': tip,
        }),
      );
    }

    return false;
  });

  return { decorations: DecorationSet.create(doc, decorations), cache: nextCache };
}

/**
 * Extensão TipTap da revisão de estilo. Ativa/desativa pelo store persistido e
 * aceita `setStyleReviewLanguage` para acompanhar o idioma do projeto.
 */
export const StyleReview = Extension.create<StyleReviewOptions>({
  name: 'styleReview',

  addOptions() {
    return { language: 'pt-BR', debounceMs: 400 };
  },

  addStorage() {
    return { language: null as DocumentLanguage | null };
  },

  addCommands() {
    return {
      setStyleReviewLanguage:
        (language: DocumentLanguage) =>
        ({ tr, dispatch }) => {
          this.storage.language = language;
          if (dispatch) {
            dispatch(tr.setMeta(styleReviewPluginKey, { resetCache: true } satisfies StyleReviewRefresh));
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const extension = this;
    const languageOf = (): DocumentLanguage =>
      extension.storage.language ?? extension.options.language;

    return [
      new Plugin<StyleReviewState>({
        key: styleReviewPluginKey,

        state: {
          init: (_config, state) => {
            if (!useStyleReviewStore.getState().enabled) return emptyState();
            return buildStyleReviewState(state.doc, languageOf());
          },

          apply: (transaction, previous, _oldState, newState) => {
            const refresh = transaction.getMeta(styleReviewPluginKey) as
              | StyleReviewRefresh
              | undefined;

            if (refresh) {
              if (!useStyleReviewStore.getState().enabled) return emptyState();
              const cache =
                typeof refresh === 'object' && refresh.resetCache ? undefined : previous.cache;
              return buildStyleReviewState(newState.doc, languageOf(), cache);
            }

            if (!transaction.docChanged) return previous;
            return {
              decorations: previous.decorations.map(transaction.mapping, transaction.doc),
              cache: previous.cache,
            };
          },
        },

        props: {
          decorations(state) {
            return styleReviewPluginKey.getState(state)?.decorations ?? null;
          },
        },

        view: (editorView) => {
          let timer: ReturnType<typeof setTimeout> | null = null;

          const refreshNow = () => {
            editorView.dispatch(
              editorView.state.tr.setMeta(styleReviewPluginKey, { resetCache: false } satisfies StyleReviewRefresh),
            );
          };

          const schedule = () => {
            if (timer !== null) clearTimeout(timer);
            timer = setTimeout(() => {
              timer = null;
              refreshNow();
            }, extension.options.debounceMs);
          };

          const unsubscribe = useStyleReviewStore.subscribe((state, previous) => {
            if (state.enabled === previous.enabled) return;
            if (!state.enabled) {
              if (timer !== null) {
                clearTimeout(timer);
                timer = null;
              }
              refreshNow();
              return;
            }
            schedule();
          });

          return {
            update: (view, previousState) => {
              if (view.state.doc.eq(previousState.doc)) return;
              schedule();
            },
            destroy: () => {
              if (timer !== null) clearTimeout(timer);
              unsubscribe();
            },
          };
        },
      }),
    ];
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    styleReview: {
      /** Define o idioma usado pela revisão de estilo neste editor. */
      setStyleReviewLanguage: (language: DocumentLanguage) => ReturnType;
    };
  }
}
