import { Table } from '@tiptap/extension-table';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { TableNodeView } from '../nodeviews/TableNodeView';

/**
 * Tabela do TipTap acrescentada de legenda, rótulo e fonte (ABNT). O NodeView
 * mostra um cartão com chip do rótulo, ações, a legenda numerada e a fonte.
 */
export const AcademicTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      caption: { default: '' },
      label: { default: null },
      source: { default: '' },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(TableNodeView, { contentDOMElementTag: 'tbody' });
  },
});
