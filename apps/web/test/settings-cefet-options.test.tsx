import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { defaultSettings, type DocumentSettings, type ImageAsset, type Project } from '@editmytex/shared';
import { SettingsDialog } from '../src/dialogs/SettingsDialog';
import { ToastProvider } from '../src/ui';

const images: ImageAsset[] = [
  {
    id: 'logo1',
    projectId: 'p1',
    filename: 'logo-cefet.png',
    mimeType: 'image/png',
    defaultLabel: 'fig-logo-cefet',
    defaultCaption: '',
    size: 1200,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'img2',
    projectId: 'p1',
    filename: 'grafico.png',
    mimeType: 'image/png',
    defaultLabel: 'fig-grafico',
    defaultCaption: '',
    size: 900,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
];

function project(settings: DocumentSettings): Project {
  return {
    id: 'p1',
    title: 'Dissertação',
    template: settings.template,
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function renderDialog(settings: DocumentSettings, initialTab = 'informacoes') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SettingsDialog open project={project(settings)} chapters={[]} initialTab={initialTab} onClose={() => undefined} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('Configurações: orientação na capa, logotipo, quadros e citação numérica', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let saved: DocumentSettings | null = null;

  beforeEach(() => {
    saved = null;
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/settings') && init?.method === 'PUT') {
        saved = JSON.parse(String(init.body)) as DocumentSettings;
        return json({ project: project(saved) });
      }
      if (url.endsWith('/images') && (!init || !init.method || init.method === 'GET')) {
        return json({ images });
      }
      return json({});
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const save = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() => expect(saved).not.toBeNull());
    return saved!;
  };

  it('salva instituições do orientador e coorientador, orientação na capa e lista de quadros', async () => {
    const user = userEvent.setup();
    renderDialog(defaultSettings('dissertacao', 'Dissertação'));

    await user.type(screen.getByLabelText('Orientador', { exact: true }), 'Profa. Elizabeth Wanner');
    await user.type(screen.getByLabelText('Instituição do orientador'), 'CEFET-MG');
    await user.type(screen.getByLabelText('Coorientador', { exact: true }), 'Prof. Leandro Santos');
    await user.type(screen.getByLabelText('Instituição do coorientador'), 'CEFET-MG');

    await user.click(screen.getByRole('tab', { name: 'Elementos' }));
    const onCover = screen.getByRole('switch', { name: /Orientador e coorientador na capa/ });
    expect(onCover).not.toBeChecked();
    await user.click(onCover);
    const charts = screen.getByRole('switch', { name: /Lista de quadros/ });
    expect(charts).toBeChecked();
    await user.click(charts);

    const body = await save(user);
    expect(body.info).toMatchObject({
      advisor: 'Profa. Elizabeth Wanner',
      advisorInstitution: 'CEFET-MG',
      coAdvisor: 'Prof. Leandro Santos',
      coAdvisorInstitution: 'CEFET-MG',
    });
    expect(body.elements.advisorsOnCover).toBe(true);
    expect(body.elements.listOfCharts).toBe(false);
  });

  it('escolhe o logotipo entre as imagens do projeto e o remove', async () => {
    const user = userEvent.setup();
    renderDialog(defaultSettings('dissertacao', 'Dissertação'));

    expect(screen.getByText('Aparece no topo da capa.')).toBeInTheDocument();
    expect(screen.getByText('Sem logotipo')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Escolher imagem' }));
    await user.click(await screen.findByRole('option', { name: /logo-cefet\.png/ }));
    expect(screen.getByRole('img', { name: 'Logotipo: logo-cefet.png' })).toBeInTheDocument();

    const withLogo = await save(user);
    expect(withLogo.info.logoImageId).toBe('logo1');
  });

  it('remove o logotipo salvo', async () => {
    const user = userEvent.setup();
    const settings = defaultSettings('dissertacao', 'Dissertação');
    settings.info.logoImageId = 'logo1';
    renderDialog(settings);

    expect(await screen.findByRole('img', { name: 'Logotipo: logo-cefet.png' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remover logotipo' }));
    expect(screen.getByText('Sem logotipo')).toBeInTheDocument();
    const body = await save(user);
    expect(body.info.logoImageId).toBeNull();
  });

  it('salva o estilo ABNT numérico', async () => {
    const user = userEvent.setup();
    renderDialog(defaultSettings('dissertacao', 'Dissertação'), 'formatacao');
    await user.selectOptions(screen.getByLabelText('Estilo de citação'), 'abnt-numeric');
    const body = await save(user);
    expect(body.citationStyle).toBe('abnt-numeric');
  });

  it('abre e salva projeto antigo sem os campos novos, com os padrões', async () => {
    const user = userEvent.setup();
    const legacy = defaultSettings('dissertacao', 'Antigo') as unknown as Record<string, any>;
    delete legacy.info.advisorInstitution;
    delete legacy.info.coAdvisorInstitution;
    delete legacy.info.logoImageId;
    delete legacy.elements.advisorsOnCover;
    delete legacy.elements.listOfCharts;
    renderDialog(legacy as DocumentSettings);

    expect(screen.getByLabelText('Instituição do orientador')).toHaveValue('');
    const body = await save(user);
    expect(body.info.logoImageId).toBeNull();
    expect(body.info.advisorInstitution).toBe('');
    expect(body.elements.advisorsOnCover).toBe(false);
    expect(body.elements.listOfCharts).toBe(true);
  });
});
