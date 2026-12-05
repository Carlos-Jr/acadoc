/**
 * Bibliografia: consulta de DOI (Crossref no servidor) e PDF anexado
 * (leitura ao lado do editor).
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BibEntry, BibEntryInput } from '@editmytex/shared';
import { request } from './client';
import { queryKeys } from './keys';

const encode = encodeURIComponent;

export const bibliographyApi = {
  lookupDoi: (projectId: string, doi: string) =>
    request<{ entry: BibEntryInput }>(`/projects/${encode(projectId)}/bib/doi`, {
      method: 'POST',
      json: { doi },
    }),
  uploadAttachment: (projectId: string, entryId: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ entry: BibEntry }>(
      `/projects/${encode(projectId)}/bib/${encode(entryId)}/attachment`,
      { method: 'PUT', form },
    );
  },
  removeAttachment: (projectId: string, entryId: string) =>
    request<{ entry: BibEntry }>(
      `/projects/${encode(projectId)}/bib/${encode(entryId)}/attachment`,
      { method: 'DELETE' },
    ),
};

/** Endereço do PDF anexado (exibido no leitor de referência). */
export function bibAttachmentUrl(projectId: string, entryId: string): string {
  return `/api/projects/${encode(projectId)}/bib/${encode(entryId)}/attachment`;
}

/** Consulta um DOI sem salvar; devolve a referência proposta. */
export function useLookupDoi(projectId: string) {
  return useMutation({
    mutationFn: (doi: string) =>
      bibliographyApi.lookupDoi(projectId, doi).then((result) => result.entry),
  });
}

export function useUploadBibAttachment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ entryId, file }: { entryId: string; file: File }) =>
      bibliographyApi.uploadAttachment(projectId, entryId, file).then((result) => result.entry),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}

export function useRemoveBibAttachment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) =>
      bibliographyApi.removeAttachment(projectId, entryId).then((result) => result.entry),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}
