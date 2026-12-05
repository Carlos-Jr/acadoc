import { beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useLastPdf, useLastPdfStore } from '../src/pdf/lastPdfStore';

describe('último PDF da sessão', () => {
  beforeEach(() => {
    useLastPdfStore.getState().reset();
  });

  it('guarda um PDF por projeto e descarta ao esquecer', () => {
    const store = useLastPdfStore.getState();
    store.remember('p1', { jobId: 'j1', createdAt: '2026-01-01T10:00:00.000Z', mode: 'full' });
    store.remember('p2', { jobId: 'j2', createdAt: '2026-01-01T11:00:00.000Z', mode: 'full' });

    expect(useLastPdfStore.getState().byProject.p1?.jobId).toBe('j1');
    expect(useLastPdfStore.getState().byProject.p2?.jobId).toBe('j2');

    useLastPdfStore.getState().forget('p1');
    expect(useLastPdfStore.getState().byProject.p1).toBeUndefined();
    expect(useLastPdfStore.getState().byProject.p2?.jobId).toBe('j2');
  });

  it('lembra o último PDF só até fechar a aba (sessionStorage)', () => {
    useLastPdfStore.getState().remember('p1', {
      jobId: 'j7',
      createdAt: '2026-02-02T08:00:00.000Z',
      mode: 'full',
    });

    const stored = window.sessionStorage.getItem('editmytex.pdf.v1');
    expect(stored).toContain('j7');
    expect(stored).toContain('"mode":"full"');
    expect(window.localStorage.getItem('editmytex.pdf.v1')).toBeNull();
  });

  it('oferece o atalho só para o último PDF completo', () => {
    useLastPdfStore.getState().remember('p1', {
      jobId: 'completo',
      createdAt: '2026-01-01T10:00:00.000Z',
      mode: 'full',
    });
    const { result, rerender } = renderHook(({ projectId }) => useLastPdf(projectId), {
      initialProps: { projectId: 'p1' },
    });
    expect(result.current?.jobId).toBe('completo');

    // O rascunho não substitui o atalho do PDF completo.
    useLastPdfStore.getState().remember('p1', {
      jobId: 'rascunho',
      createdAt: '2026-01-01T11:00:00.000Z',
      mode: 'draft',
    });
    rerender({ projectId: 'p1' });
    expect(result.current?.jobId).toBe('completo');
    expect(useLastPdfStore.getState().byProject.p1?.mode).toBe('full');

    // Sem nenhum completo na sessão, o atalho não aparece.
    useLastPdfStore.getState().reset();
    useLastPdfStore.getState().remember('p1', {
      jobId: 'so-rascunho',
      createdAt: '2026-01-01T12:00:00.000Z',
      mode: 'draft',
    });
    rerender({ projectId: 'p1' });
    expect(result.current).toBeNull();
  });
});
