import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BibEntry } from '@editmytex/shared';
import { CitationDialog } from '../src/dialogs/CitationDialog';

const entries: BibEntry[] = [
  {
    id: 'b1',
    projectId: 'p1',
    attachment: null,
    key: 'vaswani2017',
    type: 'article',
    fields: {
      author: 'Vaswani, Ashish and Shazeer, Noam and Parmar, Niki',
      title: 'Attention is all you need',
      year: '2017',
    },
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'b2',
    projectId: 'p1',
    attachment: null,
    key: 'silva2024',
    type: 'book',
    fields: { author: 'Silva, João', title: 'Escrita acadêmica', year: '2024' },
    createdAt: '2024-01-01T00:00:00.000Z',
  },
];

describe('CitationDialog', () => {
  it('seleciona referências e insere no modo pedido', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <CitationDialog
        open
        mode="insert"
        entries={entries}
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole('checkbox', { name: /Vaswani et al\. \(2017\)/ }));
    await user.click(screen.getByRole('radio', { name: 'No texto' }));
    await user.type(screen.getByLabelText('Página ou localização (opcional)'), 'p. 10');

    expect(document.querySelector('.citation-chip--preview')).toHaveTextContent(
      'Vaswani, Shazeer e Parmar (2017, p. 10)',
    );
    // O próprio botão do modo mostra o resultado real da citação no texto.
    expect(screen.getByRole('radio', { name: 'No texto' })).toHaveTextContent(
      'No texto: Vaswani, Shazeer e Parmar (2017, p. 10)',
    );

    await user.click(screen.getByRole('button', { name: 'Inserir citação' }));

    expect(onSubmit).toHaveBeenCalledWith({
      keys: ['vaswani2017'],
      mode: 'narrative',
      locator: 'p. 10',
    });
  });

  it('filtra pela busca e mostra aviso quando não encontra', async () => {
    const user = userEvent.setup();
    render(
      <CitationDialog
        open
        mode="insert"
        entries={entries}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    await user.type(screen.getByLabelText('Buscar referência'), 'silva');
    expect(screen.getByText('Silva (2024)')).toBeInTheDocument();
    expect(screen.queryByText('Vaswani et al. (2017)')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Buscar referência'));
    await user.type(screen.getByLabelText('Buscar referência'), 'inexistente');
    expect(screen.getByText(/Nenhuma referência encontrada/)).toBeInTheDocument();
  });

  it('exige pelo menos uma referência', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <CitationDialog
        open
        mode="insert"
        entries={entries}
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByText('Nenhuma referência selecionada')).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Inserir citação' });
    expect(submit).toBeDisabled();

    await user.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('permite remover uma citação existente', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    render(
      <CitationDialog
        open
        mode="edit"
        entries={entries}
        initialKeys={['silva2024']}
        onClose={() => undefined}
        onSubmit={() => undefined}
        onDelete={onDelete}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Remover citação' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('usa o número IEEE da ordem de citação no documento', async () => {
    const user = userEvent.setup();
    render(
      <CitationDialog
        open
        mode="insert"
        entries={entries}
        citationStyle="ieee"
        citationNumbers={
          new Map([
            ['silva2024', 1],
            ['vaswani2017', 2],
          ])
        }
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    await user.click(screen.getByRole('checkbox', { name: /Vaswani et al\. \(2017\)/ }));
    expect(document.querySelector('.citation-chip--preview')).toHaveTextContent('[2]');
  });
});
