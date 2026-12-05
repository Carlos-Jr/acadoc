import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { DOCUMENT_TERMS } from '@editmytex/shared';
import { CrossRefList } from '../src/editor/menus/CrossRefList';
import { computeProjectIndex } from '../src/editor/numbering';

const numbering = computeProjectIndex([
  {
    chapterId: 'cap-1',
    chapterTitle: 'Introdução',
    included: true,
    kind: 'chapter',
    content: {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1, label: 'sec-introducao' },
          content: [{ type: 'text', text: 'Introdução' }],
        },
        {
          type: 'heading',
          attrs: { level: 2, label: 'sec-contexto' },
          content: [{ type: 'text', text: 'Contexto' }],
        },
        {
          type: 'figure',
          attrs: { label: 'fig-arquitetura', caption: 'Arquitetura', imageId: 'i', width: 80 },
        },
        { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
      ],
    },
  },
]).numbering;

describe('seletor de referência cruzada', () => {
  it('mostra a legenda e o rótulo da figura e a fórmula da equação', () => {
    render(
      <CrossRefList
        numbering={numbering}
        terms={DOCUMENT_TERMS['pt-BR']}
        onSelect={() => undefined}
      />,
    );

    const figure = screen
      .getAllByRole('option')
      .find((option) => option.textContent?.includes('Figura 1'));
    expect(figure?.textContent).toContain('Arquitetura');
    expect(figure?.textContent).toContain('fig-arquitetura');

    const equation = screen
      .getAllByRole('option')
      .find((option) => option.textContent?.includes('Equação (1)'));
    expect(equation?.querySelector('.katex')).not.toBeNull();
    expect(equation?.textContent).toContain('eq-energia');

    // A busca também encontra pela legenda.
    fireEvent.change(screen.getByRole('searchbox', { name: /Buscar seção/ }), {
      target: { value: 'arquitet' },
    });
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('lista seções com número e figuras, com busca', () => {
    render(
      <CrossRefList
        numbering={numbering}
        terms={DOCUMENT_TERMS['pt-BR']}
        onSelect={() => undefined}
      />,
    );

    const options = screen.getAllByRole('option');
    const texts = options.map((option) => option.textContent ?? '');
    expect(texts.some((text) => text.includes('Seção 1.1'))).toBe(true);
    expect(texts.some((text) => text.includes('Figura 1'))).toBe(true);

    fireEvent.change(screen.getByRole('searchbox', { name: /Buscar seção/ }), {
      target: { value: 'contexto' },
    });
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('permite escolher o formato número e título e mostra a pré-visualização', () => {
    const onSelect = vi.fn();
    render(
      <CrossRefList
        numbering={numbering}
        terms={DOCUMENT_TERMS['pt-BR']}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Número e título' }));

    const options = screen.getAllByRole('option');
    const section = options.find((option) => option.textContent?.includes('Contexto'));
    expect(section?.textContent).toContain('Seção 1.1 – Contexto');
    expect(screen.getByText('Seção 1.1 – Contexto')).toBeInTheDocument();

    fireEvent.click(section!);
    expect(onSelect).toHaveBeenCalledWith({
      target: 'sec-contexto',
      format: 'number-title',
    });
  });

  it('usa os termos do idioma do documento', () => {
    render(
      <CrossRefList
        numbering={numbering}
        terms={DOCUMENT_TERMS.en}
        onSelect={() => undefined}
      />,
    );

    const options = screen.getAllByRole('option');
    expect(within(options[0]!).getByText(/Section 1/)).toBeInTheDocument();
  });
});
