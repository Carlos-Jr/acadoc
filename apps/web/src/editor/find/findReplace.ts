/**
 * Localizar e substituir no capítulo.
 *
 * A busca percorre o texto corrido do documento (ver `textMap.ts`), então
 * encontra trechos mesmo quando o texto está dividido em vários nós por causa
 * de formatação. As ocorrências são destacadas por decorations e a ocorrência
 * atual fica em destaque mais forte.
 */
import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { findTextMatches, type TextRange } from '../textMap';

export interface FindState {
  active: boolean;
  query: string;
  caseSensitive: boolean;
  matches: TextRange[];
  /** Ocorrência atual; -1 = nenhuma selecionada ainda. */
  index: number;
}

interface FindMeta {
  active?: boolean;
  close?: boolean;
  query?: string;
  caseSensitive?: boolean;
  index?: number;
}

export const findReplaceKey = new PluginKey<FindState>('editmytexFindReplace');

const EMPTY_STATE: FindState = {
  active: false,
  query: '',
  caseSensitive: false,
  matches: [],
  index: -1,
};

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    findReplace: {
      /** Abre a barra de localizar (e, opcionalmente, substituir). */
      openFind: (options?: { replace?: boolean }) => ReturnType;
      /** Fecha a barra e remove os destaques. */
      closeFind: () => ReturnType;
      /** Define o texto procurado e o modo de diferenciação de maiúsculas. */
      setFindQuery: (options: { query: string; caseSensitive?: boolean }) => ReturnType;
      /** Seleciona a próxima ocorrência. */
      findNext: () => ReturnType;
      /** Seleciona a ocorrência anterior. */
      findPrevious: () => ReturnType;
      /** Substitui a ocorrência atual. */
      replaceFindMatch: (replacement: string) => ReturnType;
      /** Substitui todas as ocorrências. */
      replaceAllFindMatches: (replacement: string) => ReturnType;
    };
  }
}

export function getFindState(editor: Editor): FindState {
  return findReplaceKey.getState(editor.state) ?? EMPTY_STATE;
}

export const FindReplace = Extension.create({
  name: 'findReplace',

  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findReplaceKey,
        state: {
          init: () => EMPTY_STATE,
          apply(transaction, previous) {
            const meta = transaction.getMeta(findReplaceKey) as FindMeta | undefined;

            if (meta?.close) return EMPTY_STATE;

            const active = meta?.active ?? previous.active;
            const query = meta?.query ?? previous.query;
            const caseSensitive = meta?.caseSensitive ?? previous.caseSensitive;
            const queryChanged =
              meta?.query !== undefined || meta?.caseSensitive !== undefined;

            let matches = previous.matches;
            if (!active || !query) {
              matches = [];
            } else if (queryChanged || transaction.docChanged) {
              matches = findTextMatches(transaction.doc, query, caseSensitive);
            }

            let index = meta?.index ?? previous.index;
            if (queryChanged) index = -1;
            if (matches.length === 0) index = -1;
            else if (index >= matches.length) index = matches.length - 1;

            return { active, query, caseSensitive, matches, index };
          },
        },
        props: {
          decorations(state) {
            const find = findReplaceKey.getState(state);
            if (!find?.active || find.matches.length === 0) return null;

            const decorations = find.matches.map((match, position) =>
              Decoration.inline(match.from, match.to, {
                class: position === find.index ? 'find-match find-match--active' : 'find-match',
                'data-find-match': String(position),
              }),
            );
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },

  addCommands() {
    return {
      openFind:
        () =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(state.tr.setMeta(findReplaceKey, { active: true }));
          }
          return true;
        },

      closeFind:
        () =>
        ({ state, dispatch }) => {
          if (dispatch) dispatch(state.tr.setMeta(findReplaceKey, { close: true }));
          return true;
        },

      setFindQuery:
        ({ query, caseSensitive }) =>
        ({ state, dispatch }) => {
          if (dispatch) {
            dispatch(
              state.tr.setMeta(findReplaceKey, {
                active: true,
                query,
                ...(caseSensitive === undefined ? {} : { caseSensitive }),
              }),
            );
          }
          return true;
        },

      findNext:
        () =>
        ({ state, dispatch }) => {
          const find = findReplaceKey.getState(state);
          if (!find || find.matches.length === 0) return false;
          const index = find.index < 0 ? 0 : (find.index + 1) % find.matches.length;
          const match = find.matches[index]!;
          if (dispatch) {
            dispatch(
              state.tr
                .setMeta(findReplaceKey, { index })
                .setSelection(TextSelection.create(state.doc, match.from, match.to))
                .scrollIntoView(),
            );
          }
          return true;
        },

      findPrevious:
        () =>
        ({ state, dispatch }) => {
          const find = findReplaceKey.getState(state);
          if (!find || find.matches.length === 0) return false;
          const index =
            find.index < 0
              ? find.matches.length - 1
              : (find.index - 1 + find.matches.length) % find.matches.length;
          const match = find.matches[index]!;
          if (dispatch) {
            dispatch(
              state.tr
                .setMeta(findReplaceKey, { index })
                .setSelection(TextSelection.create(state.doc, match.from, match.to))
                .scrollIntoView(),
            );
          }
          return true;
        },

      replaceFindMatch:
        (replacement) =>
        ({ state, dispatch }) => {
          const find = findReplaceKey.getState(state);
          if (!find || find.matches.length === 0) return false;
          const current = find.matches[find.index < 0 ? 0 : find.index]!;
          const transaction = state.tr.insertText(replacement, current.from, current.to);
          const remaining = findTextMatches(transaction.doc, find.query, find.caseSensitive);
          const found = remaining.findIndex((match) => match.from >= current.from);
          const index = remaining.length === 0 ? -1 : found === -1 ? 0 : found;
          transaction.setMeta(findReplaceKey, { index });
          const next = index >= 0 ? remaining[index] : undefined;
          if (next) {
            transaction
              .setSelection(TextSelection.create(transaction.doc, next.from, next.to))
              .scrollIntoView();
          }
          if (dispatch) dispatch(transaction);
          return true;
        },

      replaceAllFindMatches:
        (replacement) =>
        ({ state, dispatch }) => {
          const find = findReplaceKey.getState(state);
          if (!find || find.matches.length === 0) return false;
          const transaction = state.tr;
          for (const match of [...find.matches].reverse()) {
            transaction.insertText(replacement, match.from, match.to);
          }
          transaction.setMeta(findReplaceKey, { index: -1 });
          if (dispatch) dispatch(transaction);
          return true;
        },
    };
  },
});
