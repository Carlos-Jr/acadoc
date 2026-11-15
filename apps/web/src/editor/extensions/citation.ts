import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CitationView } from '../nodeviews/CitationView';

export interface CitationAttrs {
  keys: string[];
  mode: 'parenthetical' | 'narrative';
  locator: string | null;
}

/** Chip de citação com chaves da bibliografia, modo e localização. */
export const Citation = Node.create({
  name: 'citation',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      keys: { default: [] },
      mode: { default: 'parenthetical' },
      locator: { default: null },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-acadoc-citation]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-acadoc-citation': 'true' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CitationView);
  },
});
