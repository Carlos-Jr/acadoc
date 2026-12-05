import { useEffect, useRef } from 'react';
import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { EditorContent, useEditor } from '@tiptap/react';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@editmytex/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createEditorExtensions } from '../src/editor/extensions';
import {
  useEditorBehaviors,
  type EditorBehaviors,
} from '../src/editor/hooks/useEditorBehaviors';
import { ToastProvider } from '../src/ui';

interface HarnessProps {
  content?: DocNode;
  onReady: (editor: Editor) => void;
}

/**
 * Editor real do editMytex com os comportamentos de colar ligados.
 *
 * O `onUpdate` repete o que o `ChapterEditor` faz a cada alteração: completar
 * os rótulos de seção dos títulos novos. Sem isso o teste não reproduz o
 * editor real — e era justamente essa escrita automática que ocupava o lugar
 * da colagem no histórico.
 */
function PasteHarness({ content, onReady }: HarnessProps) {
  const behaviors = useRef<EditorBehaviors | null>(null);

  const editor = useEditor({
    extensions: createEditorExtensions(),
    content: (content ?? { type: 'doc', content: [{ type: 'paragraph' }] }) as never,
    autofocus: false,
    editorProps: {
      attributes: { class: 'editmytex-editor', 'aria-label': 'Conteúdo do capítulo' },
      handlePaste: (view, event) => behaviors.current?.handlePaste(view, event) ?? false,
    },
    onUpdate: ({ editor: current }) => {
      current.commands.ensureHeadingLabels();
    },
  });

  useEditorBehaviors({
    editor,
    uploadFile: async () => {
      throw new Error('Envio de imagem indisponível no teste.');
    },
    requestCaption: () => {},
    target: behaviors,
  });

  useEffect(() => {
    if (editor) onReady(editor);
  }, [editor, onReady]);

  return editor ? <EditorContent editor={editor} /> : null;
}

function renderEditor(content?: DocNode): Editor {
  let instance: Editor | null = null;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <PasteHarness
          content={content}
          onReady={(editor) => {
            instance = editor;
          }}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  if (!instance) throw new Error('O editor não foi criado.');
  return instance as Editor;
}

interface ClipboardPayload {
  text: string;
  html?: string;
}

/** Dispara o evento de colar com os dados da área de transferência. */
function paste(editor: Editor, payload: ClipboardPayload): void {
  const data = {
    files: [] as File[],
    types: [] as string[],
    getData: (type: string) => {
      if (type === 'text/plain') return payload.text;
      if (type === 'text/html') return payload.html ?? '';
      return '';
    },
  };
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: data });
  act(() => {
    editor.view.dom.dispatchEvent(event);
  });
}

function types(editor: Editor): string[] {
  return (editor.getJSON().content ?? []).map((node) => node.type);
}

function blocks(editor: Editor): DocNode[] {
  return editor.getJSON().content ?? [];
}

/** Parágrafo com o texto dado, para comparar o conteúdo bloco a bloco. */
function paragraph(text: string): DocNode {
  return text
    ? { type: 'paragraph', content: [{ type: 'text', text }] }
    : { type: 'paragraph' };
}

/** Documento com um parágrafo só, para colar com o cursor em fim/meio/início. */
function documentWith(text: string): DocNode {
  return { type: 'doc', content: [paragraph(text)] };
}

/** Texto de um bloco, juntando os nós de texto que ele tem. */
function textOf(node: DocNode | undefined): string {
  return (node?.content ?? []).map((child) => child.text ?? '').join('');
}

/** Põe o cursor no deslocamento indicado do texto do primeiro parágrafo. */
function placeCursor(editor: Editor, offset: number): void {
  act(() => {
    editor.commands.setTextSelection(1 + offset);
  });
}

const TITLED_TRECHO =
  '\\section{Modelo proposto}\\label{sec:modelo}\n\nParágrafo colado.\n\nDepois do título.';

