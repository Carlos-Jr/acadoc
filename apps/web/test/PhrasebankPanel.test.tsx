import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { setCommandContext } from '../src/commands/registry';
import { PhrasebankPanel } from '../src/writing/PhrasebankPanel';
import { INSERT_TEXT_EVENT, insertAcademicText } from '../src/writing/insertText';

function panel(language: 'pt-BR' | 'en' = 'pt-BR') {
  return render(<PhrasebankPanel projectId="p1" chapterId="c1" language={language} />);
}

interface FakeEditorOptions {
  from?: number;
  to?: number;
  empty?: boolean;
  docSize?: number;
}

function fakeEditor({ from = 12, to = 12, empty = true, docSize = 40 }: FakeEditorOptions = {}) {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const makeChain = () => {
    const chain: Record<string, (...args: unknown[]) => unknown> = {};
    for (const method of ['focus', 'setTextSelection', 'insertContent', 'run']) {
      chain[method] = (...args: unknown[]) => {
        calls.push({ method, args });
        return chain;
      };
    }
    return chain;
  };
  const editor = {
    isDestroyed: false,
    isEditable: true,
    chain: () => makeChain(),
    state: {
      selection: { from, to, empty },
      doc: { content: { size: docSize } },
    },
  };
  return { editor, calls };
}

function useEditorContext(editor: unknown) {
  setCommandContext({
    projectId: 'p1',
    chapterId: 'c1',
    editor: editor as never,
    role: 'owner',
    language: 'pt-BR',
    hasSelection: false,
    navigate: () => undefined,
  });
}

afterEach(() => {
  setCommandContext(null);
  const target = window as Window & { editmytexEditor?: unknown; __editmytexEditor?: unknown };
  delete target.editmytexEditor;
  delete target.__editmytexEditor;
});

describe('PhrasebankPanel', () => {
  it('mostra o total de frases e as categorias', () => {
    panel();
    expect(screen.getByRole('heading', { name: 'Banco de frases' })).toBeInTheDocument();
    expect(screen.getByText('130 frases')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Introduzir o tema' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Concluir' })).toBeInTheDocument();
  });

  it('destaca as lacunas das frases', () => {
    const { container } = panel();
    const gaps = container.querySelectorAll('mark.phrasebank__gap');
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps[0]?.textContent).toBe('[...]');
  });

  it('filtra pelo texto digitado', () => {
    panel();
    const search = screen.getByLabelText('Buscar frases');
    fireEvent.change(search, { target: { value: 'limitações' } });
    expect(screen.getByRole('heading', { name: 'Reconhecer limitações' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Introduzir o tema' })).not.toBeInTheDocument();
  });

  it('mostra mensagem quando nenhuma frase corresponde', () => {
    panel();
    fireEvent.change(screen.getByLabelText('Buscar frases'), {
      target: { value: 'xyz-inexistente' },
    });
    expect(screen.getByText(/Nenhuma frase encontrada/)).toBeInTheDocument();
  });

  it('limpa a busca', () => {
    panel();
    const search = screen.getByLabelText('Buscar frases');
    fireEvent.change(search, { target: { value: 'limitações' } });
    fireEvent.click(screen.getByLabelText('Limpar busca'));
    expect(screen.getByRole('heading', { name: 'Introduzir o tema' })).toBeInTheDocument();
  });

  it('dispara o evento de inserção com a frase completa e a lacuna', () => {
    panel();
    const received: CustomEvent<{ text: string; selectText?: string; chapterId?: string }>[] = [];
    const listener = (event: Event) => received.push(event as CustomEvent);
    window.addEventListener(INSERT_TEXT_EVENT, listener);

    fireEvent.click(screen.getByRole('button', { name: /Inserir frase: Além disso, \[\.\.\.\]/ }));

    expect(received).toHaveLength(1);
    expect(received[0]?.detail.text).toBe('Além disso, [...]');
    expect(received[0]?.detail.selectText).toBe('[...]');
    expect(received[0]?.detail.chapterId).toBe('c1');
    expect(screen.getByRole('status')).toHaveTextContent('Abra um capítulo para inserir');

    window.removeEventListener(INSERT_TEXT_EVENT, listener);
  });

  it('insere no cursor do capítulo aberto mesmo depois de o painel roubar o foco', () => {
    const { editor, calls } = fakeEditor({ from: 18, to: 18 });
    useEditorContext(editor);
    panel();

    fireEvent.click(screen.getByRole('button', { name: /Inserir frase: Além disso, \[\.\.\.\]/ }));

    expect(calls.some((call) => call.method === 'insertContent')).toBe(true);
    expect(calls.find((call) => call.method === 'insertContent')?.args[0]).toBe(
      'Além disso, [...]',
    );
    expect(calls[0]?.method).toBe('focus');
    const gap = calls.find(
      (call) => call.method === 'setTextSelection' && typeof call.args[0] === 'object',
    );
    expect(gap?.args[0]).toEqual({ from: 30, to: 35 });
    expect(screen.getByRole('status')).toHaveTextContent('Frase inserida. Preencha a lacuna');
  });

  it('sem cursor colocado, insere no fim do documento', () => {
    const { editor, calls } = fakeEditor({ from: 1, to: 1, empty: true, docSize: 21 });
    useEditorContext(editor);
    panel();

    fireEvent.click(screen.getByRole('button', { name: /Inserir frase: Além disso, \[\.\.\.\]/ }));

    const firstSelection = calls.find((call) => call.method === 'setTextSelection');
    expect(firstSelection?.args[0]).toBe(20);
    expect(calls.find((call) => call.method === 'insertContent')?.args[0]).toBe(
      'Além disso, [...]',
    );
  });

  it('usa o banco em inglês quando o documento é em inglês', () => {
    panel('en');
    expect(screen.getByText('130 frases')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Inserir frase: Moreover/ }),
    ).toBeInTheDocument();
  });

  it('insere diretamente quando o editor está exposto em window.editmytexEditor', () => {
    const { editor, calls } = fakeEditor({ from: 12, to: 12 });
    (window as Window & { editmytexEditor?: unknown }).editmytexEditor = editor;

    const handled = insertAcademicText('Além disso, [...]', 'c1');
    expect(handled).toBe(true);
    expect(calls.find((call) => call.method === 'insertContent')?.args[0]).toBe(
      'Além disso, [...]',
    );
    expect(calls.find((call) => call.method === 'setTextSelection')?.args[0]).toEqual({
      from: 24,
      to: 29,
    });
  });
});
