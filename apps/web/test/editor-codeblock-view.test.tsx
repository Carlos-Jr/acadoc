import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import { CODE_LANGUAGES, type DocNode } from '@editmytex/shared';
import { EditorHarness } from './editorHarness';
import { insertCodeBlock } from '../src/editor/insert';
import { useProjectData } from '../src/editor/projectStore';
import { codeLowlight } from '../src/editor/code/lowlight';
import { highlightLeaves } from '../src/editor/code/highlightPlugin';
import { forgetCodeLanguage, lastCodeLanguage } from '../src/editor/code/lastLanguage';

const PYTHON = {
  type: 'doc',
  content: [
    {
      type: 'codeBlock',
      attrs: { language: 'python', lineNumbers: true },
      content: [{ type: 'text', text: 'def soma(a, b):\n    return a + b' }],
    },
    { type: 'paragraph' },
  ],
} satisfies DocNode;

function renderEditor(content: DocNode = PYTHON): Editor {
  let editor: Editor | null = null;
  render(
    <EditorHarness
      content={content}
      onReady={(instance) => {
        editor = instance;
      }}
    />,
  );
  if (!editor) throw new Error('O editor não foi criado.');
  return editor as Editor;
}

function codeBlock(editor: Editor): HTMLElement {
  const element = editor.view.dom.querySelector<HTMLElement>('.code-node');
  if (!element) throw new Error('O bloco de código não foi renderizado.');
  return element;
}

function gutterNumbers(editor: Editor): string[] {
  return Array.from(editor.view.dom.querySelectorAll('.code-node__gutter [data-line-number]')).map(
    (item) => item.textContent ?? '',
  );
}

/** Tecla pelo caminho do teclado do ProseMirror (o mesmo do navegador). */
function press(editor: Editor, key: string, options: KeyboardEventInit = {}): void {
  act(() => {
    editor.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }),
    );
  });
}

/** Digita um caractere pelas regras de entrada (o caminho de quem digita). */
function typeChar(editor: Editor, char: string): void {
  act(() => {
    const { from, to } = editor.state.selection;
    const handled = editor.view.someProp('handleTextInput', (handler) =>
      handler.call(undefined, editor.view, from, to, char, () =>
        editor.state.tr.insertText(char, from, to),
      ) === true,
    );
    if (!handled) editor.view.dispatch(editor.state.tr.insertText(char, from, to));
  });
}

beforeEach(() => {
  useProjectData.getState().setCodeTheme('monochrome');
  forgetCodeLanguage(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('realce de sintaxe do bloco de código', () => {
  it('registra só as linguagens oferecidas no seletor', () => {
    const registered = codeLowlight.listLanguages();
    for (const language of CODE_LANGUAGES) {
      expect(registered, language.id).toContain(language.id);
    }
    expect(registered).not.toContain('kotlin');
  });

  it('aplica as classes do highlight.js à linguagem escolhida', async () => {
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    const keyword = codeBlock(editor).querySelector('.hljs-keyword');
    expect(keyword?.textContent).toBe('def');
    expect(codeBlock(editor).querySelector('.hljs-title, .hljs-function')?.textContent).toContain(
      'soma',
    );
  });

  it('não realça nada quando o bloco está em "Texto simples"', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: null, lineNumbers: false },
          content: [{ type: 'text', text: 'def soma(a, b):' }],
        },
      ],
    });

    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());
    expect(codeBlock(editor).querySelector('[class*="hljs-"]')).toBeNull();
    expect(highlightLeaves(null, 'def soma(a, b):')).toBeNull();
  });

  it('troca o realce ao trocar a linguagem pelo seletor', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    await user.selectOptions(within(codeBlock(editor)).getByLabelText('Linguagem'), 'r');

    expect((editor.getJSON().content?.[0]?.attrs ?? {}).language).toBe('r');
    expect(lastCodeLanguage(null)).toBe('r');
    // Em R, `return` é palavra embutida (não palavra-chave): o realce mudou.
    await waitFor(() =>
      expect(codeBlock(editor).querySelector('.hljs-built_in')?.textContent).toBe('return'),
    );
    expect(codeBlock(editor).querySelector('.hljs-keyword')).toBeNull();
  });
});

