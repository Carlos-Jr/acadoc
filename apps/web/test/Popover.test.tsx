import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Popover } from '../src/ui';

function renderPopover() {
  return render(
    <div>
      <Popover
        ariaLabel="Menu de teste"
        trigger={(props) => (
          <button type="button" {...props}>
            Abrir menu
          </button>
        )}
      >
        {(close) => (
          <button type="button" onClick={close}>
            Item do menu
          </button>
        )}
      </Popover>
      <button type="button">Fora</button>
    </div>,
  );
}

describe('Popover', () => {
  it('abre o painel em um portal e fecha ao escolher um item', async () => {
    const user = userEvent.setup();
    renderPopover();

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    const item = screen.getByRole('button', { name: 'Item do menu' });
    expect(item).toBeInTheDocument();
    expect(item.closest('.popover')).toBeNull();

    await user.click(item);
    expect(screen.queryByRole('button', { name: 'Item do menu' })).not.toBeInTheDocument();
  });

  it('fecha ao clicar fora e com Esc', async () => {
    const user = userEvent.setup();
    renderPopover();

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    await user.click(screen.getByRole('button', { name: 'Fora' }));
    expect(screen.queryByRole('button', { name: 'Item do menu' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Abrir menu' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Item do menu' })).not.toBeInTheDocument();
  });
});
