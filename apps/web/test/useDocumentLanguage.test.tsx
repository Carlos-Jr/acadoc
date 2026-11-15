import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useDocumentLanguage } from '../src/writing/useDocumentLanguage';

const api = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../src/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/api/client')>();
  return {
    ...actual,
    projectsApi: { ...actual.projectsApi, get: api.get },
  };
});

function project(language: 'pt-BR' | 'en') {
  return { project: { id: 'p1', settings: { language } } };
}

beforeEach(() => {
  api.get.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useDocumentLanguage', () => {
  it('usa a prop quando informada, sem buscar o projeto', () => {
    const { result } = renderHook(() => useDocumentLanguage('p1', 'en'));
    expect(result.current).toBe('en');
    expect(api.get).not.toHaveBeenCalled();
  });

  it('busca o idioma nas configurações do projeto', async () => {
    api.get.mockResolvedValue(project('en'));
    const { result } = renderHook(() => useDocumentLanguage('p1'));

    expect(result.current).toBe('pt-BR');
    await waitFor(() => expect(result.current).toBe('en'));
    expect(api.get).toHaveBeenCalledWith('p1');
  });

  it('mantém português quando a busca falha', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useDocumentLanguage('p1'));

    await waitFor(() => expect(api.get).toHaveBeenCalled());
    expect(result.current).toBe('pt-BR');
  });
});
