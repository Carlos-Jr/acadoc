import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EquationDialog } from '../src/dialogs/EquationDialog';

describe('EquationDialog', () => {
  it('insere a equação digitada com o rótulo normalizado', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <EquationDialog
        open
        mode="insert"
        initialLatex="E = mc^2"
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Equação' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pré-visualização' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.type(screen.getByLabelText('Rótulo (opcional)'), 'Energia');

    const field = screen.getByLabelText('Expressão da equação');
    expect((field as unknown as { value: string }).value).toBe('E = mc^2');

    await user.click(screen.getByRole('button', { name: 'Inserir equação' }));

    expect(onSubmit).toHaveBeenCalledWith({ latex: 'E = mc^2', label: 'eq-energia' });
  });

  it('não insere sem nenhuma expressão', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <EquationDialog open mode="insert" onClose={() => undefined} onSubmit={onSubmit} />,
    );

    await user.click(screen.getByRole('button', { name: 'Inserir equação' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Digite uma equação.');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('usa o texto do botão de edição e esconde o rótulo em equações no texto', () => {
    render(
      <EquationDialog
        open
        mode="edit"
        allowLabel={false}
        initialLatex="x^2"
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    expect(screen.getByRole('button', { name: 'Salvar equação' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Rótulo (opcional)')).not.toBeInTheDocument();
  });

  it('adiciona símbolos da paleta ao campo', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <EquationDialog
        open
        mode="insert"
        initialLatex="x"
        onClose={() => undefined}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Fração' }));
    await user.click(screen.getByRole('button', { name: 'Inserir equação' }));

    expect(onSubmit).toHaveBeenCalledWith({
      latex: 'x\\frac{}{}',
      label: null,
    });
  });

  it('mostra letras gregas e símbolos extras em "Mais símbolos"', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <EquationDialog open mode="insert" initialLatex="x" onClose={() => undefined} onSubmit={onSubmit} />,
    );

    await user.click(screen.getByRole('button', { name: 'Mais símbolos' }));
    await user.click(screen.getByRole('button', { name: 'alfa' }));
    await user.click(screen.getByRole('button', { name: 'Inserir equação' }));

    expect(onSubmit).toHaveBeenCalledWith({ latex: 'x\\alpha', label: null });
  });

  it('mostra o texto de apoio com espaços quando o campo está vazio', () => {
    render(<EquationDialog open mode="insert" onClose={() => undefined} onSubmit={() => undefined} />);

    expect(screen.getByText('Digite a equação')).toBeInTheDocument();
  });
});
