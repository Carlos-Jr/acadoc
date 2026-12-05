import { describe, expect, it } from 'vitest';
import { act, render } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { chapterOutline, type ChapterContent, type DocNode } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { ensureChapterHeading } from '../src/editor/insert';
import { caretFromDom, selectionFromDom } from '../src/editor/extensions/selectionSync';

/** Documento do capítulo de artigo recém-criado (título, dicas e parágrafos). */
function articleChapter(): ChapterContent {
  return chapterOutline('artigo', 'Introdução');
}

async function mount(content: ChapterContent): Promise<Editor> {
  let editor: Editor | null = null;
  render(<EditorHarness content={content as DocNode} onReady={(current) => (editor = current)} />);
  await act(async () => {});
  return editor as unknown as Editor;
}

/** Envia a tecla pelo caminho real do ProseMirror (keydown no DOM do editor). */
async function press(editor: Editor, key: string): Promise<void> {
  await act(async () => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
  });
}

/** Coloca o cursor do navegador em um ponto do DOM, sem avisar o editor. */
function placeDomCaret(node: Node, offset: number): void {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection();
  if (!selection) throw new Error('O ambiente de teste não expõe a seleção do DOM.');
  selection.removeAllRanges();
  selection.addRange(range);
}

function blocks(editor: Editor): DocNode[] {
  return (editor.getJSON() as ChapterContent).content ?? [];
}

function headings(editor: Editor, level: number): DocNode[] {
  return blocks(editor).filter(
    (node) => node.type === 'heading' && node.attrs?.level === level,
  );
}

/** Texto de um nó (as dicas guardam o texto em `attrs.text`). */
function textOf(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  const attribute = node.attrs?.text;
  if (typeof attribute === 'string' && attribute) return attribute;
  return (node.content ?? []).map(textOf).join('');
}

function count(editor: Editor, type: string): number {
  return blocks(editor).filter((node) => node.type === type).length;
}

/** Posição do primeiro nó que satisfaz o filtro, no nível do documento. */
function topLevelPosition(editor: Editor, match: (node: DocNode) => boolean): number {
  let position = -1;
  editor.state.doc.forEach((node, offset) => {
    if (position >= 0) return;
    if (match(node.toJSON() as DocNode)) position = offset;
  });
  return position;
}

function firstHintPosition(editor: Editor): number {
  return topLevelPosition(editor, (node) => node.type === 'hint');
}

function firstLevelTwoPosition(editor: Editor): number {
  return topLevelPosition(
    editor,
    (node) => node.type === 'heading' && node.attrs?.level === 2,
  );
}

describe('estrutura do capítulo ao pressionar Enter e Backspace', () => {
  it('Enter no último parágrafo (depois da dica) cria o parágrafo no fim', async () => {
    const editor = await mount(articleChapter());
    const before = blocks(editor);
    expect(before.at(-1)?.type).toBe('paragraph');
    expect(before.at(-2)?.type).toBe('hint');

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    });
    await press(editor, 'Enter');

    const after = blocks(editor);
    // Um parágrafo novo, no fim — nada no topo.
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]?.type).toBe('heading');
    expect(after[0]?.attrs?.level).toBe(1);
    expect(headings(editor, 1)).toHaveLength(1);
    expect(textOf(headings(editor, 1)[0] as DocNode)).toBe('Introdução');
    expect(after.at(-2)?.type).toBe('paragraph');
    expect(after.at(-1)?.type).toBe('paragraph');

    // O cursor fica no parágrafo novo: o texto digitado entra no fim.
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph');
    editor.commands.insertContent('Texto no fim do capítulo.');
    const saved = blocks(editor);
    expect(textOf(saved.at(-1) as DocNode)).toBe('Texto no fim do capítulo.');
    expect(textOf(saved[0] as DocNode)).toBe('Introdução');
  });

  it('Enter no início do título não cria parágrafo no topo nem duplica o título', async () => {
    const editor = await mount(articleChapter());
    const hint = firstHintPosition(editor);

    act(() => {
      editor.commands.setTextSelection(1);
    });
    await press(editor, 'Enter');

    const after = blocks(editor);
    expect(after[0]?.type).toBe('heading');
    expect(after[0]?.attrs?.level).toBe(1);
    expect(textOf(after[0] as DocNode)).toBe('Introdução');
    // O primeiro parágrafo do capítulo fica logo abaixo do título.
    expect(after[1]?.type).toBe('paragraph');
    expect(headings(editor, 1)).toHaveLength(1);
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph');
    // A dica geral continua onde estava (o título não foi dividido).
    expect(firstHintPosition(editor)).toBe(hint + 2);

    // Recarregar não muda nada: a normalização não cria um segundo título.
    const normalized = ensureChapterHeading(editor.getJSON() as ChapterContent, 'Introdução');
    expect(normalized.changed).toBe(false);
    expect(
      (normalized.content.content ?? []).filter(
        (node) => node.type === 'heading' && node.attrs?.level === 1,
      ),
    ).toHaveLength(1);
  });

  it('Enter no meio de um título de seção divide a seção', async () => {
    const editor = await mount(articleChapter());
    const position = firstLevelTwoPosition(editor);
    const original = textOf(editor.state.doc.nodeAt(position)!.toJSON() as DocNode);
    const before = blocks(editor);
    const headingsBefore = headings(editor, 2).length;

    act(() => {
      editor.commands.setTextSelection(position + 1 + 8);
    });
    await press(editor, 'Enter');

    const after = blocks(editor);
    expect(after).toHaveLength(before.length + 1);
    const sections = headings(editor, 2);
    expect(sections).toHaveLength(headingsBefore + 1);
    // A seção foi dividida exatamente no cursor, sem perder texto.
    expect(textOf(sections[0] as DocNode) + textOf(sections[1] as DocNode)).toBe(original);
    expect(editor.state.selection.$from.parent.type.name).toBe('heading');
    expect(editor.state.selection.$from.parent.attrs.level).toBe(2);
    // O título do capítulo e o fim do documento continuam intactos.
    expect(headings(editor, 1)).toHaveLength(1);
    expect(after.at(-1)?.type).toBe('paragraph');
  });

  it('Backspace no parágrafo depois da dica não apaga a dica', async () => {
    const editor = await mount(articleChapter());
    const hintsBefore = count(editor, 'hint');
    const hint = firstHintPosition(editor);
    const hintNode = editor.state.doc.nodeAt(hint)!;
    const hintText = hintNode.attrs.text as string;
    const paragraph = hint + hintNode.nodeSize;

    act(() => {
      editor.commands.setTextSelection(paragraph + 1);
    });
    await press(editor, 'Backspace');

    // A dica continua no documento, com o mesmo texto.
    const hintsAfter = blocks(editor).filter((node) => node.type === 'hint');
    expect(hintsAfter).toHaveLength(hintsBefore);
    expect(hintsAfter.map(textOf)).toContain(hintText);
    expect(blocks(editor)[0]?.type).toBe('heading');
    expect(headings(editor, 1)).toHaveLength(1);
    expect(blocks(editor).at(-1)?.type).toBe('paragraph');
  });

  it('Backspace no início de um parágrafo com texto não apaga a dica', async () => {
    const editor = await mount({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
        { type: 'hint', attrs: { text: 'Dica de escrita' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Texto escrito' }] },
      ],
    });
    const hint = firstHintPosition(editor);
    const paragraph = hint + editor.state.doc.nodeAt(hint)!.nodeSize;

    act(() => {
      editor.commands.setTextSelection(paragraph + 1);
    });
    await press(editor, 'Backspace');

    const after = blocks(editor);
    expect(after.map((node) => node.type)).toEqual(['heading', 'hint', 'paragraph']);
    expect(textOf(after[1] as DocNode)).toBe('Dica de escrita');
    expect(textOf(after[2] as DocNode)).toBe('Texto escrito');
  });
});

