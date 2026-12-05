/**
 * Siglas do projeto (lista de abreviaturas e siglas do PDF).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Acronym } from '@editmytex/shared';
import { request } from './client';
import { queryKeys } from './keys';

const encode = encodeURIComponent;

export const acronymsApi = {
  list: (projectId: string) =>
    request<{ acronyms: Acronym[] }>(`/projects/${encode(projectId)}/acronyms`),
  create: (projectId: string, body: { key: string; long: string }) =>
    request<{ acronym: Acronym }>(`/projects/${encode(projectId)}/acronyms`, {
      method: 'POST',
      json: body,
    }),
  update: (projectId: string, acronymId: string, body: { key?: string; long?: string }) =>
    request<{ acronym: Acronym }>(
      `/projects/${encode(projectId)}/acronyms/${encode(acronymId)}`,
      { method: 'PATCH', json: body },
    ),
  remove: (projectId: string, acronymId: string) =>
    request<void>(`/projects/${encode(projectId)}/acronyms/${encode(acronymId)}`, {
      method: 'DELETE',
    }),
};

export function useAcronyms(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.acronyms(projectId ?? ''),
    queryFn: () => acronymsApi.list(projectId ?? '').then((result) => result.acronyms),
    enabled: Boolean(projectId),
  });
}

export function useCreateAcronym(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { key: string; long: string }) =>
      acronymsApi.create(projectId, body).then((result) => result.acronym),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.acronyms(projectId) }),
  });
}

export function useUpdateAcronym(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { key?: string; long?: string } }) =>
      acronymsApi.update(projectId, id, body).then((result) => result.acronym),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.acronyms(projectId) }),
  });
}

export function useDeleteAcronym(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acronymsApi.remove(projectId, id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.acronyms(projectId) }),
  });
}
