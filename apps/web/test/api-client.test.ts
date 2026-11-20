import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  UNAUTHORIZED_EVENT,
  authApi,
  bibApi,
  chaptersApi,
  errorMessage,
  imageFileUrl,
  imagePreviewUrl,
  imagesApi,
  pdfUrl,
  projectsApi,
  usersApi,
} from '../src/api/client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('cliente da API', () => {
  it('faz login com cookie de sessão e corpo JSON', async () => {
    const user = {
      id: 'u1',
      username: 'ana',
      displayName: 'Ana',
      role: 'admin',
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ user }));

    await expect(authApi.login({ username: 'ana', password: 'segredo' })).resolves.toEqual({ user });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/auth/login');
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
    });
    expect(init?.headers).toMatchObject({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(init?.body).toBe(JSON.stringify({ username: 'ana', password: 'segredo' }));
  });

  it('converte erros da API em ApiError com mensagem amigável', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: 'duplicate_key', message: 'Já existe uma referência com essa chave.' }, 409),
    );

    await expect(
      bibApi.create('p1', { key: 'silva2024', type: 'article', fields: { title: 'T' } }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      code: 'duplicate_key',
      message: 'Já existe uma referência com essa chave.',
    });
  });

  it('usa mensagem padrão quando a resposta de erro não tem JSON', async () => {
    fetchMock.mockResolvedValueOnce(new Response('erro interno', { status: 500 }));

    const error = await authApi.me().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(errorMessage(error)).toBe('Não foi possível concluir a operação. Tente novamente.');
  });

  it('trata 204 sem corpo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(chaptersApi.remove('p1', 'c1')).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/projects/p1/chapters/c1');
    expect(init?.method).toBe('DELETE');
  });

  it('envia upload de imagem como FormData sem Content-Type manual', async () => {
    const image = {
      id: 'i1',
      projectId: 'p1',
      filename: 'a.png',
      mimeType: 'image/png',
      defaultLabel: 'fig-a',
      defaultCaption: 'A',
      size: 10,
      createdAt: '2024-01-01T00:00:00.000Z',
    };
    fetchMock.mockResolvedValueOnce(jsonResponse({ image }, 201));

    const file = new File(['conteudo'], 'a.png', { type: 'image/png' });
    await imagesApi.upload('p1', file);

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect((init?.body as FormData).get('file')).toBeInstanceOf(File);
  });

  it('devolve texto na exportação BibTeX', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('@article{a, title={T}}', {
        status: 200,
        headers: { 'content-type': 'text/x-bibtex' },
      }),
    );

    await expect(bibApi.exportBibtex('p1')).resolves.toBe('@article{a, title={T}}');
  });

  it('atualiza projeto e usuário com os verbos corretos', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ project: { id: 'p1' } }))
      .mockResolvedValueOnce(jsonResponse({ user: { id: 'u1' } }));

    await projectsApi.update('p1', { title: 'Novo título' });
    await usersApi.update('u1', { role: 'admin' });

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/projects/p1');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/users/u1');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH');
  });

  it('salva conteúdo pendente com keepalive', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    chaptersApi.saveKeepalive('p1', 'c1', { type: 'doc', content: [] });
    await Promise.resolve();

    const [, init] = fetchMock.mock.calls[0]!;
    expect(init?.method).toBe('PATCH');
    expect(init?.keepalive).toBe(true);
    expect(init?.credentials).toBe('include');
  });

  it('expõe URLs de arquivo e de PDF codificadas', () => {
    expect(imageFileUrl('p 1', 'i/1')).toBe('/api/projects/p%201/images/i%2F1/file');
    expect(imagePreviewUrl('p 1', 'i/1')).toBe('/api/projects/p%201/images/i%2F1/preview');
    expect(pdfUrl('p1', 'job 1')).toBe('/api/projects/p1/compile/job%201/pdf');
    expect(pdfUrl('p1', 'j1', true)).toBe('/api/projects/p1/compile/j1/pdf?download=1');
  });

  it('avisa a sessão expirada em 401, menos na tentativa de login', async () => {
    const listener = vi.fn();
    window.addEventListener(UNAUTHORIZED_EVENT, listener);

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'unauthorized' }, 401));
    await expect(projectsApi.list()).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'unauthorized' }, 401));
    await expect(authApi.login({ username: 'ana', password: 'errada' })).rejects.toMatchObject({
      status: 401,
    });
    expect(listener).toHaveBeenCalledTimes(1);

    window.removeEventListener(UNAUTHORIZED_EVENT, listener);
  });
});
