/**
 * Comandos do editor: inserir elementos no ponto do cursor e formatar o texto.
 *
 * Eles vivem no registro único (`commands/registry.ts`), então o menu "/" do
 * texto, a paleta de comandos, os atalhos e os botões da barra descrevem a
 * mesma ação do mesmo jeito. Todos exigem um editor editável.
 */
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookMarked,
  BookOpen,
  Flag,
  Focus,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Image,
  Italic,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Sigma,
  SquareCode,
  SquareFunction,
  StickyNote,
  Strikethrough,
  Table2,
  Underline,
  LayoutList,
} from 'lucide-react';
import type { Command, CommandContext } from './types';
import { selectionAnchor } from '../editor/menus/anchor';
import { useEditorMenu, type PickerKind } from '../editor/menus/editorMenuStore';
import { insertCodeBlock, insertFootnote, insertTableBlock } from '../editor/insert';
import { normalizeCodeLanguage } from '../lib/codeLanguages';
import { lastCodeLanguage } from '../editor/code/lastLanguage';
import { useProjectData } from '../editor/projectStore';
import { t } from '@editmytex/shared';

function hasEditableEditor(context: CommandContext): boolean {
  const editor = context.editor;
  return Boolean(editor && !editor.isDestroyed && editor.isEditable);
}

/** Disponibilidade dos comandos que escrevem no texto. */
const needsEditor = (context: CommandContext): boolean => hasEditableEditor(context);

/** Abre o seletor contextual junto da seleção (mesma âncora da barra). */
function picker(kind: PickerKind): Command['run'] {
  return (context) => {
    const editor = context.editor;
    if (!editor) return;
    useEditorMenu.getState().openPicker(kind, selectionAnchor(editor));
  };
}

/** Ação de formatação: aplica na seleção e devolve o foco ao texto. */
function format(action: (context: CommandContext) => void): Command['run'] {
  return (context) => {
    if (hasEditableEditor(context)) action(context);
  };
}

