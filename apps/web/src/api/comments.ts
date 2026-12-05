/**
 * Comentários de revisão do projeto (orientador e coautores).
 *
 * A lista pode ser filtrada por capítulo (`chapterId`) ou trazer o projeto
 * inteiro (usado no contador do trilho).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Comment, TextAnchor } from '@editmytex/shared';
import { request } from './client';
import { queryKeys } from './keys';

const encode = encodeURIComponent;

export const commentsApi = {
  list: (projectId: string, chapterId?: string | null) => {
    const query = chapterId ? `?chapterId=${encode(chapterId)}` : '';
    return request<{ comments: Comment[] }>(
      `/projects/${encode(projectId)}/comments${query}`,
    );
  },
  create: (projectId: string, body: { chapterId: string; anchor: TextAnchor; body: string }) =>
    request<{ comment: Comment }>(`/projects/${encode(projectId)}/comments`, {
      method: 'POST',
      json: body,
    }),
  reply: (projectId: string, commentId: string, body: string) =>
    request<{ comment: Comment }>(
      `/projects/${encode(projectId)}/comments/${encode(commentId)}/replies`,
      { method: 'POST', json: { body } },
    ),
  update: (projectId: string, commentId: string, body: { resolved?: boolean; body?: string }) =>
    request<{ comment: Comment }>(
      `/projects/${encode(projectId)}/comments/${encode(commentId)}`,
      { method: 'PATCH', json: body },
    ),
  remove: (projectId: string, commentId: string) =>
    request<void>(`/projects/${encode(projectId)}/comments/${encode(commentId)}`, {
      method: 'DELETE',
    }),
};

export function useComments(projectId: string | undefined, chapterId?: string | null) {
  return useQuery({
    queryKey: [...queryKeys.comments(projectId ?? ''), chapterId ?? 'all'] as const,
    queryFn: () =>
      commentsApi.list(projectId ?? '', chapterId ?? null).then((result) => result.comments),
    enabled: Boolean(projectId),
  });
}

export function useCreateComment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { chapterId: string; anchor: TextAnchor; body: string }) =>
      commentsApi.create(projectId, body).then((result) => result.comment),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.comments(projectId) }),
  });
}

export function useReplyComment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, body }: { commentId: string; body: string }) =>
      commentsApi.reply(projectId, commentId, body).then((result) => result.comment),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.comments(projectId) }),
  });
}

export function useUpdateComment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      commentId,
      body,
    }: {
      commentId: string;
      body: { resolved?: boolean; body?: string };
    }) => commentsApi.update(projectId, commentId, body).then((result) => result.comment),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.comments(projectId) }),
  });
}

export function useDeleteComment(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (commentId: string) => commentsApi.remove(projectId, commentId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.comments(projectId) }),
  });
}
