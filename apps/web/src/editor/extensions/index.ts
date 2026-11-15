import type { Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import TextAlign from '@tiptap/extension-text-align';
import { Color } from '@tiptap/extension-color';
import { TextStyle } from '@tiptap/extension-text-style';
import { TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Figure } from './figure';
import { MathBlock } from './mathBlock';
import { MathInline } from './mathInline';
import { Citation } from './citation';
import { CrossRef } from './crossRef';
import { AcademicTable } from './table';

export interface EditorExtensionsOptions {
  placeholder?: string;
}

/** Lista de extensões do editor de capítulos. */
export function createEditorExtensions(options: EditorExtensionsOptions = {}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer' },
      },
      codeBlock: false,
    }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript,
    Superscript,
    Placeholder.configure({
      placeholder: options.placeholder ?? 'Comece a escrever ou escolha um trecho para formatar…',
    }),
    AcademicTable.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    Figure,
    MathBlock,
    MathInline,
    Citation,
    CrossRef,
  ];
}

export { Figure, MathBlock, MathInline, Citation, CrossRef, AcademicTable };