const INSERT_COMMANDS: Command[] = [
  {
    id: 'figure',
    title: t('Figura'),
    description: t('Imagem do projeto com legenda e numeração'),
    group: 'Inserir',
    keywords: ['imagem', 'foto', 'grafico', 'figure', 'image'],
    icon: Image,
    slash: true,
    isAvailable: needsEditor,
    run: picker('figure'),
  },
  {
    id: 'table',
    title: t('Tabela'),
    description: t('Tabela com legenda, numeração e fonte'),
    group: 'Inserir',
    keywords: ['dados', 'grade', 'table'],
    icon: Table2,
    slash: true,
    isAvailable: needsEditor,
    run: format((context) => {
      if (context.editor) insertTableBlock(context.editor, 'table');
    }),
  },
  {
    id: 'chart',
    title: t('Quadro'),
    description: t('Informações textuais em grade com bordas (ABNT)'),
    group: 'Inserir',
    keywords: ['quadro', 'grade', 'texto', 'comparativo', 'chart', 'frame', 'board'],
    icon: LayoutList,
    slash: true,
    isAvailable: needsEditor,
    run: format((context) => {
      if (context.editor) insertTableBlock(context.editor, 'chart');
    }),
  },
  {
    id: 'equation',
    title: t('Equação'),
    description: t('Fórmula numerada em destaque'),
    group: 'Inserir',
    keywords: ['formula', 'latex', 'matematica', 'equation', 'math'],
    icon: Sigma,
    slash: true,
    isAvailable: needsEditor,
    run: () => useEditorMenu.getState().setEquationOpen(true),
  },
  {
    id: 'inlineEquation',
    title: t('Equação em linha'),
    description: t('Fórmula curta dentro do parágrafo'),
    group: 'Inserir',
    keywords: ['formula', 'latex', 'inline', 'math'],
    icon: SquareFunction,
    slash: true,
    isAvailable: needsEditor,
    run: picker('inlineEquation'),
  },
  {
    id: 'citation',
    title: t('Citação bibliográfica'),
    description: t('Referência da bibliografia com autor e ano'),
    group: 'Inserir',
    keywords: ['referencia', t('autor'), 'bib', 'cite', 'citation'],
    shortcut: '@',
    icon: BookMarked,
    slash: true,
    isAvailable: needsEditor,
    run: picker('citation'),
  },
  {
    id: 'crossref',
    title: t('Referência cruzada'),
    description: t('Cita uma seção, figura, tabela ou equação com número automático'),
    group: 'Inserir',
    keywords: ['ref', 'secao', 'figura', 'tabela', 'equacao', 'crossref'],
    icon: BookOpen,
    slash: true,
    isAvailable: needsEditor,
    run: picker('crossref'),
  },
  {
    id: 'footnote',
    title: t('Nota de rodapé'),
    description: t('Observação no pé da página'),
    group: 'Inserir',
    keywords: ['nota', 'rodape', 'footnote'],
    shortcut: 'Ctrl+Enter',
    icon: StickyNote,
    slash: true,
    isAvailable: needsEditor,
    run: format((context) => {
      const editor = context.editor;
      if (editor) insertFootnote(editor);
    }),
  },
  {
    id: 'acronym',
    title: t('Sigla'),
    description: t('Sigla cadastrada no projeto, com a forma longa na primeira vez'),
    group: 'Inserir',
    keywords: ['abreviacao', 'acronym', 'abreviatura', 'acronimo'],
    icon: Hash,
    slash: true,
    isAvailable: needsEditor,
    run: picker('acronym'),
  },
  {
    id: 'separator',
    title: t('Separador'),
    description: t('Linha horizontal entre partes do texto'),
    group: 'Inserir',
    keywords: ['linha', 'divisor', 'hr', 'separator'],
    icon: Minus,
    slash: true,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setHorizontalRule().run();
    }),
  },
  {
    id: 'codeBlock',
    title: t('Bloco de código'),
    description: t('Trecho de código com realce de sintaxe e numeração de linhas opcional'),
    group: 'Inserir',
    keywords: ['codigo', 'code', 'programa', 'script', 'listagem', 'snippet', 'fonte'],
    icon: SquareCode,
    slash: true,
    isAvailable: needsEditor,
    run: format((context) => {
      const editor = context.editor;
      if (!editor) return;
      // Um bloco novo já vem na linguagem do último bloco do projeto.
      const language = normalizeCodeLanguage(
        lastCodeLanguage(useProjectData.getState().projectId),
      );
      insertCodeBlock(editor, language);
    }),
  },
];

function heading(
  level: 1 | 2 | 3,
  title: string,
  description: string,
  shortcut: string,
  icon: typeof Heading1,
): Command {
  return {
    id: `heading${level}`,
    title,
    description,
    group: 'Formatar',
    keywords: ['titulo', 'heading', `h${level}`],
    shortcut,
    icon,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setHeading({ level }).run();
    }),
  };
}

