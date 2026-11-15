import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type ChapterSummary, type Project } from '@acadoc/shared';
import { SettingsDialog } from '../src/dialogs/SettingsDialog';
import { ToastProvider } from '../src/ui';

const project: Project = {
  id: 'p1',
  title: 'TCC',
  template: 'tcc',
  updatedAt: '2024-01-01T00:00:00.000Z',
  role: 'owner',
  ownerName: 'Ana',
  createdAt: '2024-01-01T00:00:00.000Z',
  settings: defaultSettings('tcc', 'Meu trabalho'),
};

const chapters: ChapterSummary[] = [
  {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'c2',
    projectId: 'p1',
    title: 'Fundamentação teórica',
    kind: 'chapter',
    position: 1,
    included: false,
    wordGoal: null,
    notes: '',
    updatedAt: '2024-01-01T00:00:00.000Z',
  },
];

function renderDialog(onClose = () => undefined, initialTab?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SettingsDialog
          open
          project={project}
          chapters={chapters}
          initialTab={initialTab}
          onClose={onClose}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('SettingsDialog', () => {
  it('mantém as abas fora do corpo rolável', () => {
    renderDialog();
    const tablist = screen.getByRole('tablist', { name: 'Configurações' });
    const body = document.querySelector('.dialog__body');
    expect(body).not.toBeNull();
    expect(body?.contains(tablist)).toBe(false);
    expect(document.querySelector('.dialog__subheader')?.contains(tablist)).toBe(true);
  });

  it('fecha com Esc mesmo com o foco em um campo', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(onClose, 'informacoes');

    const title = screen.getByLabelText('Título do trabalho');
    await user.click(title);
    expect(title).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('mostra o título do capítulo uma vez e o toggle "Incluir no PDF"', async () => {
    const user = userEvent.setup();
    renderDialog();

    await user.click(screen.getByRole('tab', { name: 'Arquivos' }));

    expect(screen.getAllByText('Introdução')).toHaveLength(1);
    expect(screen.getAllByRole('switch', { name: 'Incluir no PDF' })).toHaveLength(2);
  });
});
