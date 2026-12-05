import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Editor } from '@tiptap/core';
import type { JSONContent } from '@tiptap/core';
import { EditorHarness } from './editorHarness';
import { Toolbar } from '../src/editor/Toolbar';
import { shouldShowInsertShortcuts } from '../src/editor/InsertMenu';
import { registerCommands } from '../src/commands/registry';
import { EDITOR_COMMANDS } from '../src/commands/editorCommands';
import { useEditorMenu } from '../src/editor/menus/editorMenuStore';

function Harness({ editable, onReady }: { editable: boolean; onReady: (editor: Editor) => void }) {
  const [editor, setEditor] = useState<Editor | null>(null);
  return (
    <>
      <EditorHarness
        editable={editable}
        onReady={(value) => {
          setEditor(value);
          onReady(value);
        }}
      />
      {editor ? <Toolbar editor={editor} /> : null}
    </>
  );
}

async function renderToolbar(options: { editable?: boolean } = {}): Promise<Editor> {
  registerCommands('editor', EDITOR_COMMANDS);
  let ready: Editor | null = null;
  render(<Harness editable={options.editable ?? true} onReady={(editor) => (ready = editor)} />);
  await screen.findByRole('toolbar', { name: 'Formatação do texto' });
  if (!ready) throw new Error('O editor não ficou pronto.');
  return ready;
}

/** Nós do documento com o tipo informado (percorre todo o JSON). */
function nodesOfType(node: JSONContent, type: string): JSONContent[] {
  const found: JSONContent[] = node.type === type ? [node] : [];
  for (const child of node.content ?? []) found.push(...nodesOfType(child, type));
  return found;
}

beforeEach(() => {
  useEditorMenu.getState().reset();
});

