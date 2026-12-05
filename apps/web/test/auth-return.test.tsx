import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { User } from '@editmytex/shared';
import { AuthProvider } from '../src/app/AuthContext';
import { LoginPage } from '../src/app/LoginPage';
import { RequireAuth } from '../src/app/guards';
import { loginPathWithReturn, safeReturnPath } from '../src/app/returnPath';
import { useLogout } from '../src/api/hooks';
import { queryKeys } from '../src/api/keys';
import { useProjectData } from '../src/editor/projectStore';
import { useUiStore } from '../src/sidebar/uiStore';
import { ToastProvider } from '../src/ui';

const user: User = {
  id: 'u1',
  username: 'ana',
  displayName: 'Ana Silva',
  role: 'user',
  createdAt: '2024-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === '/api/auth/me') return jsonResponse({ error: 'unauthorized' }, 401);
    if (url === '/api/auth/login' && init?.method === 'POST') return jsonResponse({ user });
    return jsonResponse({});
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderLogin(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <ToastProvider>
          <AuthProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/projeto/:id" element={<div>Projeto aberto</div>} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('rota de retorno do login', () => {
  it('aceita apenas caminhos internos', () => {
    expect(safeReturnPath('/projeto/p1')).toBe('/projeto/p1');
    expect(safeReturnPath('/projeto/p1?aba=texto')).toBe('/projeto/p1?aba=texto');
    expect(safeReturnPath(null)).toBe('/');
    expect(safeReturnPath('https://exemplo.com')).toBe('/');
    expect(safeReturnPath('//exemplo.com')).toBe('/');
    expect(safeReturnPath('/login?voltar=/')).toBe('/');
  });

  it('monta o login com a rota atual e ignora a raiz e o próprio login', () => {
    expect(loginPathWithReturn('/projeto/p1', '')).toBe('/login?voltar=%2Fprojeto%2Fp1');
    expect(loginPathWithReturn('/projeto/p1', '?aba=texto')).toBe(
      '/login?voltar=%2Fprojeto%2Fp1%3Faba%3Dtexto',
    );
    expect(loginPathWithReturn('/', '')).toBe('/login');
    expect(loginPathWithReturn('/login', '')).toBe('/login');
  });

  it('depois de entrar volta para a rota guardada', async () => {
    const userEventSetup = userEvent.setup();
    renderLogin('/login?voltar=%2Fprojeto%2Fp1');

    await screen.findByRole('heading', { name: 'Entrar na sua conta' });
    await userEventSetup.type(screen.getByLabelText('Usuário'), 'ana');
    await userEventSetup.type(screen.getByLabelText('Senha'), 'segredo');
    await userEventSetup.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Projeto aberto')).toBeInTheDocument();
  });

  it('leva ao login com a rota atual quando a sessão expira', async () => {
    function LocationProbe() {
      const location = useLocation();
      return <output data-testid="rota">{`${location.pathname}${location.search}`}</output>;
    }

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/projeto/p1']}>
          <ToastProvider>
            <AuthProvider>
              <Routes>
                <Route
                  path="/login"
                  element={
                    <>
                      <LoginPage />
                      <LocationProbe />
                    </>
                  }
                />
                <Route
                  path="/projeto/:id"
                  element={
                    <RequireAuth>
                      <div>Editor</div>
                    </RequireAuth>
                  }
                />
              </Routes>
            </AuthProvider>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Entrar na sua conta' })).toBeInTheDocument();
    expect(screen.getByTestId('rota')).toHaveTextContent('/login?voltar=%2Fprojeto%2Fp1');
  });
});

function LogoutProbe() {
  const logout = useLogout();
  return (
    <button type="button" onClick={() => logout.mutate()}>
      Sair da conta
    </button>
  );
}

describe('sair da conta', () => {
  it('limpa os dados do projeto e as preferências de layout', async () => {
    const userEventSetup = userEvent.setup();
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url === '/api/auth/me') return jsonResponse({ user });
      if (url === '/api/auth/logout') return new Response(null, { status: 204 });
      return jsonResponse({});
    });
    useProjectData.setState({ projectId: 'p1', chapterId: 'c1' });
    useUiStore.setState({ panelWidth: 380, collapsed: true });

    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <AuthProvider>
            <LogoutProbe />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await userEventSetup.click(screen.getByRole('button', { name: 'Sair da conta' }));

    await waitFor(() => {
      expect(useProjectData.getState().projectId).toBeNull();
      expect(useUiStore.getState().panelWidth).toBe(300);
      expect(useUiStore.getState().collapsed).toBe(false);
      expect(client.getQueryData(queryKeys.me)).toBeUndefined();
    });
  });
});
