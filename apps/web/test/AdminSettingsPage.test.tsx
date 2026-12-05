import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import type { AdminSettings, User } from '@editmytex/shared';
import { AdminSettingsPage, SystemInfoPanel } from '../src/app/AdminSettingsPage';
import { formatDateTime } from '../src/lib/format';
import { AuthProvider } from '../src/app/AuthContext';
import { createQueryClient } from '../src/api/queryClient';
import { ToastProvider } from '../src/ui';
import { resetAssistantStatus } from '../src/assistant/status';

const ADMIN_USER: User = {
  id: 'u1',
  username: 'admin',
  displayName: 'Administrador',
  role: 'admin',
  createdAt: '2024-01-01T00:00:00.000Z',
};

function baseSettings(overrides: Partial<AdminSettings['assistant']> = {}): AdminSettings {
  return {
    assistant: {
      enabled: false,
      hasApiKey: true,
      apiKeyHint: 'sk-…a1b2',
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      visionModel: 'deepseek-flash',
      ratePerHour: 60,
      ...overrides,
    },
  };
}

interface MockOptions {
  settings?: AdminSettings;
  testResult?: { ok: boolean; message: string };
  testStatus?: number;
}

function installFetch(options: MockOptions = {}) {
  let settings = options.settings ?? baseSettings();
  const calls: Array<{ url: string; method: string; body: unknown }> = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    let body: unknown = undefined;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method, body });

    if (url.endsWith('/api/auth/me')) {
      return new Response(JSON.stringify({ user: ADMIN_USER }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.endsWith('/api/admin/settings') && method === 'GET') {
      return new Response(JSON.stringify({ settings }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.endsWith('/api/admin/settings') && method === 'PUT') {
      const request = body as { assistant?: Partial<AdminSettings['assistant']> & { apiKey?: string | null } };
      const assistant = request.assistant ?? {};
      settings = {
        assistant: {
          ...settings.assistant,
          ...assistant,
          hasApiKey: assistant.apiKey === null ? false : Boolean(assistant.apiKey) || settings.assistant.hasApiKey,
          apiKeyHint:
            assistant.apiKey === null
              ? null
              : assistant.apiKey
                ? `sk-…${assistant.apiKey.slice(-4)}`
                : settings.assistant.apiKeyHint,
        },
      };
      delete (settings.assistant as { apiKey?: string }).apiKey;
      return new Response(JSON.stringify({ settings }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.endsWith('/api/admin/settings/assistant/test')) {
      if (options.testStatus && options.testStatus >= 400) {
        return new Response(
          JSON.stringify({
            error: 'chave_invalida',
            message: 'A chave da API foi recusada. Verifique e tente novamente.',
          }),
          { status: options.testStatus, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify(
          options.testResult ?? { ok: true, message: 'Conexão com o Assistente funcionando.' },
        ),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/assistant/status')) {
      return new Response(JSON.stringify({ enabled: settings.assistant.enabled }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: 'not_found', message: 'Rota não simulada.' }), {
      status: 404,
      headers: { 'content-type': 'application/json' },
    });
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, calls };
}

function renderPage() {
  const client = createQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/configuracoes']}>
        <ToastProvider>
          <AuthProvider>
            <AdminSettingsPage />
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  resetAssistantStatus();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdminSettingsPage', () => {
  it('carrega as configurações e mostra a chave salva mascarada', async () => {
    installFetch();
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Configurações do sistema' })).toBeInTheDocument();
    expect(await screen.findByText(/Chave salva \(sk-…a1b2\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Modelo de texto')).toHaveValue('deepseek-flash');
    expect(screen.getByLabelText('Modelo de visão')).toHaveValue('deepseek-flash');
    expect(screen.getByRole('switch', { name: 'Ativado' })).toHaveAttribute('aria-checked', 'false');

    const nav = screen.getByRole('navigation', { name: 'Administração' });
    expect(within(nav).getByRole('link', { name: 'Usuários' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Configurações' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('salva as alterações, invalida o status e atualiza os botões sem recarregar', async () => {
    const user = userEvent.setup();
    const { calls } = installFetch();
    renderPage();

    await screen.findByText(/Chave salva/);
    await user.click(screen.getByRole('switch', { name: 'Ativado' }));

    const model = screen.getByLabelText('Modelo de texto');
    await user.clear(model);
    await user.type(model, 'deepseek-chat');

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(screen.getAllByText('Configurações salvas.').length).toBeGreaterThan(0);
    });
    const put = calls.find((call) => call.url.endsWith('/api/admin/settings') && call.method === 'PUT');
    expect(put?.body).toMatchObject({
      assistant: {
        enabled: true,
        model: 'deepseek-chat',
        visionModel: 'deepseek-flash',
        ratePerHour: 60,
      },
    });
    await waitFor(() => {
      expect(calls.some((call) => call.url.endsWith('/api/assistant/status'))).toBe(true);
    });
  });

  it('troca a chave da API pelo campo de senha', async () => {
    const user = userEvent.setup();
    const { calls } = installFetch();
    renderPage();

    await screen.findByText(/Chave salva/);
    await user.click(screen.getByRole('button', { name: 'Trocar chave' }));

    const keyField = screen.getByLabelText('Nova chave da API');
    expect(keyField).toHaveAttribute('type', 'password');
    await user.type(keyField, 'sk-teste-9876');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      expect(screen.getAllByText('Configurações salvas.').length).toBeGreaterThan(0);
    });
    const put = calls.find((call) => call.url.endsWith('/api/admin/settings') && call.method === 'PUT');
    expect((put?.body as { assistant: { apiKey?: string } }).assistant.apiKey).toBe('sk-teste-9876');
    expect(await screen.findByText(/Chave salva \(sk-…9876\)/)).toBeInTheDocument();
  });

  it('remove a chave da API', async () => {
    const user = userEvent.setup();
    const { calls } = installFetch();
    renderPage();

    await screen.findByText(/Chave salva/);
    await user.click(screen.getByRole('button', { name: 'Remover chave' }));

    await waitFor(() => {
      expect(screen.getAllByText('Chave da API removida.').length).toBeGreaterThan(0);
    });
    const put = calls.find((call) => call.url.endsWith('/api/admin/settings') && call.method === 'PUT');
    expect(put?.body).toEqual({ assistant: { apiKey: null } });
    expect(await screen.findByLabelText('Chave da API')).toBeInTheDocument();
  });

  it('testa a conexão e mostra o resultado em verde', async () => {
    const user = userEvent.setup();
    installFetch({ testResult: { ok: true, message: 'Conexão com o Assistente funcionando.' } });
    renderPage();

    await screen.findByText(/Chave salva/);
    await user.click(screen.getByRole('button', { name: 'Testar conexão' }));

    const result = await screen.findByText('Conexão com o Assistente funcionando.');
    expect(result).toHaveClass('admin-feedback--ok');
  });

  it('mostra o erro de conexão em vermelho', async () => {
    const user = userEvent.setup();
    installFetch({ testStatus: 502 });
    renderPage();

    await screen.findByText(/Chave salva/);
    await user.click(screen.getByRole('button', { name: 'Testar conexão' }));

    const result = await screen.findByText(/A chave da API foi recusada/);
    expect(result).toHaveClass('admin-feedback--error');
  });

  it('valida o limite por hora antes de salvar', async () => {
    const user = userEvent.setup();
    const { calls } = installFetch();
    renderPage();

    await screen.findByText(/Chave salva/);
    const rate = screen.getByLabelText('Limite por usuário por hora');
    await user.clear(rate);
    await user.type(rate, '0');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Informe um limite de solicitações por hora maior que zero.',
    );
    expect(
      calls.some((call) => call.url.endsWith('/api/admin/settings') && call.method === 'PUT'),
    ).toBe(false);
  });
});

describe('Sobre o editMytex', () => {
  it('mostra a versão, o commit e a data/hora da última atualização', () => {
    const builtAt = '2026-11-20T18:38:47.000Z';
    render(<SystemInfoPanel build={{ release: '0.1.0', commit: 'a90f0fc', builtAt }} />);
    const panel = screen.getByRole('region', { name: 'Sobre o editMytex' });
    expect(within(panel).getByText('Versão atual')).toBeInTheDocument();
    expect(within(panel).getByText('0.1.0')).toBeInTheDocument();
    expect(within(panel).getByText('a90f0fc')).toBeInTheDocument();
    expect(within(panel).getByText('Última atualização')).toBeInTheDocument();
    expect(within(panel).getByText(formatDateTime(builtAt))).toBeInTheDocument();
  });

  it('fora de um build indica a versão de desenvolvimento', () => {
    render(<SystemInfoPanel build={{ release: '0.1.0', commit: null, builtAt: null }} />);
    expect(screen.getByText('0.1.0 (desenvolvimento)')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
