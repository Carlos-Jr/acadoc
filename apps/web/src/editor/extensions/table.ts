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
      /** 'table' (tabela, dados numéricos) ou 'chart' (quadro ABNT, informação textual). */
      variant: {
        default: 'table',
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('data-variant') === 'chart' ? 'chart' : 'table',
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.variant === 'chart' ? { 'data-variant': 'chart' } : {},
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(TableNodeView, { contentDOMElementTag: 'tbody' });
  },
});
