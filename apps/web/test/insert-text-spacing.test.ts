import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { createEditorExtensions } from '../src/editor/extensions';
import {
  GAP_MARKER,
  insertAcademicText,
  insertionSpacing,
} from '../src/writing/insertText';

const editors: Editor[] = [];

function makeEditor(paragraphs: string[]): Editor {
  const editor = new Editor({
    extensions: createEditorExtensions(),
    content: {
      type: 'doc',
      content: paragraphs.map((text) => ({
        type: 'paragraph',
        ...(text ? { content: [{ type: 'text', text }] } : {}),
      })),
    },
  });
  editors.push(editor);
  return editor;
}

afterEach(() => {
  while (editors.length > 0) editors.pop()?.destroy();
});

/** Posição do primeiro caractere do parágrafo `index`. */
function textStart(editor: Editor, index: number): number {
  let position = 0;
  for (let child = 0; child < index; child += 1) {
    position += editor.state.doc.child(child).nodeSize;
  }
  return position + 1;
}

function placeCursor(editor: Editor, paragraph: number, offset: number): void {
  const position = textStart(editor, paragraph) + offset;
  editor.chain().setTextSelection(position).run();
}

function textOf(editor: Editor): string {
  return editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n');
}

describe('espaços ao inserir uma frase', () => {
  it('separa a frase de uma palavra antes e de uma palavra depois', () => {
    expect(insertionSpacing('e', 'v', 'nova')).toEqual({ prefix: ' ', suffix: ' ' });
  });

  it('não duplica espaço quando o texto já separa as palavras', () => {
    expect(insertionSpacing(' ', ' ', 'nova')).toEqual({ prefix: '', suffix: '' });
    expect(insertionSpacing('a', 'b', ' nova')).toEqual({ prefix: '', suffix: ' ' });
    expect(insertionSpacing('a', 'b', 'nova ')).toEqual({ prefix: ' ', suffix: '' });
  });

  it('não acrescenta espaço no início nem no fim do texto', () => {
    expect(insertionSpacing('', 'p', 'nova')).toEqual({ prefix: '', suffix: ' ' });
    expect(insertionSpacing('m', '', 'nova')).toEqual({ prefix: ' ', suffix: '' });
    expect(insertionSpacing('', '', 'nova')).toEqual({ prefix: '', suffix: '' });
  });

  it('trata fim de parágrafo como separação', () => {
    expect(insertionSpacing('\n', '\n', 'nova')).toEqual({ prefix: '', suffix: '' });
  });

  it('não cola a frase na pontuação seguinte', () => {
    expect(insertionSpacing('a', '.', 'nova')).toEqual({ prefix: ' ', suffix: '' });
    expect(insertionSpacing('a', ',', 'nova')).toEqual({ prefix: ' ', suffix: '' });
    expect(insertionSpacing('a', '”', 'nova')).toEqual({ prefix: ' ', suffix: '' });
    expect(insertionSpacing('a', ')', 'nova')).toEqual({ prefix: ' ', suffix: '' });
  });
});

describe('banco de frases: inserção no cursor sem colar palavras', () => {
  it('depois do fim de uma frase, entra um espaço antes da frase nova', () => {
    const editor = makeEditor(['Os resultados indicam ganhos relevantes.']);
    placeCursor(editor, 0, 'Os resultados indicam ganhos relevantes.'.length);

    expect(insertAcademicText('A crescente adoção de modelos.', 'c1', editor)).toBe(true);
    expect(textOf(editor)).toBe(
      'Os resultados indicam ganhos relevantes. A crescente adoção de modelos.',
    );
  });

  it('no meio de uma palavra, a frase entra separada dos dois lados', () => {
    const editor = makeEditor(['relevantes']);
    placeCursor(editor, 0, 4);

    insertAcademicText('novo trecho', 'c1', editor);
    expect(textOf(editor)).toBe('rele novo trecho vantes');
  });

  it('no início de um parágrafo vazio, nada de espaço antes', () => {
    const editor = makeEditor(['']);
    placeCursor(editor, 0, 0);

    insertAcademicText('Além disso, o estudo avança.', 'c1', editor);
    expect(textOf(editor)).toBe('Além disso, o estudo avança.');
  });

  it('depois de um espaço já existente, não duplica o espaço', () => {
    const editor = makeEditor(['O estudo avança. ']);
    placeCursor(editor, 0, 'O estudo avança. '.length);

    insertAcademicText('Além disso.', 'c1', editor);
    expect(textOf(editor)).toBe('O estudo avança. Além disso.');
  });

  it('no início de um parágrafo com texto, separa da palavra seguinte', () => {
    // O primeiro parágrafo fica fora do teste: uma seleção em 1 é tratada como
    // "o cursor nunca foi colocado" e a frase entra no fim do texto.
    const editor = makeEditor(['Primeiro parágrafo.', 'O estudo avança.']);
    placeCursor(editor, 1, 0);

    insertAcademicText('Além disso.', 'c1', editor);
    expect(textOf(editor)).toBe('Primeiro parágrafo.\nAlém disso. O estudo avança.');
  });

  it('não cola a frase na pontuação que vem depois do cursor', () => {
    const editor = makeEditor(['Os dados, por fim.']);
    placeCursor(editor, 0, 'Os dados'.length);

    insertAcademicText('novos', 'c1', editor);
    expect(textOf(editor)).toBe('Os dados novos, por fim.');
  });

  it('mantém a lacuna selecionada mesmo com o espaço acrescentado', () => {
    const editor = makeEditor(['Texto anterior.']);
    placeCursor(editor, 0, 'Texto anterior.'.length);

    insertAcademicText(`Além disso, ${GAP_MARKER}`, 'c1', editor);

    expect(textOf(editor)).toBe(`Texto anterior. Além disso, ${GAP_MARKER}`);
    const { from, to } = editor.state.selection;
    expect(editor.state.doc.textBetween(from, to)).toBe(GAP_MARKER);
  });
});
