import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button, Dialog } from '../src/ui';

function GoalDialog({ onSave }: { onSave: (value: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <Dialog
      open
      // função nova a cada renderização, como nos usos reais
      onClose={() => undefined}
      title="Meta de palavras"
      footer={
        <Button variant="primary" onClick={() => onSave(value)}>
          Salvar meta
        </Button>
      }
    >
      <label>
        Palavras
        <input type="number" value={value} onChange={(event) => setValue(event.target.value)} />
      </label>
    </Dialog>
  );
}

describe('Dialog: foco e Enter', () => {
  it('abre com o foco no primeiro campo e mantém o foco enquanto se digita', async () => {
    const user = userEvent.setup();
    render(<GoalDialog onSave={() => undefined} />);
    const field = screen.getByLabelText('Palavras');
    expect(field).toHaveFocus();
    await user.type(field, '1500');
    expect(field).toHaveFocus();
    expect(field).toHaveValue(1500);
  });

  it('Enter no campo aciona o botão principal', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<GoalDialog onSave={onSave} />);
    await user.type(screen.getByLabelText('Palavras'), '800{Enter}');
    expect(onSave).toHaveBeenCalledWith('800');
  });
});
