import { Table } from '@tiptap/extension-table';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { TableNodeView } from '../nodeviews/TableNodeView';

/**
 * Tabela do TipTap acrescentada de legenda e rótulo. O NodeView mostra um
 * cartão com chip do rótulo, ações e a legenda numerada.
 */
export const AcademicTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: { default: '' },
      label: { default: null },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(TableNodeView, { contentDOMElementTag: 'tbody' });
  },
});
