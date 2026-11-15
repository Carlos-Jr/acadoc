import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BibEntryDialog } from '../src/sidebar/BibEntryDialog';

describe('formulário de referência', () => {
  it('mostra a pré-visualização da referência enquanto o usuário preenche', async () => {
    const user = userEvent.setup();
    render(
      <BibEntryDialog
        open
        mode="create"
        citationStyle="abnt"
        onClose={() => undefined}
        onSubmit={async () => undefined}
      />,
    );

    expect(screen.getByText('Preencha os dados para ver a referência formatada.')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Autores'), 'Silva, João');
    await user.type(screen.getByLabelText('Título'), 'Redes neurais');
    await user.type(screen.getByLabelText('Ano'), '2024');

    const preview = document.querySelector('.reference-preview__text');
    expect(preview?.textContent).toContain('SILVA, João');
    expect(preview?.textContent).toContain('Redes neurais');
    expect(preview?.textContent).toContain('2024');
  });
});