describe('cursor obsoleto no editor (falha E9)', () => {
  it('Enter usa o cursor do DOM mesmo quando a seleção do documento ficou no título', async () => {
    const editor = await mount(articleChapter());
    const before = blocks(editor);

    // O navegador colocou o cursor no último parágrafo (Ctrl+End), mas o
    // editor ainda acredita que ele está na posição 1, dentro do título.
    act(() => {
      editor.commands.setTextSelection(1);
    });
    const last = editor.view.dom.lastElementChild as HTMLElement;
    placeDomCaret(last, 0);

    await press(editor, 'Enter');

    const after = blocks(editor);
    // O parágrafo novo nasce no fim, não no topo.
    expect(after).toHaveLength(before.length + 1);
    expect(after[0]?.type).toBe('heading');
    expect(textOf(after[0] as DocNode)).toBe('Introdução');
    expect(after.at(-1)?.type).toBe('paragraph');
    expect(after.at(-2)?.type).toBe('paragraph');
    expect(editor.state.selection.$from.parent.type.name).toBe('paragraph');

    editor.commands.insertContent('Digitado no fim.');
    expect(textOf(blocks(editor).at(-1) as DocNode)).toBe('Digitado no fim.');
    expect(textOf(blocks(editor)[0] as DocNode)).toBe('Introdução');
  });

  it('documento que termina em bloco atômico recebe um parágrafo editável', async () => {
    const editor = await mount({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
        { type: 'hint', attrs: { text: 'Dica de escrita' } },
      ],
    });

    // Qualquer alteração deixa o documento terminando em parágrafo.
    editor.commands.insertContentAt(1, 'I');
    expect(blocks(editor).at(-1)?.type).toBe('paragraph');
    expect(editor.state.selection.$from.parent.type.name).toBe('heading');

    // E o Enter nesse parágrafo final abre outro no fim.
    const lastParagraph = editor.state.doc.content.size - 1;
    act(() => {
      editor.commands.setTextSelection(lastParagraph);
    });
    await press(editor, 'Enter');
    const after = blocks(editor);
    expect(after.at(-1)?.type).toBe('paragraph');
    expect(after.at(-2)?.type).toBe('paragraph');
  });

  it('cursor fora dos blocos é levado para o parágrafo mais próximo', async () => {
    const editor = await mount(articleChapter());
    // Ctrl+End/clique na área depois do último bloco: o cursor do DOM fica no
    // fim do editor, fora de qualquer parágrafo.
    placeDomCaret(editor.view.dom, editor.view.dom.childNodes.length);

    const position = caretFromDom(editor.view);
    expect(position).toBe(editor.state.doc.content.size);
    // Um clique não deve roubar a seleção de um nó; um atalho de estrutura
    // precisa de um parágrafo.
    expect(selectionFromDom(editor.view, true)).toBeNull();
    const selection = selectionFromDom(editor.view, false);
    expect(selection).not.toBeNull();
    expect(selection?.$from.parent.type.name).toBe('paragraph');
    expect(selection?.from).toBe(editor.state.doc.content.size - 1);
  });
});
