import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FigureDialog } from '../src/dialogs/FigureDialog';
import { ConfirmDialog } from '../src/ui/ConfirmDialog';

describe('FigureDialog', () => {
  it('salva rótulo com prefixo, legenda e largura', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <FigureDialog
        open
        initialLabel="fig-antiga"
        initialCaption="Legenda antiga"
        initialWidth={80}
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    const label = screen.getByLabelText('Rótulo');
    await user.clear(label);
    await user.type(label, 'Arquitetura geral');
    const caption = screen.getByLabelText('Legenda');
    await user.clear(caption);
    await user.type(caption, 'Arquitetura do sistema');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '50' } });

    await user.click(screen.getByRole('button', { name: 'Salvar figura' }));

    expect(onSubmit).toHaveBeenCalledWith({
      label: 'fig-arquitetura-geral',
      caption: 'Arquitetura do sistema',
      width: 50,
    });
  });
});

describe('ConfirmDialog', () => {
  it('confirma e cancela a ação', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Excluir projeto"
        message="Esta ação não pode ser desfeita."
        confirmLabel="Excluir projeto"
        danger
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Excluir projeto' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
