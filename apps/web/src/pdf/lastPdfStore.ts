/**
 * Último PDF gerado nesta sessão, por projeto.
 *
 * O servidor guarda os PDFs dos builds; aqui fica apenas o lembrete de qual foi
 * o último gerado a partir desta aba, para o menu do cabeçalho oferecer
 * "Baixar último PDF" sem recompilar. O armazenamento é o `sessionStorage`:
 * recarregar a página mantém o atalho, fechar a aba o descarta.
 */
import { create } from 'zustand';
import type { CompileMode } from '@editmytex/shared';

export interface LastPdf {
  jobId: string;
  createdAt: string;
  /** 'full' = PDF completo; 'draft' = PDF rápido (rascunho). */
  mode: CompileMode;
}

const STORAGE_KEY = 'editmytex.pdf.v1';

type LastPdfByProject = Record<string, LastPdf>;

function load(): LastPdfByProject {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return {};
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return {};
    const result: LastPdfByProject = {};
    for (const [projectId, value] of Object.entries(data as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const entry = value as { jobId?: unknown; createdAt?: unknown; mode?: unknown };
      if (typeof entry.jobId !== 'string' || !entry.jobId) continue;
      result[projectId] = {
        jobId: entry.jobId,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : '',
        // Lembretes gravados antes do modo existir eram sempre completos.
        mode: entry.mode === 'draft' ? 'draft' : 'full',
      };
    }
    return result;
  } catch {
    return {};
  }
}

function save(value: LastPdfByProject): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Sem armazenamento: o lembrete vale só enquanto a página estiver aberta.
  }
}

export interface LastPdfState {
  byProject: LastPdfByProject;
  remember: (projectId: string, pdf: LastPdf) => void;
  forget: (projectId: string) => void;
  reset: () => void;
}

export const useLastPdfStore = create<LastPdfState>((set, get) => ({
  byProject: load(),
  remember: (projectId, pdf) => {
    const current = get().byProject[projectId];
    // O atalho "Baixar último PDF" é sempre do PDF completo: gerar um rascunho
    // depois não o apaga. Sem nenhum completo na sessão, o rascunho fica
    // guardado com o seu modo (e o atalho simplesmente não aparece).
    if (pdf.mode === 'draft' && current?.mode === 'full') return;

    const byProject = { ...get().byProject, [projectId]: pdf };
    set({ byProject });
    save(byProject);
  },
  forget: (projectId) => {
    const byProject = { ...get().byProject };
    delete byProject[projectId];
    set({ byProject });
    save(byProject);
  },
  reset: () => {
    set({ byProject: {} });
    save({});
  },
}));

/**
 * Último PDF COMPLETO do projeto, ou `null` quando ainda não houve nenhum
 * nesta sessão. O rascunho fica guardado no store, mas não alimenta o atalho
 * "Baixar último PDF": ele tem os próprios botões no diálogo de geração.
 */
export function useLastPdf(projectId: string | undefined): LastPdf | null {
  return useLastPdfStore((state) => {
    const last = projectId ? state.byProject[projectId] : null;
    return last?.mode === 'full' ? last : null;
  });
}

/** Registra o PDF recém-gerado (chamado quando a compilação termina bem). */
export function rememberPdf(projectId: string, pdf: LastPdf): void {
  useLastPdfStore.getState().remember(projectId, pdf);
}