const FORMAT_COMMANDS: Command[] = [
  heading(1, t('Título 1'), t('Título de capítulo ou de seção principal'), t('Ctrl+Alt+1'), Heading1),
  heading(2, t('Título 2'), t('Subseção do texto'), t('Ctrl+Alt+2'), Heading2),
  heading(3, t('Título 3'), t('Subdivisão da subseção'), t('Ctrl+Alt+3'), Heading3),
  {
    id: 'paragraph',
    title: t('Texto'),
    description: t('Volta o parágrafo ao texto normal'),
    group: 'Formatar',
    keywords: ['paragrafo', 'texto', 'normal', 'body'],
    icon: Pilcrow,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setParagraph().run();
    }),
  },
  {
    id: 'bold',
    title: t('Negrito'),
    description: t('Deixa o trecho em negrito'),
    group: 'Formatar',
    keywords: ['negrito', 'bold', 'forte'],
    shortcut: 'Ctrl+B',
    icon: Bold,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleBold().run();
    }),
  },
  {
    id: 'italic',
    title: t('Itálico'),
    description: t('Deixa o trecho em itálico'),
    group: 'Formatar',
    keywords: ['italico', 'italic', 'enfase'],
    shortcut: 'Ctrl+I',
    icon: Italic,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleItalic().run();
    }),
  },
  {
    id: 'underline',
    title: t('Sublinhado'),
    description: t('Sublinha o trecho selecionado'),
    group: 'Formatar',
    keywords: ['sublinhado', 'underline'],
    shortcut: 'Ctrl+U',
    icon: Underline,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleUnderline().run();
    }),
  },
  {
    id: 'strike',
    title: t('Tachado'),
    description: t('Risca o trecho selecionado'),
    group: 'Formatar',
    keywords: ['tachado', 'riscado', 'strikethrough'],
    icon: Strikethrough,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleStrike().run();
    }),
  },
  {
    id: 'bulletList',
    title: t('Lista com marcadores'),
    description: t('Lista com marcadores'),
    group: 'Formatar',
    keywords: ['lista', 'marcadores', 'bullets', 'list'],
    shortcut: 'Ctrl+Shift+8',
    icon: List,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleBulletList().run();
    }),
  },
  {
    id: 'orderedList',
    title: t('Lista numerada'),
    description: t('Lista em ordem numérica'),
    group: 'Formatar',
    keywords: ['lista', 'numeros', 'ordenada', 'list'],
    shortcut: 'Ctrl+Shift+7',
    icon: ListOrdered,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleOrderedList().run();
    }),
  },
  {
    id: 'blockquote',
    title: t('Citação em bloco'),
    description: t('Trecho longo destacado, com recuo e itálico'),
    group: 'Formatar',
    keywords: [t('citacao longa'), 'quote', 'bloco'],
    icon: Quote,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleBlockquote().run();
    }),
  },
  {
    id: 'alignLeft',
    title: t('Alinhar à esquerda'),
    description: t('Alinha o parágrafo à esquerda'),
    group: 'Formatar',
    keywords: ['alinhamento', 'alinhar', 'align', 'esquerda'],
    icon: AlignLeft,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setTextAlign('left').run();
    }),
  },
  {
    id: 'alignCenter',
    title: t('Centralizar'),
    description: t('Centraliza o parágrafo'),
    group: 'Formatar',
    keywords: ['alinhamento', 'alinhar', 'align', 'centro'],
    icon: AlignCenter,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setTextAlign('center').run();
    }),
  },
  {
    id: 'alignRight',
    title: t('Alinhar à direita'),
    description: t('Alinha o parágrafo à direita'),
    group: 'Formatar',
    keywords: ['alinhamento', 'alinhar', 'align', 'direita'],
    icon: AlignRight,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setTextAlign('right').run();
    }),
  },
  {
    id: 'alignJustify',
    title: t('Justificar'),
    description: t('Distribui o texto entre as margens'),
    group: 'Formatar',
    keywords: ['alinhamento', 'alinhar', 'align', 'justificar'],
    icon: AlignJustify,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().setTextAlign('justify').run();
    }),
  },
  {
    id: 'clearFormatting',
    title: t('Limpar formatação'),
    description: t('Remove negrito, itálico, títulos e demais estilos do trecho'),
    group: 'Formatar',
    keywords: ['limpar', 'remover', 'formatacao', 'clear'],
    icon: RemoveFormatting,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().unsetAllMarks().clearNodes().run();
    }),
  },
  {
    id: 'pending',
    title: t('Marcar como pendente'),
    description: t('Marca o trecho para revisar depois'),
    group: 'Formatar',
    keywords: ['pendente', 'revisar', 'marcar', 'pending'],
    icon: Flag,
    isAvailable: needsEditor,
    run: format((context) => {
      context.editor?.chain().focus().toggleMark('pending').run();
    }),
  },
];

const OTHER_COMMANDS: Command[] = [
  {
    id: 'focus',
    title: t('Modo foco'),
    description: t('Mostra só o texto, sem distrações'),
    group: 'Exibir',
    keywords: ['foco', 'concentracao', 'zen', 'focus'],
    shortcut: 'Ctrl+Shift+F',
    icon: Focus,
    run: () => {
      window.dispatchEvent(new CustomEvent('editmytex:focus-mode', { detail: { on: true } }));
    },
  },
];

/** Todos os comandos do editor, na ordem em que o menu "/" os apresenta. */
export const EDITOR_COMMANDS: Command[] = [
  ...INSERT_COMMANDS,
  ...FORMAT_COMMANDS,
  ...OTHER_COMMANDS,
];
