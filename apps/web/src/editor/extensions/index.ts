import type { Editor, Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import TextAlign from '@tiptap/extension-text-align';
import { Color } from '@tiptap/extension-color';
import { TextStyle } from '@tiptap/extension-text-style';
import { TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { writingExtensions } from '../../writing';
import { Figure } from './figure';
import { AcademicCodeBlock } from './codeBlock';
import { MathBlock } from './mathBlock';
import { MathInline } from './mathInline';
import { Citation } from './citation';
import { CrossRef } from './crossRef';
import { AcademicTable } from './table';
import { Footnote } from './footnote';
import { Acronym } from './acronym';
import { Hint } from './hint';
import { Pending } from './pending';
import { HeadingLabels } from './headingLabels';
import { Typography } from './typography';
import { SelectionSync } from './selectionSync';
import { ChapterStructure } from './structure';
import { FindReplace } from '../find/findReplace';
import { CommentHighlights } from '../comments/commentHighlights';
import { SlashCommands, CitationSuggestions } from '../menus/suggestions';
import { t } from '@editmytex/shared';

export interface EditorExtensionsOptions {
  placeholder?: string;
}

/** O capítulo tem dicas da estrutura guiada? */
function hasWritingHint(editor: Editor): boolean {
  let found = false;
  editor.state.doc.descendants((node) => {
    if (node.type.name === 'hint') {
      found = true;
      return false;
    }
    return !found;
  });
  return found;
}

/**
 * Lista de extensões do editor de capítulos.
 *
 * Inclui as extensões do módulo de escrita (`writingExtensions`), registradas
 * pelo próprio módulo para não haver duas listas divergentes.
 */
export function createEditorExtensions(options: EditorExtensionsOptions = {}): Extensions {
  return [
    // As duas extensões usam `priority` alta para tratar o teclado antes dos
    // atalhos do StarterKit: primeiro a seleção é acertada com o cursor do DOM
    // e só depois as regras de estrutura (título e dicas) agem.
    SelectionSync,
    ChapterStructure,
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4] },
      link: {
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: 'noopener noreferrer' },
      },
      // O bloco de código é registrado à parte (`AcademicCodeBlock`), sem as
      // regras de entrada do Markdown.
      codeBlock: false,
      // `trailingNode` (padrão do StarterKit) garante um parágrafo no fim do
      // capítulo: o Ctrl+End e o clique após o último bloco atômico sempre têm
      // um bloco de texto editável onde colocar o cursor.
    }),
    AcademicCodeBlock.configure({
      // Blocos `verbatim`/`lstlisting` colados de LaTeX viram blocos de código.
      exitOnTripleEnter: true,
      exitOnArrowDown: true,
      exitOnArrowUp: true,
      // Tab indenta com dois espaços e Shift+Tab desindenta, como no código.
      enableTabIndentation: true,
      tabSize: 2,
    }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Subscript,
    Superscript,
    Placeholder.configure({
      placeholder:
        options.placeholder ??
        (({ editor, node }) =>
          node.type.name === 'paragraph' && hasWritingHint(editor)
            ? t('Escreva aqui…')
            : t('Comece a escrever ou use / para inserir um elemento…')),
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
    Footnote,
    Acronym,
    Hint,
    Pending,
    HeadingLabels,
    Typography,
    FindReplace,
    CommentHighlights,
    SlashCommands,
    CitationSuggestions,
    ...writingExtensions,
  ];
}

export {
  Figure,
  AcademicCodeBlock,
  MathBlock,
  MathInline,
  Citation,
  CrossRef,
  AcademicTable,
  Footnote,
  Acronym,
  Hint,
  Pending,
  HeadingLabels,
  Typography,
  SelectionSync,
  ChapterStructure,
  FindReplace,
  CommentHighlights,
};
