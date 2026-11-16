import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog, InfoTip } from '../src/ui';
import { SidebarPanel } from '../src/sidebar/SidebarPanel';

describe('dica ao lado do título', () => {
  it('mostra a explicação ao passar o mouse e esconde ao sair', async () => {
    const user = userEvent.setup();
    render(<InfoTip>Imagens, referências e siglas do projeto.</InfoTip>);

    const button = screen.getByRole('button', { name: 'Mais informações' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    await user.hover(button);
    const tip = await screen.findByRole('tooltip');
    expect(tip).toHaveTextContent('Imagens, referências e siglas do projeto.');
    expect(button).toHaveAttribute('aria-describedby', tip.id);

    await user.unhover(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(button).not.toHaveAttribute('aria-describedby');
  });

  it('abre ao receber foco pelo teclado e fecha com Escape', async () => {
    const user = userEvent.setup();
    render(<InfoTip label="Sobre o painel">Explicação curta.</InfoTip>);

    await user.tab();
    const button = screen.getByRole('button', { name: 'Sobre o painel' });
    expect(button).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Explicação curta.');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});

describe('diálogo com dica no título', () => {
  it('não mostra linha de descrição e leva a explicação para a dica', async () => {
    const user = userEvent.setup();
    render(
      <Dialog
        open
        onClose={() => undefined}
        title="Nomear ponto"
        info="Pontos nomeados nunca são removidos automaticamente."
      >
        <p>Conteúdo</p>
      </Dialog>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Nomear ponto' });
    expect(dialog).not.toHaveAttribute('aria-describedby');
    expect(document.querySelector('.dialog__description')).toBeNull();
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Sobre Nomear ponto' });
    await user.hover(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Pontos nomeados nunca são removidos automaticamente.',
    );
  });
});

describe('painel com dica no título', () => {
  it('mostra a explicação do painel em uma dica, sem texto fixo sob o título', async () => {
    const user = userEvent.setup();
    render(
      <SidebarPanel title="Verificar documento" info="Conferimos rótulos, citações e figuras.">
        <p>Conteúdo</p>
      </SidebarPanel>,
    );

    expect(screen.queryByText('Conferimos rótulos, citações e figuras.')).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Sobre Verificar documento' });
    await user.hover(button);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Conferimos rótulos, citações e figuras.',
    );
  });
});
