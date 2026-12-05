import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DOCUMENT_TERMS, type ChapterContent } from '@editmytex/shared';
import { ReadOnlyDocument } from '../src/history/ReadOnlyDocument';

const content: ChapterContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Introdução' }],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Isso é ' },
        { type: 'text', text: 'importante', marks: [{ type: 'bold' }] },
        { type: 'text', text: ' e ' },
        { type: 'text', text: 'pendente', marks: [{ type: 'pending' }] },
        { type: 'text', text: ' ' },
        {
          type: 'citation',
          attrs: { keys: ['silva2024'], mode: 'parenthetical', locator: null },
        },
        { type: 'text', text: ' como mostra a ' },
        { type: 'crossRef', attrs: { target: 'fig-arquitetura', format: 'number' } },
        { type: 'text', text: ', usando ' },
        { type: 'acronym', attrs: { key: 'LLM' } },
        { type: 'text', text: ' na prática' },
        { type: 'footnote', attrs: { text: 'Nota de rodapé do autor' } },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'De novo: ' },
        { type: 'acronym', attrs: { key: 'LLM' } },
        { type: 'text', text: '.' },
      ],
    },
    {
      type: 'figure',
      attrs: {
        imageId: 'i1',
        caption: 'Arquitetura do sistema',
        label: 'fig-arquitetura',
        width: 80,
        source: '',
      },
    },
    {
      type: 'mathBlock',
      attrs: { latex: 'E = mc^2', label: 'eq-energia' },
    },
    {
      type: 'table',
      attrs: { caption: 'Resultados obtidos', label: 'tab-resultados', source: 'IBGE' },
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              content: [{ type: 'text', text: 'Métrica' }],
            },
            {
              type: 'tableHeader',
              content: [{ type: 'text', text: 'Valor' }],
            },
          ],
        },
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableCell',
              content: [{ type: 'text', text: 'Acurácia' }],
            },
            {
              type: 'tableCell',
              content: [{ type: 'text', text: '95%' }],
            },
          ],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Primeiro item' }] },
          ],
        },
      ],
    },
    { type: 'hint', attrs: { text: 'Reveja a fundamentação teórica.' } },
  ],
};

function renderDocument(overrides: Partial<Parameters<typeof ReadOnlyDocument>[0]> = {}) {
  return render(
    <ReadOnlyDocument
      projectId="p1"
      content={content}
      bib={[
        {
          key: 'silva2024',
          type: 'article',
          fields: { author: 'Silva, João', year: '2024', title: 'Um estudo' },
        },
      ]}
      acronyms={[{ key: 'LLM', long: 'Large Language Model' }]}
      style="abnt"
      terms={DOCUMENT_TERMS['pt-BR']}
      {...overrides}
    />,
  );
}

describe('renderização somente leitura do histórico', () => {
  it('mostra títulos, marcas e parágrafos', () => {
    const { container } = renderDocument();
    expect(
      container.querySelector('.history-reader h1')?.textContent,
    ).toBe('Introdução');
    expect(container.querySelector('strong')?.textContent).toBe('importante');
    expect(container.querySelector('.history-pending')?.textContent).toBe('pendente');
    expect(screen.getByText('Primeiro item')).toBeInTheDocument();
  });

  it('mostra chips de citação, referência e sigla', () => {
    const { container } = renderDocument();

    expect(container.querySelector('.citation-chip')?.textContent).toBe('(Silva, 2024)');
    expect(container.querySelector('.history-crossref')?.textContent).toBe('Figura');
    expect(screen.getByText('Large Language Model (LLM)')).toBeInTheDocument();
    // A segunda ocorrência usa apenas a sigla.
    expect(screen.getByText('LLM')).toBeInTheDocument();
  });

  it('mostra figura com legenda e fonte padrão', () => {
    const { container } = renderDocument();
    const image = container.querySelector<HTMLImageElement>('.history-figure img');

    expect(image?.getAttribute('src')).toBe('/api/projects/p1/images/i1/preview');
    expect(image?.getAttribute('alt')).toBe('Arquitetura do sistema');
    expect(screen.getByText('Arquitetura do sistema')).toBeInTheDocument();
    expect(screen.getByText('Fonte: Elaborado pelo autor')).toBeInTheDocument();
  });

  it('renderiza equação com KaTeX e tabela com fonte', () => {
    const { container } = renderDocument();

    expect(container.querySelector('.history-equation .katex')).not.toBeNull();
    expect(screen.getByText('Resultados obtidos')).toBeInTheDocument();
    expect(screen.getByText('Fonte: IBGE')).toBeInTheDocument();
    expect(screen.getByText('Acurácia')).toBeInTheDocument();
  });

  it('numera notas de rodapé e mostra a dica de escrita', () => {
    const { container } = renderDocument();

    expect(container.querySelector('.history-footnote')?.textContent).toBe('1');
    expect(screen.getByText('Nota de rodapé do autor')).toBeInTheDocument();
    expect(screen.getByText('Reveja a fundamentação teórica.')).toBeInTheDocument();
  });

  it('não repete o título que já aparece no cabeçalho da visualização', () => {
    const { container } = renderDocument({ hideLeadingHeading: true });

    expect(container.querySelector('.history-reader h1')).toBeNull();
    expect(screen.getByText('Primeiro item')).toBeInTheDocument();
  });
});
