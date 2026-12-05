import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Chapter } from '@editmytex/shared';
import { ChapterNotesPanel } from '../src/writing/ChapterNotesPanel';

const api = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));

vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    chaptersApi: {
      ...actual.chaptersApi,
      get: api.get,
      update: api.update,
    },
  };
});

function chapter(notes: string): Chapter {
  return {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 1,
    included: true,
    wordGoal: null,
    notes,
    content: { type: 'doc', content: [{ type: 'paragraph' }] },
    updatedAt: '2026-11-15T10:00:00.000Z',
  };
}

beforeEach(() => {
  api.get.mockReset();
  api.update.mockReset();
  api.get.mockResolvedValue({ chapter: chapter('Nota inicial.') });
  api.update.mockResolvedValue({ chapter: chapter('Nota inicial.') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ChapterNotesPanel', () => {
  it('carrega as notas e mostra a dica e o contador', async () => {
    render(<ChapterNotesPanel projectId="p1" chapterId="c1" />);

    const textarea = await screen.findByLabelText('Notas do capítulo');
    expect(textarea).toHaveValue('Nota inicial.');
    expect(screen.getByText('As notas não vão para o PDF.')).toBeInTheDocument();
    expect(screen.getByText('13 caracteres')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('p1', 'c1');
  });

  it('salva automaticamente depois do debounce', async () => {
    render(<ChapterNotesPanel projectId="p1" chapterId="c1" autoSaveDelayMs={400} />);
    const textarea = await screen.findByLabelText('Notas do capítulo');

    vi.useFakeTimers();
    fireEvent.change(textarea, { target: { value: 'Nova nota do capítulo.' } });
    expect(screen.getByText('22 caracteres')).toBeInTheDocument();
    expect(api.update).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(450);
    });

    expect(api.update).toHaveBeenCalledWith('p1', 'c1', { notes: 'Nova nota do capítulo.' });

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Notas salvas.');
  });

  it('salva imediatamente ao sair do campo', async () => {
    render(<ChapterNotesPanel projectId="p1" chapterId="c1" autoSaveDelayMs={10_000} />);
    const textarea = await screen.findByLabelText('Notas do capítulo');

    fireEvent.change(textarea, { target: { value: 'Texto ao sair.' } });
    await act(async () => {
      fireEvent.blur(textarea);
    });

    expect(api.update).toHaveBeenCalledWith('p1', 'c1', { notes: 'Texto ao sair.' });
  });

  it('grava o que ficou pendente ao desmontar', async () => {
    const { unmount } = render(
      <ChapterNotesPanel projectId="p1" chapterId="c1" autoSaveDelayMs={10_000} />,
    );
    const textarea = await screen.findByLabelText('Notas do capítulo');

    fireEvent.change(textarea, { target: { value: 'Pendente ao fechar.' } });
    unmount();

    expect(api.update).toHaveBeenCalledWith('p1', 'c1', { notes: 'Pendente ao fechar.' });
  });

  it('mostra o erro quando o salvamento falha', async () => {
    api.update.mockRejectedValue(new Error('Sessão expirada. Entre novamente.'));
    render(<ChapterNotesPanel projectId="p1" chapterId="c1" autoSaveDelayMs={200} />);
    const textarea = await screen.findByLabelText('Notas do capítulo');

    vi.useFakeTimers();
    fireEvent.change(textarea, { target: { value: 'Vai falhar.' } });
    await act(async () => {
      vi.advanceTimersByTime(250);
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('status')).toHaveTextContent('Sessão expirada. Entre novamente.');
  });

  it('mostra o erro quando o carregamento falha', async () => {
    api.get.mockRejectedValue(new Error('Não foi possível carregar as notas.'));
    render(<ChapterNotesPanel projectId="p1" chapterId="c1" />);

    expect(await screen.findByLabelText('Notas do capítulo')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Não foi possível carregar as notas.',
      ),
    );
  });

  it('recarrega ao trocar de capítulo', async () => {
    const { rerender } = render(<ChapterNotesPanel projectId="p1" chapterId="c1" />);
    await screen.findByDisplayValue('Nota inicial.');

    api.get.mockResolvedValue({ chapter: { ...chapter('Outra nota.'), id: 'c2' } });
    rerender(<ChapterNotesPanel projectId="p1" chapterId="c2" />);

    expect(await screen.findByDisplayValue('Outra nota.')).toBeInTheDocument();
    expect(api.get).toHaveBeenLastCalledWith('p1', 'c2');
  });
});
