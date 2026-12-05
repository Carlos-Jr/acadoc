import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  defaultSettings,
  type ChapterSummary,
  type DocumentSettings,
  type Project,
} from '@editmytex/shared';
import { SettingsDialog } from '../src/dialogs/SettingsDialog';
import { ToastProvider } from '../src/ui';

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
];

function buildProject(
  template: Project['template'] = 'tcc',
  patch: Partial<DocumentSettings> = {},
): Project {
  const settings = { ...defaultSettings(template, 'Meu trabalho'), ...patch };
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template,
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

function renderDialog(
  initialTab: string,
  template: Project['template'] = 'tcc',
  patch: Partial<DocumentSettings> = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SettingsDialog
          open
          project={buildProject(template, patch)}
          chapters={chapters}
          initialTab={initialTab}
          onClose={() => undefined}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function panel(): HTMLElement {
  const element = document.querySelector<HTMLElement>('.settings-panel');
  if (!element) throw new Error('A aba não foi renderizada.');
  return element;
}

/** Abre a dica do ícone: a explicação só aparece a pedido do usuário. */
async function openTip(label: string): Promise<string> {
  const user = userEvent.setup();
  const button = screen.getByRole('button', { name: label });
  await user.hover(button);
  const tip = await screen.findByRole('tooltip');
  return tip.textContent ?? '';
}

describe('Configurações: nada de texto explicativo fixo', () => {
  it('a aba Formatação não tem caixas de explicação', () => {
    renderDialog('formatacao');
    const body = panel();

    expect(body.querySelector('.settings-note')).toBeNull();
    expect(body.textContent).not.toContain(
      'Essas opções valem para todo o documento e são aplicadas na geração do PDF.',
    );
    expect(body.textContent).not.toContain('O tema escolhe as cores do realce');
    // O exemplo da citação é um dado ao vivo, não uma explicação: continua.
    expect(body.textContent).toContain('No texto:');
  });

  it('a explicação dos blocos de código fica no InfoTip do título', async () => {
    renderDialog('formatacao');

    expect(panel().querySelector('.settings-section__title')?.textContent).toBe(
      'Blocos de código',
    );
    const tip = await openTip('Sobre os blocos de código');
    expect(tip).toContain('fundo claro');
    expect(tip).toContain('preto e branco');
  });

  it('a aba Modelo não repete o texto sobre capa e sumário', () => {
    renderDialog('modelo');
    expect(panel().querySelector('.settings-note')).toBeNull();
    expect(panel().textContent).not.toContain('A troca de modelo não apaga o conteúdo');
  });

  it('a aba Elementos pré-textuais começa pelos campos', () => {
    renderDialog('pretextuais');
    expect(panel().querySelector('.settings-note')).toBeNull();
    expect(panel().textContent).not.toContain(
      'Estes elementos só aparecem no PDF quando preenchidos',
    );
  });

  it('a aba Arquivos não traz instruções fixas de arrastar', () => {
    renderDialog('arquivos');
    expect(panel().querySelector('.settings-note')).toBeNull();
    expect(panel().textContent).not.toContain('Arraste para mudar a ordem dos capítulos');
  });

  it('a aba Rodapé não traz a explicação fixa', () => {
    renderDialog('rodape');
    expect(panel().querySelector('.settings-note')).toBeNull();
    expect(panel().textContent).not.toContain('O rodapé vale somente para as páginas textuais');
    expect(screen.getByTestId('footer-preview')).toBeInTheDocument();
  });

  it('mantém o aviso do leiaute que não aceita rodapé', () => {
    renderDialog('rodape', 'artigo', { articleLayout: 'sbc' });
    expect(
      screen.getByText(/Este leiaute segue o padrão da publicação e não permite configurar o rodapé/),
    ).toBeInTheDocument();
  });

  it('a ordem dos autores vira InfoTip ao lado do título da lista', async () => {
    renderDialog('informacoes');

    expect(panel().querySelector('.authors-editor__hint')).toBeNull();
    const tip = await openTip('Sobre a lista de autores');
    expect(tip).toBe('A ordem desta lista é a ordem que aparece no PDF.');
  });

  it('mantém o aviso de pendências do modelo', () => {
    renderDialog('informacoes');
    expect(screen.getByText(/Preencha: /)).toBeInTheDocument();
  });
});

describe('InfoTip das configurações', () => {
  it('mostra a explicação no foco por teclado', async () => {
    renderDialog('formatacao');

    const button = screen.getByRole('button', { name: 'Sobre os blocos de código' });
    act(() => button.focus());

    const tip = await screen.findByRole('tooltip');
    expect(tip.textContent).toContain('fundo claro');
  });
});
