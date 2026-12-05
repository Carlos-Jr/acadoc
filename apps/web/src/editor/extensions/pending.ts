import { Mark, mergeAttributes } from '@tiptap/core';

/**
 * Marca de pendência: trecho que o autor precisa revisar depois.
 *
 * Não altera o PDF; aparece no editor com sublinhado ondulado e fundo leve e é
 * levada em conta pela verificação do documento.
 */
export const Pending = Mark.create({
  name: 'pending',
  inclusive: false,

  parseHTML() {
    return [{ tag: 'span[data-editmytex-pending]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-editmytex-pending': 'true',
        class: 'pending-mark',
      }),
      0,
    ];
  },
});
