import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PhrasebankPanel } from '../src/writing/PhrasebankPanel';
import { INSERT_TEXT_EVENT, insertAcademicText } from '../src/writing/insertText';

function panel(language: 'pt-BR' | 'en' = 'pt-BR') {
  return render(<PhrasebankPanel projectId="p1" chapterId="c1" language={language} />);
}

afterEach(() => {
  const target = window as Window & { acadocEditor?: unknown; __acadocEditor?: unknown };
  delete target.acadocEditor;
  delete target.__acadocEditor;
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
    expect(screen.getByRole('status')).toHaveTextContent('Frase inserida. Preencha a lacuna');

    window.removeEventListener(INSERT_TEXT_EVENT, listener);
  });

  it('usa o banco em inglês quando o documento é em inglês', () => {
    panel('en');
    expect(screen.getByText('130 frases')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Inserir frase: Moreover/ }),
    ).toBeInTheDocument();
  });

  it('insere diretamente quando o editor está exposto em window.acadocEditor', () => {
    const insertContent = vi.fn().mockReturnThis();
    const setTextSelection = vi.fn().mockReturnThis();
    const chain = {
      focus: vi.fn().mockReturnThis(),
      insertContent,
      setTextSelection,
      run: vi.fn(),
    };
    (window as Window & { acadocEditor?: unknown }).acadocEditor = {
      isDestroyed: false,
      chain: () => chain,
      state: { selection: { to: 17 } },
    };

    const handled = insertAcademicText('Além disso, [...]', 'c1');
    expect(handled).toBe(true);
    expect(insertContent).toHaveBeenCalledWith('Além disso, [...]');
    expect(setTextSelection).toHaveBeenCalledWith({ from: 12, to: 17 });
  });
});