describe('cabeçalho e calha do bloco de código', () => {
  it('lista "Texto simples" e todas as linguagens no seletor', async () => {
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    const select = within(codeBlock(editor)).getByLabelText('Linguagem') as HTMLSelectElement;
    const labels = Array.from(select.options).map((option) => option.textContent);
    expect(labels).toEqual(['Texto simples', ...CODE_LANGUAGES.map((language) => language.label)]);
    expect(select.value).toBe('python');
  });

  it('alterna a numeração de linhas e ajusta a calha ao texto', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    expect(gutterNumbers(editor)).toEqual(['1', '2']);
    const toggle = within(codeBlock(editor)).getByRole('button', { name: 'Numerar linhas' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(toggle);

    expect((editor.getJSON().content?.[0]?.attrs ?? {}).lineNumbers).toBe(false);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(gutterNumbers(editor)).toEqual([]);

    await user.click(toggle);
    expect(gutterNumbers(editor)).toEqual(['1', '2']);

    // Três linhas de texto, três números.
    act(() => {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 1);
      editor.commands.insertContent('\nx = 1');
    });
    await waitFor(() => expect(gutterNumbers(editor)).toEqual(['1', '2', '3']));
  });

  it('copia só o código, sem os números de linha', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    await user.click(within(codeBlock(editor)).getByRole('button', { name: 'Copiar código' }));

    expect(writeText).toHaveBeenCalledWith('def soma(a, b):\n    return a + b');
    expect(
      await within(codeBlock(editor)).findByRole('button', { name: 'Código copiado' }),
    ).toBeInTheDocument();
  });

  it('remove o bloco pelo menu de opções', async () => {
    const user = userEvent.setup();
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    await user.click(
      within(codeBlock(editor)).getByRole('button', { name: 'Opções do bloco de código' }),
    );
    await user.click(await screen.findByRole('menuitem', { name: 'Remover bloco' }));

    await waitFor(() =>
      expect(editor.getJSON().content?.some((node) => node.type === 'codeBlock')).toBe(false),
    );
  });

  it('põe a barra numa faixa própria acima do código, fora do texto', async () => {
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    const block = codeBlock(editor);
    const bar = within(block).getByRole('toolbar', { name: 'Formatação do bloco de código' });
    const body = block.querySelector('.code-node__body');

    expect(body).not.toBeNull();
    // A barra e o corpo são irmãos: a barra ocupa o topo do bloco e nunca
    // fica por cima do código.
    expect(bar.parentElement).toBe(block);
    expect(body?.contains(bar)).toBe(false);
    expect(bar.compareDocumentPosition(body!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body?.querySelector('.code-node__bar')).toBeNull();
  });
});

