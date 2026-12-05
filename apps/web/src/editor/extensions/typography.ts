import { Extension, textInputRule } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { smartQuote } from '../typography';

/**
 * Substituições tipográficas ao digitar:
 * `--` → —, `...` → … e aspas retas → aspas curvas.
 *
 * Não há opção para desativar: o texto acadêmico do editMytex sempre usa a
 * tipografia correta. Colar texto não é afetado (a colagem limpa só insere
 * parágrafos simples).
 *
 * Dentro de código (bloco ou trecho `code`) as aspas ficam retas: uma aspa
 * curva quebraria a sintaxe e o realce da linguagem.
 */
export const Typography = Extension.create({
  name: 'typography',

  addInputRules() {
    return [
      textInputRule({ find: /--$/, replace: '—' }),
      textInputRule({ find: /\.\.\.$/, replace: '…' }),
    ];
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleTextInput(view, from, to, text) {
            if (text !== '"' && text !== "'") return false;
            const $from = view.state.doc.resolve(from);
            const inCode =
              $from.parent.type.spec.code === true ||
              $from.marks().some((mark) => mark.type.spec.code === true);
            if (inCode) return false;
            const previous =
              from > 0 ? view.state.doc.textBetween(Math.max(0, from - 1), from, '', '') : '';
            const replacement = smartQuote(text, previous);
            view.dispatch(view.state.tr.insertText(replacement, from, to));
            return true;
          },
        },
      }),
    ];
  },
});