describe('colar LaTeX no editor', () => {
  it('converte o trecho em títulos, formatação e citação', async () => {
    const editor = renderEditor();

    paste(editor, {
      text: '\\section{Introdução}\n\nTexto com \\textbf{negrito} e \\cite{silva2020}.',
    });

    const json = editor.getJSON();
    const nodes = json.content ?? [];
    expect(nodes.some((node) => node.type === 'heading' && node.attrs?.level === 2)).toBe(true);
    expect(JSON.stringify(json)).toContain('"type":"bold"');
    expect(JSON.stringify(json)).toContain('"type":"citation"');
    expect(JSON.stringify(json)).toContain('"keys":["silva2020"]');
    expect(JSON.stringify(json)).not.toContain('\\\\section');

    expect(await screen.findByText('LaTeX convertido para o editor.')).toBeInTheDocument();
  });

  it('não converte texto comum com $ e uma barra invertida isolada', () => {
    const editor = renderEditor();
    const text = 'O custo é $ 100 e o caminho C:\\Users\\Maria.';

    paste(editor, { text });

    expect(types(editor)).toEqual(['paragraph']);
    expect(editor.getText()).toBe(text);
  });

  it('cola cru dentro de um bloco de código', () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: null },
          content: [{ type: 'text', text: 'inicio' }],
        },
      ],
    });

    act(() => {
      editor.commands.setTextSelection(1 + 'inicio'.length);
    });
    paste(editor, { text: '\\section{Não converter}' });

    const nodes = editor.getJSON().content ?? [];
    expect(nodes[0]?.type).toBe('codeBlock');
    expect(JSON.stringify(nodes[0])).toContain('\\section{Não converter}');
    expect(JSON.stringify(nodes)).not.toContain('"type":"heading"');
  });

  it('desfaz a colagem inteira em um único Ctrl+Z', () => {
    const editor = renderEditor();
    const before = JSON.stringify(editor.getJSON());

    paste(editor, {
      text: '\\section{Metodologia}\n\nTexto novo com \\textbf{destaque}.',
    });
    expect(types(editor)).toContain('heading');

    act(() => {
      editor.commands.undo();
    });

    expect(JSON.stringify(editor.getJSON())).toBe(before);
  });

  it('mantém a colagem tabular de planilha funcionando', () => {
    const editor = renderEditor();

    paste(editor, { text: 'Nome\tNota\nAna\t10\nBia\t9' });

    expect(types(editor)).toContain('table');
  });

  it('mantém o comportamento quando o HTML rico não é LaTeX', () => {
    const editor = renderEditor();

    paste(editor, {
      text: '\\section{Introdução}',
      html: '<p><strong>Introdução</strong> de um documento do Word</p>',
    });

    expect(types(editor)).not.toContain('heading');
    expect(editor.getText()).toContain('\\section{Introdução}');
  });

  it('avisa só que o LaTeX foi convertido, sem avisos de figura ou citação', async () => {
    const editor = renderEditor();

    paste(editor, {
      text: '\\begin{figure}\\includegraphics{a.png}\\caption{Curva}\\end{figure}\n\n\\cite{naoexiste}',
    });

    expect(await screen.findByText('LaTeX convertido para o editor.')).toBeInTheDocument();
    expect(
      screen.queryByText('Figuras precisam ser enviadas pelo painel Imagens.'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Referências não encontradas na bibliografia/),
    ).not.toBeInTheDocument();

    const nodes = editor.getJSON().content ?? [];
    expect(nodes[0]?.type).toBe('figure');
    expect(nodes[0]?.attrs).toMatchObject({ imageId: '', caption: 'Curva', label: 'fig-curva' });
    expect(JSON.stringify(nodes)).toContain('"type":"citation"');
  });

  it('desloca os títulos colados para baixo do título do capítulo', () => {
    const editor = renderEditor();

    paste(editor, {
      text: '\\chapter{Fundamentação}\n\\section{Conceitos}\n\\subsection{Detalhes}\n\\subsubsection{Minúcias}',
    });

    const levels = (editor.getJSON().content ?? [])
      .filter((node) => node.type === 'heading')
      .map((node) => node.attrs?.level);
    expect(levels).toEqual([2, 3, 4, 4]);
  });

  it('a colagem só com \\section continua no nível 2', () => {
    const editor = renderEditor();
    paste(editor, { text: '\\section{Introdução}\n\nTexto.' });

    const heading = (editor.getJSON().content ?? []).find((node) => node.type === 'heading');
    expect(heading?.attrs?.level).toBe(2);
  });
});

