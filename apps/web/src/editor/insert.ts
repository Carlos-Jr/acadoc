import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { ChapterContent, DocNode, ImageAsset } from '@editmytex/shared';
import type { CitationMode } from '../lib/citation';
import { labelFromFilename } from '../lib/labels';
import type { CrossRefFormat } from './numbering';

/**
 * Quando um nó atômico (figura, equação ou tabela) está selecionado, o cursor
 * fica fora de qualquer texto e inserções inline acabariam por substituí-lo.
 * Move o cursor para o parágrafo seguinte antes de inserir.
 */
function ensureTextCursor(editor: Editor): void {
  const { selection } = editor.state;
  if (!(selection instanceof NodeSelection) || !selection.node.isBlock) return;

  const after = editor.state.doc.resolve(selection.to).nodeAfter;
  if (after?.isTextblock) {
    editor.commands.setTextSelection(selection.to + 1);
    return;
  }
  const position = selection.to;
  editor
    .chain()
    .focus()
    .insertContentAt(position, { type: 'paragraph' })
    .setTextSelection(position + 1)
    .run();
}

export function insertFigure(
  editor: Editor,
  image: ImageAsset,
  overrides: { caption?: string; label?: string } = {},
): void {
  const caption =
    overrides.caption ?? (image.defaultCaption || image.filename.replace(/\.[^.]+$/, ''));
  const label = overrides.label ?? (image.defaultLabel || labelFromFilename(image.filename));
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent([
      { type: 'figure', attrs: { imageId: image.id, caption, label, width: 80, source: '' } },
      { type: 'paragraph' },
    ])
    .run();
}

export function insertEquation(
  editor: Editor,
  value: { latex: string; label: string | null },
  inline = false,
): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent(
      inline
        ? { type: 'mathInline', attrs: { latex: value.latex } }
        : [
            { type: 'mathBlock', attrs: { latex: value.latex, label: value.label } },
            { type: 'paragraph' },
          ],
    )
    .run();
}

export function insertCitation(
  editor: Editor,
  value: { keys: string[]; mode: CitationMode; locator: string | null },
): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent({
      type: 'citation',
      attrs: { keys: value.keys, mode: value.mode, locator: value.locator },
    })
    .run();
}

export function insertCrossRef(
  editor: Editor,
  target: string,
  format: CrossRefFormat = 'number',
): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent({ type: 'crossRef', attrs: { target, format } })
    .run();
}

/** Nota de rodapé (o NodeView abre o campo de texto quando a nota é nova). */
/**
 * Insere uma tabela (`variant: 'table'`) ou um quadro (`variant: 'chart'`) 3×3 com
 * linha de cabeçalho. Quadro (ABNT): informação textual em grade com bordas,
 * com numeração e lista próprias.
 */
export function insertTableBlock(editor: Editor, variant: 'table' | 'chart' = 'table'): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
    .command(({ tr }) => {
      if (variant === 'table') return true;
      const { $from } = tr.selection;
      for (let depth = $from.depth; depth > 0; depth -= 1) {
        const node = $from.node(depth);
        if (node.type.name === 'table') {
          tr.setNodeMarkup($from.before(depth), undefined, { ...node.attrs, variant });
          return true;
        }
      }
      return true;
    })
    .run();
}

export function insertFootnote(editor: Editor, text = ''): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent({ type: 'footnote', attrs: { text } })
    .run();
}

/** Sigla do projeto na posição do cursor. */
export function insertAcronym(editor: Editor, key: string): void {
  ensureTextCursor(editor);
  editor.chain().focus().insertContent({ type: 'acronym', attrs: { key } }).run();
}

/** Dica de escrita (não vai para o PDF). */
export function insertHint(editor: Editor, text: string): void {
  ensureTextCursor(editor);
  editor
    .chain()
    .focus()
    .insertContent([
      { type: 'hint', attrs: { text } },
      { type: 'paragraph' },
    ])
    .run();
}

/** Posições de todos os blocos de código do documento, na ordem. */
function codeBlockPositions(doc: Editor['state']['doc']): number[] {
  const positions: number[] = [];
  doc.descendants((node, position) => {
    if (node.type.name === 'codeBlock') positions.push(position);
    return true;
  });
  return positions;
}

/**
 * Bloco de código na posição do cursor, com o foco dentro dele.
 *
 * A linguagem vem de quem chama (a última usada no projeto); `null` cria o
 * bloco em "Texto simples", sem realce.
 */
export function insertCodeBlock(editor: Editor, language: string | null = null): void {
  ensureTextCursor(editor);
  // A inserção pode dividir o parágrafo do cursor; o bloco novo é o que
  // aparece na posição seguinte aos que já existiam.
  const before = codeBlockPositions(editor.state.doc).length;
  editor
    .chain()
    .focus()
    .insertContent([
      { type: 'codeBlock', attrs: { language, lineNumbers: false } },
      { type: 'paragraph' },
    ])
    .run();

  const positions = codeBlockPositions(editor.state.doc);
  const target = positions[before] ?? positions[positions.length - 1];
  if (target !== undefined) editor.commands.setTextSelection(target + 1);
}

/** Texto do primeiro título de capítulo (heading nível 1). */
export function extractChapterTitle(content: ChapterContent | DocNode): string {
  const nodes = content.content ?? [];
  for (const node of nodes) {
    if (node.type === 'heading' && node.attrs?.level === 1) {
      return textContent(node).trim();
    }
  }
  return '';
}

function textContent(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(textContent).join('');
}

/**
 * Garante que o capítulo comece com um título de nível 1.
 *
 * Se o conteúdo já tem um título de nível 1 mais abaixo (documento antigo ou
 * conteúdo que começou com um parágrafo vazio), esse título é o título do
 * capítulo: ele sobe para o começo em vez de ser criado um segundo título
 * igual — era assim que o título acabava duplicado depois de recarregar.
 */
export function ensureChapterHeading(
  content: ChapterContent,
  title: string,
): { content: ChapterContent; changed: boolean } {
  const nodes = content.content ?? [];
  const first = nodes[0];
  if (first && first.type === 'heading' && first.attrs?.level === 1) {
    return { content, changed: false };
  }
  const index = nodes.findIndex(
    (node) => node.type === 'heading' && node.attrs?.level === 1,
  );
  const existing = index > 0 ? nodes[index] : undefined;
  if (existing) {
    return {
      content: {
        type: 'doc',
        content: [existing, ...nodes.slice(0, index), ...nodes.slice(index + 1)],
      },
      changed: true,
    };
  }
  const heading: DocNode = {
    type: 'heading',
    attrs: { level: 1 },
    content: title ? [{ type: 'text', text: title }] : undefined,
  };
  return {
    content: { type: 'doc', content: [heading, ...(nodes.length > 0 ? nodes : [{ type: 'paragraph' }])] },
    changed: true,
  };
}
