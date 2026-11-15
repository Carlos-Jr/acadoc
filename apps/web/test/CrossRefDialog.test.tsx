import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CrossRefDialog } from '../src/dialogs/CrossRefDialog';
import { computeNumberingFromDoc } from '../src/editor/numbering';

const numbering = computeNumberingFromDoc({
  type: 'doc',
  content: [
    {
      type: 'figure',
      attrs: { imageId: 'i1', caption: 'Arquitetura', label: 'fig-arquitetura', width: 80 },
    },
    { type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } },
  ],
});

describe('CrossRefDialog', () => {
  it('lista figuras e equações e insere o alvo escolhido', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <CrossRefDialog
        open
        mode="insert"
        numbering={numbering}
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole('radio', { name: /Figura 1/ }));
    await user.click(screen.getByRole('button', { name: 'Inserir referência' }));

    expect(onSubmit).toHaveBeenCalledWith({ target: 'fig-arquitetura' });
  });

  it('mostra referência quebrada quando o alvo não existe mais', () => {
    render(
      <CrossRefDialog
        open
        mode="edit"
        numbering={numbering}
        initialTarget="fig-removida"
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'O alvo “fig-removida” não existe mais no projeto.',
    );
    expect(screen.getByText('referência quebrada')).toBeInTheDocument();
  });

  it('explica quando não há elementos com rótulo', () => {
    render(
      <CrossRefDialog
        open
        mode="insert"
        numbering={computeNumberingFromDoc({ type: 'doc', content: [] })}
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    expect(
      screen.getByText(/Nenhuma figura, tabela ou equação com rótulo no projeto\./),
    ).toBeInTheDocument();
  });
});