describe('faixa de controles com o cursor no bloco', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/editor/editor-extras.css'), 'utf8');

  /** Posição logo depois do bloco de código, no parágrafo seguinte. */
  function afterBlock(editor: Editor): number {
    return editor.state.doc.firstChild!.nodeSize + 1;
  }

  /** Aplica o CSS do editor no jsdom para medir a opacidade real da faixa. */
  function mountEditorCss(): HTMLStyleElement {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    return style;
  }

  function bar(editor: Editor): HTMLElement {
    return within(codeBlock(editor)).getByRole('toolbar', {
      name: 'Formatação do bloco de código',
    });
  }

  function actions(editor: Editor): HTMLElement {
    const el = bar(editor).querySelector<HTMLElement>('.code-node__actions');
    if (!el) throw new Error('sem .code-node__actions');
    return el;
  }

  it('aparece com o cursor dentro do bloco, sem hover', async () => {
    const style = mountEditorCss();
    try {
      const editor = renderEditor();
      await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

      // Cursor no parágrafo depois do bloco: a faixa fica como cabeçalho
      // discreto, só com a linguagem; os botões ficam escondidos.
      act(() => {
        editor.commands.setTextSelection(afterBlock(editor));
      });
      expect(codeBlock(editor)).not.toHaveClass('code-node--active');
      expect(getComputedStyle(bar(editor)).opacity).toBe('1');
      expect(getComputedStyle(actions(editor)).opacity).toBe('0');

      // Cursor dentro do código, sem nenhum evento de mouse ou foco no
      // NodeView: o foco do teclado continua no contenteditable raiz.
      act(() => {
        editor.commands.setTextSelection(3);
      });
      await waitFor(() => expect(codeBlock(editor)).toHaveClass('code-node--active'));
      expect(editor.isFocused).toBe(false);
      expect(getComputedStyle(actions(editor)).opacity).toBe('1');
      expect(getComputedStyle(actions(editor)).pointerEvents).toBe('auto');

      // Sai do bloco com o cursor: a faixa se recolhe de novo.
      act(() => {
        editor.commands.setTextSelection(afterBlock(editor));
      });
      await waitFor(() => expect(codeBlock(editor)).not.toHaveClass('code-node--active'));
      await waitFor(() => expect(getComputedStyle(actions(editor)).opacity).toBe('0'));
    } finally {
      style.remove();
    }
  });

  it('já aparece no bloco recém-inserido', async () => {
    const editor = renderEditor({ type: 'doc', content: [{ type: 'paragraph' }] });
    await waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe('paragraph'));

    act(() => {
      editor.commands.setTextSelection(1);
      insertCodeBlock(editor, 'python');
    });

    await waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe('codeBlock'));
    await waitFor(() => expect(codeBlock(editor)).toHaveClass('code-node--active'));
    expect(editor.state.selection.$from.parent.type.name).toBe('codeBlock');
  });

  it('mostra os botões pelo mesmo estado que o CSS revela, sem mudar a altura', () => {
    // A regra dos botões visíveis precisa acompanhar a classe marcada pela seleção…
    const rule = /\.code-node--active \.code-node__actions[^{]*\{([^}]*)\}/.exec(css);
    expect(rule, 'falta a regra dos botões com o cursor no bloco').not.toBeNull();
    expect(rule?.[1]).toMatch(/opacity:\s*1/);
    expect(rule?.[1]).toMatch(/pointer-events:\s*auto/);

    // …e só revelar: nada de altura, margem ou preenchimento que desloque o
    // texto quando a faixa aparece.
    expect(rule?.[1]).not.toMatch(/(^|[^-])(height|margin|padding)\s*:/);
    // A faixa continua com altura fixa e reservada mesmo invisível.
    expect(css).toMatch(/\.code-node__bar\s*\{[^}]*height:\s*32px/);
  });
});

describe('teclado dentro do bloco de código', () => {
  it('Tab insere dois espaços e Shift+Tab remove a indentação', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'python' },
          content: [{ type: 'text', text: 'valor = 1' }],
        },
        { type: 'paragraph' },
      ],
    });
    await waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe('codeBlock'));

    act(() => {
      editor.commands.setTextSelection(1);
    });
    press(editor, 'Tab');
    expect(editor.state.doc.firstChild?.textContent).toBe('  valor = 1');

    act(() => {
      editor.commands.setTextSelection(3);
    });
    press(editor, 'Tab', { shiftKey: true });
    expect(editor.state.doc.firstChild?.textContent).toBe('valor = 1');
  });

  it('Enter quebra a linha dentro do bloco', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'python' },
          content: [{ type: 'text', text: 'valor = 1' }],
        },
        { type: 'paragraph' },
      ],
    });
    await waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe('codeBlock'));

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 1);
    });
    press(editor, 'Enter');

    expect(editor.state.doc.firstChild?.textContent).toBe('valor = 1\n');
    expect(editor.getJSON().content?.[0]?.type).toBe('codeBlock');
  });

  it('Ctrl+Enter sai do bloco com o cursor no parágrafo seguinte', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'python' },
          content: [{ type: 'text', text: 'valor = 1' }],
        },
      ],
    });
    await waitFor(() => expect(editor.getJSON().content?.[0]?.type).toBe('codeBlock'));

    act(() => {
      editor.commands.setTextSelection(2);
    });
    press(editor, 'Enter', { ctrlKey: true });

    const selection = editor.state.selection;
    expect(selection.$from.parent.type.name).toBe('paragraph');
    expect(editor.getJSON().content).toHaveLength(2);
  });
});

