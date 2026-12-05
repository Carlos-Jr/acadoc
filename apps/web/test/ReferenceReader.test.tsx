import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BibEntry } from '@editmytex/shared';
import { ReferenceReader } from '../src/sidebar/ReferenceReader';
import { INSERT_EVENT } from '../src/sidebar/events';

const entry: BibEntry = {
  id: 'b1',
  projectId: 'p1',
  attachment: { filename: 'vaswani.pdf', size: 4096, uploadedAt: '2024-01-02T00:00:00.000Z' },
  key: 'vaswani2017',
  type: 'inproceedings',
  fields: { author: 'Vaswani, Ashish', title: 'Attention is all you need', year: '2017' },
  createdAt: '2024-01-01T00:00:00.000Z',
};

describe('leitor de referência', () => {
  it('abre o PDF anexado e permite citar a referência', async () => {
    const user = userEvent.setup();
    render(<ReferenceReader projectId="p1" entry={entry} onClose={() => undefined} />);

    expect(screen.getByText('Vaswani (2017)')).toBeInTheDocument();
    expect(screen.getByTitle('PDF de Vaswani (2017)')).toHaveAttribute(
      'src',
      '/api/projects/p1/bib/b1/attachment',
    );

    const dispatched: unknown[] = [];
    const listener = (event: Event) => dispatched.push((event as CustomEvent).detail);
    window.addEventListener(INSERT_EVENT, listener);
    await user.click(screen.getByRole('button', { name: 'Citar esta referência' }));
    window.removeEventListener(INSERT_EVENT, listener);

    expect(dispatched).toEqual([
      {
        type: 'citation',
        attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null },
      },
    ]);
  });

  it('fecha o leitor', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<ReferenceReader projectId="p1" entry={entry} onClose={onClose} />);

    expect(screen.getByRole('separator', { name: 'Redimensionar leitor' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fechar leitor' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
