import { CodeBlock } from '@tiptap/extension-code-block';
import { mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { normalizeCodeLanguage } from '../../lib/codeLanguages';
import { codeHighlightPlugin } from '../code/highlightPlugin';
import { CodeBlockView } from '../nodeviews/CodeBlockView';

const LANGUAGE_CLASS_PREFIX = 'language-';

/** Linguagem de um `<pre>` colado (atributo próprio ou a classe `language-x`). */
function parseLanguage(element: HTMLElement): string | null {
  const candidates: Array<Element | null> = [
    element,
    element.querySelector('code'),
    element.firstElementChild,
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const dataLanguage = candidate.getAttribute('data-language');
    const fromData = normalizeCodeLanguage(dataLanguage);
    if (fromData) return fromData;
    for (const className of candidate.classList) {
      if (!className.startsWith(LANGUAGE_CLASS_PREFIX)) continue;
      const fromClass = normalizeCodeLanguage(className.slice(LANGUAGE_CLASS_PREFIX.length));
      if (fromClass) return fromClass;
    }
  }
  return null;
}

/**
 * Bloco de código do editor.
 *
 * Além do nó do TipTap, o bloco carrega `language` (id de `CODE_LANGUAGES`,
 * nulo em "Texto simples") e `lineNumbers`, os dois atributos do contrato do
 * documento. O NodeView mostra o cabeçalho discreto, a calha de números de
 * linha e o realce do lowlight.
 *
 * O editMytex não expõe Markdown: as regras de entrada (```` ``` ```` seguido de
 * espaço ou Enter) ficam desligadas, então digitar Markdown não cria bloco de
 * código. Os atalhos de saída do bloco continuam valendo.
 */
export const AcademicCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      language: {
        default: null,
        parseHTML: (element) => parseLanguage(element as HTMLElement),
        renderHTML: (attributes) => {
          const language = normalizeCodeLanguage(attributes.language);
          return language ? { 'data-language': language } : {};
        },
      },
      lineNumbers: {
        default: false,
        parseHTML: (element) => element.getAttribute('data-line-numbers') === 'true',
        renderHTML: (attributes) => (attributes.lineNumbers ? { 'data-line-numbers': 'true' } : {}),
      },
    };
  },

  renderHTML({ node, HTMLAttributes }) {
    const language = normalizeCodeLanguage(node.attrs.language);
    return [
      'pre',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      [
        'code',
        { class: language ? `${LANGUAGE_CLASS_PREFIX}${language}` : null },
        0,
      ],
    ];
  },

  addInputRules() {
    return [];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },

  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      // Ctrl+Enter sai do bloco, deixando o cursor no parágrafo seguinte.
      'Mod-Enter': ({ editor }) => {
        const { selection } = editor.state;
        if (!selection.empty || selection.$from.parent.type.name !== this.name) return false;

        return editor
          .chain()
          .command(({ tr, state }) => {
            const { $from } = state.selection;
            const after = $from.after();
            const paragraph = state.schema.nodes.paragraph;
            if (!state.doc.nodeAt(after) && paragraph) {
              tr.insert(after, paragraph.create());
            }
            tr.setSelection(TextSelection.create(tr.doc, after + 1));
            return true;
          })
          .scrollIntoView()
          .focus()
          .run();
      },
    };
  },

  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), codeHighlightPlugin(this.name)];
  },
});