describe('HTML do bloco de código', () => {
  it('lê a linguagem da classe e a numeração do atributo', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setContent(
        '<pre data-line-numbers="true"><code class="language-python">x = 1</code></pre>',
      );
    });

    const attrs = editor.getJSON().content?.[0]?.attrs ?? {};
    expect(attrs.language).toBe('python');
    expect(attrs.lineNumbers).toBe(true);
    expect(editor.state.doc.firstChild?.textContent).toBe('x = 1');
  });

  it('lê a linguagem do atributo data-language e ignora id desconhecido', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setContent(
        '<pre data-language="r"><code>y &lt;- 2</code></pre><pre data-language="haskell"><code>z</code></pre>',
      );
    });

    const nodes = editor.getJSON().content ?? [];
    expect(nodes[0]?.attrs?.language).toBe('r');
    expect(nodes[1]?.attrs?.language).toBeNull();
  });

  it('grava a linguagem e a numeração no HTML exportado', () => {
    const editor = renderEditor();

    act(() => {
      editor.commands.setContent({
        type: 'doc',
        content: [
          {
            type: 'codeBlock',
            attrs: { language: 'python', lineNumbers: true },
            content: [{ type: 'text', text: 'x = 1' }],
          },
        ],
      } as never);
    });

    const html = editor.getHTML();
    expect(html).toContain('data-language="python"');
    expect(html).toContain('data-line-numbers="true"');
    expect(html).toContain('class="language-python"');
  });
});

describe('tema dos blocos de código', () => {
  it('usa o tema do projeto e acompanha a troca da configuração', async () => {
    const editor = renderEditor();
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    expect(codeBlock(editor)).toHaveClass('code-theme-monochrome');

    act(() => {
      useProjectData.getState().setCodeTheme('tango');
    });
    await waitFor(() => expect(codeBlock(editor)).toHaveClass('code-theme-tango'));
    expect(codeBlock(editor)).toHaveClass('code-theme');
  });
});

describe('docstring Python com aspas triplas', () => {
  const DOCSTRING = '"""Devolve o vetor de pesos normalizado."""';

  it('realça a string inteira, da primeira aspa à última', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'python', lineNumbers: true },
          content: [{ type: 'text', text: `def normalizar(v):\n    ${DOCSTRING}\n    return v` }],
        },
        { type: 'paragraph' },
      ],
    });
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    const strings = Array.from(codeBlock(editor).querySelectorAll('.hljs-string')).map(
      (item) => item.textContent,
    );
    // O lowlight devolve a docstring como um único trecho: as três aspas de
    // abertura e as três de fechamento recebem a cor da string.
    expect(strings).toContain(DOCSTRING);
  });

  it('mantém as aspas retas ao digitar dentro do bloco', async () => {
    const editor = renderEditor({
      type: 'doc',
      content: [
        {
          type: 'codeBlock',
          attrs: { language: 'python' },
          content: [{ type: 'text', text: 'x = 1' }],
        },
        { type: 'paragraph' },
      ],
    });
    await waitFor(() => expect(codeBlock(editor)).toBeInTheDocument());

    act(() => {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 1);
    });
    for (const char of '"ab"') typeChar(editor, char);

    expect(editor.state.doc.firstChild?.textContent).toBe('x = 1"ab"');
  });
});
