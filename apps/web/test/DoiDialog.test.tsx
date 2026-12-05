import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BibEntry, BibEntryInput } from '@editmytex/shared';
import { bibliographyApi } from '../src/api/bibliography';
import { DoiDialog, normalizeDoi, uniqueCitationKey } from '../src/dialogs/DoiDialog';
import { ToastProvider } from '../src/ui';

const createEntry = vi.fn(async (_input: BibEntryInput) => ({}));

vi.mock('../src/api/hooks', () => ({
  useCreateBibEntry: () => ({ mutateAsync: createEntry, isPending: false }),
}));

vi.mock('../src/api/bibliography', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/bibliography')>();
  return {
    ...actual,
    bibliographyApi: { ...actual.bibliographyApi, lookupDoi: vi.fn() },
  };
});

const lookedUp: BibEntryInput = {
  key: 'silva2024',
  type: 'article',
  fields: {
    author: 'Silva, João',
    title: 'Redes neurais aplicadas à educação',
    journal: 'Revista Brasileira de Informática',
    volume: '12',
    number: '3',
    pages: '10--20',
    year: '2024',
    doi: '10.1000/xyz',
  },
};

const existing: BibEntry[] = [
  {
    id: 'b1',
    projectId: 'p1',
    attachment: null,
    key: 'souza2020',
    type: 'article',
    fields: { author: 'Souza, Maria', title: 'Outro trabalho', year: '2020', doi: '10.1000/dup' },
    createdAt: '2024-01-01T00:00:00.000Z',
  },
];

const lookup = vi.mocked(bibliographyApi.lookupDoi);

function setup() {
  render(
    <ToastProvider>
      <DoiDialog
        open
        projectId="p1"
        entries={existing}
        citationStyle="abnt"
        onClose={() => undefined}
      />
    </ToastProvider>,
  );
}

async function search(text: string) {
  const user = userEvent.setup();
  const field = document.querySelector('.doi-dialog textarea');
  if (!field) throw new Error('Campo de DOI não encontrado');
  await user.type(field, text);
  await user.click(screen.getByRole('button', { name: 'Buscar DOI' }));
  return user;
}

describe('diálogo de DOI', () => {
  beforeEach(() => {
    createEntry.mockClear();
    lookup.mockReset();
    lookup.mockResolvedValue({ entry: lookedUp });
  });

  it('normaliza o DOI colado', () => {
    expect(normalizeDoi('https://doi.org/10.1000/XYZ')).toBe('10.1000/XYZ');
    expect(normalizeDoi('doi: 10.1000/xyz')).toBe('10.1000/xyz');
    const used = new Set(['silva2024']);
    expect(uniqueCitationKey('silva2024', used)).toBe('silva2024a');
  });

  it('mostra a pré-visualização completa e editável da referência', async () => {
    setup();
    await search('10.1000/xyz');

    await waitFor(() =>
      expect(screen.getByLabelText('Título')).toHaveValue('Redes neurais aplicadas à educação'),
    );
    expect(screen.getByLabelText('Autores')).toHaveValue('Silva, João');
    expect(screen.getByLabelText('Periódico')).toHaveValue('Revista Brasileira de Informática');
    expect(screen.getByLabelText('Volume')).toHaveValue('12');
    expect(screen.getByLabelText('Número')).toHaveValue('3');
    expect(screen.getByLabelText('Páginas')).toHaveValue('10--20');
    expect(screen.getByLabelText('Ano')).toHaveValue('2024');
    expect(screen.getByLabelText('Tipo de referência')).toHaveValue('article');

    const preview = document.querySelector('.reference-preview__text');
    expect(preview?.textContent).toContain('SILVA, João');
    expect(preview?.textContent).toContain('v. 12, n. 3, p. 10-20, 2024');
  });

  it('avisa quando o DOI já está na bibliografia e não o adiciona', async () => {
    setup();
    await search('10.1000/dup');

    await waitFor(() =>
      expect(screen.getByText('Este DOI já está na bibliografia.')).toBeInTheDocument(),
    );
    expect(lookup).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Adicionar à bibliografia' })).toBeDisabled();
  });

  it('aceita vários DOIs e mostra o status de cada um', async () => {
    lookup
      .mockResolvedValueOnce({ entry: lookedUp })
      .mockRejectedValueOnce(new Error('DOI não encontrado.'));

    setup();
    await search('10.1000/xyz\n10.9999/nao-existe');

    await waitFor(() =>
      expect(screen.getByText('DOI não encontrado.')).toBeInTheDocument(),
    );
    expect(screen.getByText('Redes neurais aplicadas à educação')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adicionar à bibliografia' })).toBeEnabled();
  });

  it('adiciona as referências prontas à bibliografia', async () => {
    setup();
    const user = await search('10.1000/xyz');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Adicionar à bibliografia' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Adicionar à bibliografia' }));

    await waitFor(() => expect(createEntry).toHaveBeenCalledTimes(1));
    expect(createEntry.mock.calls[0]?.[0]).toMatchObject({
      type: 'article',
      fields: { title: 'Redes neurais aplicadas à educação', doi: '10.1000/xyz' },
    });
    expect(createEntry.mock.calls[0]?.[0]?.key).toBe('silva2024');
  });
});
