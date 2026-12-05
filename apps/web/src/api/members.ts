/**
 * Membros do projeto (compartilhamento com orientador e coautores).
 * Somente o dono gerencia a lista.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectMember, ProjectRole } from '@editmytex/shared';
import { request } from './client';
import { queryKeys } from './keys';

const encode = encodeURIComponent;

/** Papéis que podem ser atribuídos pela interface de compartilhamento. */
export type ShareRole = Extract<ProjectRole, 'editor' | 'reviewer'>;

export const membersApi = {
  list: (projectId: string) =>
    request<{ members: ProjectMember[] }>(`/projects/${encode(projectId)}/members`),
  add: (projectId: string, body: { username: string; role: ShareRole }) =>
    request<{ member: ProjectMember }>(`/projects/${encode(projectId)}/members`, {
      method: 'POST',
      json: body,
    }),
  updateRole: (projectId: string, userId: string, role: ShareRole) =>
    request<{ member: ProjectMember }>(
      `/projects/${encode(projectId)}/members/${encode(userId)}`,
      { method: 'PATCH', json: { role } },
    ),
  remove: (projectId: string, userId: string) =>
    request<void>(`/projects/${encode(projectId)}/members/${encode(userId)}`, {
      method: 'DELETE',
    }),
};

export function useMembers(projectId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: queryKeys.members(projectId ?? ''),
    queryFn: () => membersApi.list(projectId ?? '').then((result) => result.members),
    enabled: Boolean(projectId) && enabled,
  });
}

export function useAddMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { username: string; role: ShareRole }) =>
      membersApi.add(projectId, body).then((result) => result.member),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
  });
}

export function useUpdateMemberRole(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: ShareRole }) =>
      membersApi.updateRole(projectId, userId, role).then((result) => result.member),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
  });
}

export function useRemoveMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => membersApi.remove(projectId, userId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.members(projectId) }),
  });
}