describe('colar LaTeX com o cursor dentro de um parágrafo', () => {
  it('no fim do parágrafo, o título colado começa em bloco novo', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);

    paste(editor, { text: TITLED_TRECHO });

    const nodes = blocks(editor);
    expect(nodes[0]?.type).toBe('paragraph');
    expect(textOf(nodes[0])).toBe('Início.');
    expect(nodes[1]?.type).toBe('heading');
    expect(nodes[1]?.attrs?.level).toBe(2);
    expect(nodes[2]?.type).toBe('paragraph');
    expect(textOf(nodes[2])).toBe('Parágrafo colado.');
    expect(nodes[3]?.type).toBe('paragraph');
    expect(textOf(nodes[3])).toBe('Depois do título.');
    // O defeito era o texto do título entrando no parágrafo do cursor.
    expect(JSON.stringify(nodes[0])).not.toContain('Modelo proposto');
  });

  it('no meio do parágrafo, o parágrafo é dividido pelo título colado', () => {
    const editor = renderEditor(documentWith('Começo e fim.'));
    placeCursor(editor, 'Começo'.length);

    paste(editor, { text: TITLED_TRECHO });

    const nodes = blocks(editor);
    expect(nodes[0]?.type).toBe('paragraph');
    expect(textOf(nodes[0])).toBe('Começo');
    expect(nodes[1]?.type).toBe('heading');
    expect(nodes[2]?.type).toBe('paragraph');
    expect(textOf(nodes[2])).toBe('Parágrafo colado.');
    expect(nodes[3]?.type).toBe('paragraph');
    expect(textOf(nodes[3])).toBe('Depois do título.');
    // O texto que estava depois do cursor continua em parágrafo próprio.
    expect(nodes[4]?.type).toBe('paragraph');
    expect(textOf(nodes[4]).trim()).toBe('e fim.');
  });

  it('no início do parágrafo, o título colado vem antes do texto existente', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 0);

    paste(editor, { text: TITLED_TRECHO });

    const nodes = blocks(editor);
    expect(nodes[0]?.type).toBe('heading');
    expect(nodes[nodes.length - 1]?.type).toBe('paragraph');
    expect(textOf(nodes[nodes.length - 1])).toBe('Início.');
  });

  it('um bloco atômico colado no fim do parágrafo também começa em bloco novo', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);

    paste(editor, {
      text: '\\begin{figure}\\includegraphics{arq.png}\\caption{Curva}\\end{figure}',
    });

    const nodes = blocks(editor);
    expect(nodes[0]?.type).toBe('paragraph');
    expect(textOf(nodes[0])).toBe('Início.');
    expect(nodes[1]?.type).toBe('figure');
    expect(nodes[1]?.attrs).toMatchObject({ caption: 'Curva', label: 'fig-curva' });
  });

  it('quando o primeiro bloco colado é um parágrafo, o texto se funde com o atual', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);

    paste(editor, { text: 'Texto com \\textbf{negrito}.\n\nSegundo parágrafo com \\textbf{mais}.' });

    const nodes = blocks(editor);
    expect(nodes[0]?.type).toBe('paragraph');
    expect(nodes[0]?.content?.[0]?.text).toBe('Início.Texto com ');
    expect(nodes[0]?.content?.[1]).toMatchObject({
      type: 'text',
      text: 'negrito',
      marks: [{ type: 'bold' }],
    });
    expect(nodes[1]?.type).toBe('paragraph');
  });

  it('deixa o cursor no fim do conteúdo colado', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);

    paste(editor, { text: TITLED_TRECHO });

    const { selection } = editor.state;
    expect(selection.$from.parent.textContent).toBe('Depois do título.');
    expect(selection.$from.parentOffset).toBe('Depois do título.'.length);
  });

  it('desfaz a colagem inteira em um único Ctrl+Z com o cursor no fim do parágrafo', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);
    const before = JSON.stringify(editor.getJSON());

    paste(editor, { text: TITLED_TRECHO });
    expect(types(editor)).toContain('heading');

    act(() => {
      editor.commands.undo();
    });

    expect(JSON.stringify(editor.getJSON())).toBe(before);
  });

  it('converte o trecho inteiro do relato, com equação e figura no fim', () => {
    const editor = renderEditor(documentWith('Início.'));
    placeCursor(editor, 'Início.'.length);

    paste(editor, {
      text:
        '\\section{Modelo proposto}\\label{sec:modelo}\n\n' +
        'O modelo parte da observação do problema.\n\n' +
        '\\begin{equation}\\label{eq:modelo} E = mc^2 \\end{equation}\n\n' +
        '\\begin{figure}\\includegraphics{modelo.png}\\caption{Modelo}\\end{figure}',
    });

    const nodes = blocks(editor);
    expect(nodes.map((node) => node.type)).toEqual([
      'paragraph',
      'heading',
      'paragraph',
      'mathBlock',
      'figure',
      'paragraph',
    ]);
    expect(nodes[0]?.type).toBe('paragraph');
    expect(textOf(nodes[0])).toBe('Início.');
    expect(nodes[1]?.attrs).toMatchObject({ level: 2, label: 'sec-modelo' });
  });
});