describe('barra de ferramentas enxuta', () => {
  it('mostra só o essencial, na ordem da regra 4', async () => {
    await renderToolbar();

    expect(screen.getByRole('combobox', { name: 'Estilo do parágrafo' })).toBeInTheDocument();
    const labels = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim());
    expect(labels).toEqual([
      'Negrito',
      'Itálico',
      'Sublinhado',
      'Lista com marcadores',
      'Lista numerada',
      'Alinhamento',
      'Inserir figura',
      'Inserir tabela',
      'Inserir quadro',
      'Inserir equação',
      'Mais inserções',
      'Desfazer',
      'Refazer',
      'Buscar comando (Ctrl+K)',
    ]);
  });

  it('deixa de fora o que agora vive na paleta, nos atalhos e no menu de seleção', async () => {
    await renderToolbar();

    for (const name of ['Tachado', 'Cor do texto', 'Realce', 'Marcar como pendente', 'Localizar e substituir', 'Atalhos de teclado', 'Mais ferramentas']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('abre a paleta pelo campo "Buscar comando"', async () => {
    const user = userEvent.setup();
    await renderToolbar();
    const listener = vi.fn();
    window.addEventListener('editmytex:open-palette', listener);

    await user.click(screen.getByRole('button', { name: /buscar comando/i }));

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('editmytex:open-palette', listener);
  });

  it('dá nome, dica e ícone próprios aos quatro atalhos de inserção', async () => {
    await renderToolbar();

    const shortcuts: Array<[string, string]> = [
      ['Inserir figura', 'Figura'],
      ['Inserir tabela', 'Tabela'],
      ['Inserir quadro', 'Quadro'],
      ['Inserir equação', 'Equação'],
    ];
    for (const [name, tooltip] of shortcuts) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('title', tooltip);
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button).toBeEnabled();
    }

    const group = screen.getByRole('group', { name: 'Inserir elemento acadêmico' });
    expect(group).toContainElement(screen.getByRole('button', { name: 'Inserir figura' }));
    expect(group).toContainElement(screen.getByRole('button', { name: 'Inserir equação' }));

    const more = screen.getByRole('button', { name: 'Mais inserções' });
    expect(more).toHaveAttribute('title', 'Mais inserções');
    expect(more).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('executa os comandos do registro, os mesmos que o menu e a paleta leem', async () => {
    const runs = new Map([
      ['Inserir figura', vi.fn()],
      ['Inserir tabela', vi.fn()],
      ['Inserir quadro', vi.fn()],
      ['Inserir equação', vi.fn()],
    ]);
    const namesById: Record<string, string> = {
      figure: 'Inserir figura',
      table: 'Inserir tabela',
      chart: 'Inserir quadro',
      equation: 'Inserir equação',
    };
    const remove = registerCommands(
      'insercao-direta',
      EDITOR_COMMANDS.filter((command) => namesById[command.id]).map((command) => ({
        ...command,
        run: runs.get(namesById[command.id]!)!,
      })),
    );

    try {
      const editor = await renderToolbar();
      const user = userEvent.setup();

      for (const name of Object.values(namesById)) {
        await user.click(screen.getByRole('button', { name }));
        const run = runs.get(name)!;
        expect(run).toHaveBeenCalledTimes(1);
        expect(run).toHaveBeenCalledWith(expect.objectContaining({ editor }));
      }
    } finally {
      remove();
    }
  });

  it('abre o seletor de imagem no botão "Inserir figura", como o comando do menu', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Inserir figura' }));

    expect(useEditorMenu.getState().picker?.kind).toBe('figure');
  });

  it('insere a tabela no botão "Inserir tabela", como o comando do menu', async () => {
    const user = userEvent.setup();
    const editor = await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Inserir tabela' }));

    const tables = nodesOfType(editor.getJSON(), 'table');
    expect(tables).toHaveLength(1);
    expect(tables[0]?.attrs?.variant).toBe('table');
  });

  it('insere o quadro (variante ABNT) no botão "Inserir quadro"', async () => {
    const user = userEvent.setup();
    const editor = await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Inserir quadro' }));

    const tables = nodesOfType(editor.getJSON(), 'table');
    expect(tables).toHaveLength(1);
    expect(tables[0]?.attrs?.variant).toBe('chart');
  });

  it('abre o diálogo de equação no botão "Inserir equação"', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Inserir equação' }));

    expect(await screen.findByRole('dialog', { name: 'Equação' })).toBeInTheDocument();
    expect(useEditorMenu.getState().equationOpen).toBe(true);
  });

  it('lista no menu "+" só o restante dos elementos acadêmicos, com descrição', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Mais inserções' }));

    await waitFor(() => expect(screen.getByRole('menu', { name: 'Mais inserções' })).toBeInTheDocument());
    const items = screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'));
    expect(items).toEqual([
      'Inserir equação em linha',
      'Inserir citação',
      'Referência cruzada',
      'Inserir nota de rodapé',
      'Inserir sigla',
      'Inserir separador',
      'Inserir bloco de código',
    ]);
    // Os quatro atalhos da barra não se repetem no menu.
    for (const name of ['Inserir figura', 'Inserir tabela', 'Inserir quadro', 'Inserir equação']) {
      expect(screen.queryByRole('menuitem', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByText('Observação no pé da página')).toBeInTheDocument();
  });

  it('mantém o menu "+" ligado aos comandos do registro', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    await user.click(screen.getByRole('button', { name: 'Mais inserções' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Inserir citação' }));

    expect(useEditorMenu.getState().picker?.kind).toBe('citation');
  });

  it('desabilita os quatro atalhos quando o editor está somente leitura', async () => {
    await renderToolbar({ editable: false });

    for (const name of ['Inserir figura', 'Inserir tabela', 'Inserir quadro', 'Inserir equação']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });
});

describe('barra de ferramentas estreita', () => {
  let resizeCallback: ResizeObserverCallback | null = null;

  class ResizeObserverStub {
    constructor(callback: ResizeObserverCallback) {
      resizeCallback = callback;
    }

    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  /**
   * Larguras simuladas: o jsdom não calcula layout, então cada item da barra
   * devolve a medida que teria no navegador com a fonte padrão.
   */
  function simulatedWidth(element: HTMLElement): number {
    if (element.classList.contains('toolbar__insert-group')) {
      // Quatro botões de 36 px com 2 px entre eles.
      return 4 * 36 + 3 * 2;
    }
    if (element.classList.contains('toolbar__search')) return 217;
    if (element.classList.contains('toolbar__style')) return 118;
    if (element.classList.contains('toolbar__separator')) return 1;
    if (element.classList.contains('toolbar__button--split')) return 46;
    if (element.classList.contains('toolbar__button')) return 36;
    if (element.classList.contains('popover')) {
      const trigger = element.firstElementChild;
      return trigger instanceof HTMLElement ? simulatedWidth(trigger) : 0;
    }
    return 0;
  }

  function setToolbarWidth(width: number): void {
    act(() => {
      resizeCallback?.(
        [{ contentRect: { width } } as ResizeObserverEntry],
        {} as ResizeObserver,
      );
    });
  }

  beforeEach(() => {
    resizeCallback = null;
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      const width = simulatedWidth(this);
      return {
        width,
        height: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('recolhe os quatro atalhos para dentro do menu "+" só quando não cabem', async () => {
    const user = userEvent.setup();
    await renderToolbar();

    expect(screen.getByRole('button', { name: 'Inserir figura' })).toBeInTheDocument();

    // Os itens fixos somam 672 px simulados; com os quatro atalhos, 822 px.
    setToolbarWidth(760);

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Inserir figura' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Mais inserções' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mais inserções' }));

    const menu = await screen.findByRole('menu', { name: 'Inserir' });
    expect(menu).toBeInTheDocument();
    const items = screen.getAllByRole('menuitem').map((item) => item.getAttribute('aria-label'));
    expect(items).toEqual([
      'Inserir figura',
      'Inserir tabela',
      'Inserir quadro',
      'Inserir equação',
      'Inserir equação em linha',
      'Inserir citação',
      'Referência cruzada',
      'Inserir nota de rodapé',
      'Inserir sigla',
      'Inserir separador',
      'Inserir bloco de código',
    ]);
    expect(screen.getAllByRole('menuitem')).toHaveLength(11);
  });

  it('mantém os quatro atalhos quando a barra tem espaço, como em 1440x900 com o painel aberto', async () => {
    await renderToolbar();

    setToolbarWidth(760);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Inserir figura' })).not.toBeInTheDocument(),
    );

    // 1440x900 com o painel lateral aberto: a barra fica com ~1022 px, o que
    // ainda comporta os 672 px dos itens fixos mais os 150 px dos atalhos.
    setToolbarWidth(1022);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Inserir figura' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('group', { name: 'Inserir elemento acadêmico' })).toBeInTheDocument();
  });

  it('só traz os quatro atalhos de volta com a folga da histerese', async () => {
    await renderToolbar();

    setToolbarWidth(760);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Inserir figura' })).not.toBeInTheDocument(),
    );

    // Faltando 1 px para a folga de 16 px: continua recolhido.
    setToolbarWidth(837);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Inserir figura' })).not.toBeInTheDocument(),
    );

    // Cabe com a folga: os atalhos voltam.
    setToolbarWidth(838);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Inserir figura' })).toBeInTheDocument(),
    );

    // Visíveis, eles permanecem enquanto couberem, mesmo sem a folga.
    setToolbarWidth(822);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Inserir figura' })).toBeInTheDocument(),
    );

    // Com eles visíveis, basta deixar de caber para recolher de novo.
    setToolbarWidth(821);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Inserir figura' })).not.toBeInTheDocument(),
    );
  });
});

describe('decisão de mostrar os atalhos de inserção', () => {
  // Itens fixos da barra (672 px) mais os quatro atalhos (150 px): 822 px.
  const base = { fixedWidth: 672, shortcutsWidth: 150 };

  it('mostra os atalhos quando eles cabem', () => {
    expect(shouldShowInsertShortcuts({ ...base, shown: true, availableWidth: 1022 })).toBe(true);
    expect(shouldShowInsertShortcuts({ ...base, shown: true, availableWidth: 822 })).toBe(true);
  });

  it('recolhe quando a largura necessária passa do espaço disponível', () => {
    expect(shouldShowInsertShortcuts({ ...base, shown: true, availableWidth: 821 })).toBe(false);
    expect(shouldShowInsertShortcuts({ ...base, shown: true, availableWidth: 700 })).toBe(false);
  });

  it('exige a folga da histerese para voltar a mostrá-los', () => {
    expect(shouldShowInsertShortcuts({ ...base, shown: false, availableWidth: 837 })).toBe(false);
    expect(shouldShowInsertShortcuts({ ...base, shown: false, availableWidth: 838 })).toBe(true);
  });

  it('mantém o estado atual enquanto não há medida', () => {
    expect(shouldShowInsertShortcuts({ ...base, shown: true, availableWidth: 0 })).toBe(true);
    expect(shouldShowInsertShortcuts({ ...base, shown: false, availableWidth: 0 })).toBe(false);
  });
});