/**
 * Documento como o servidor devolve: o título do capítulo ainda sem rótulo de
 * seção, que o editor completa sozinho na primeira alteração.
 */
function chapterDocument(title: string, text: string): DocNode {
  return {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 1, label: null },
        content: [{ type: 'text', text: title }],
      },
      paragraph(text),
    ],
  };
}

/** Cursor no fim do último parágrafo do documento. */
function cursorAtEnd(editor: Editor): void {
  act(() => {
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  });
}

const RELATO_LATEX =
  '\\section{Modelo proposto}\\label{sec:modelo}\n\n' +
  'A recuperação é dada por $R = \\frac{C c}{F f}$ conforme \\cite{silva2024}.\n\n' +
  '\\begin{equation}\\label{eq:rec} R = 1 - e^{-kt} \\end{equation}\n\n' +
  '\\begin{figure}\\includegraphics[width=0.6\\linewidth]{celula.png}\\caption{Célula}\\label{fig:celula}\\end{figure}';

describe('desfazer a colagem no editor com os rótulos automáticos de seção', () => {
  it('um único Ctrl+Z desfaz a colagem inteira, sem parar no rótulo do título', () => {
    const editor = renderEditor(chapterDocument('Introdução', 'Início.'));
    cursorAtEnd(editor);

    paste(editor, { text: RELATO_LATEX });

    const afterPaste = blocks(editor).map((node) => node.type);
    expect(afterPaste).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
      'mathBlock',
      'figure',
      'paragraph',
    ]);

    act(() => {
      editor.commands.undo();
    });

    const nodes = blocks(editor);
    expect(nodes.map((node) => node.type)).toEqual(['heading', 'paragraph']);
    expect(textOf(nodes[0])).toBe('Introdução');
    expect(textOf(nodes[1])).toBe('Início.');
    // A colagem era o único passo do histórico: o rótulo automático do título
    // não entra nele e por isso não sobra nada para desfazer depois.
    expect(editor.can().undo()).toBe(false);
  });

  it('o rótulo do título continua aplicado depois de desfazer a colagem', () => {
    const editor = renderEditor(chapterDocument('Introdução', 'Início.'));
    cursorAtEnd(editor);

    paste(editor, { text: RELATO_LATEX });
    act(() => {
      editor.commands.undo();
    });

    const [title] = blocks(editor);
    expect(title?.attrs?.label).toBe('sec-introducao');
  });

  it('insistir no Ctrl+Z não recoloca a colagem', () => {
    const editor = renderEditor(chapterDocument('Introdução', 'Início.'));
    cursorAtEnd(editor);

    paste(editor, { text: RELATO_LATEX });

    act(() => {
      editor.commands.undo();
    });
    const once = JSON.stringify(editor.getJSON());
    act(() => {
      editor.commands.undo();
      editor.commands.undo();
      editor.commands.undo();
    });

    expect(JSON.stringify(editor.getJSON())).toBe(once);
    expect(blocks(editor).map((node) => node.type)).toEqual(['heading', 'paragraph']);
  });

  it('inserir um título e rotulá-lo é uma única alteração no histórico', () => {
    const editor = renderEditor(documentWith('Texto.'));
    placeCursor(editor, 'Texto.'.length);

    act(() => {
      editor.commands.insertContent({
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Seção nova' }],
      });
    });
    expect(blocks(editor).map((node) => node.type)).toEqual([
      'paragraph',
      'heading',
      'paragraph',
    ]);

    // É o que o `onUpdate` do editor real faz logo depois de qualquer alteração.
    act(() => {
      editor.commands.ensureHeadingLabels();
    });
    expect(blocks(editor)[1]?.attrs?.label).toBe('sec-secao-nova');

    act(() => {
      editor.commands.undo();
    });
    expect(blocks(editor).map((node) => node.type)).toEqual(['paragraph']);
    expect(editor.can().undo()).toBe(false);
  });
});
