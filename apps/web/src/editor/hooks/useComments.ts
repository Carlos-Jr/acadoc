import type { Comment } from '@editmytex/shared';

/**
 * Comentários de revisão do capítulo aberto.
 *
 * Usa o cliente compartilhado (`src/api/comments.ts`) para que o painel de
 * revisão e o destaque no texto enxerguem a mesma lista: criar, responder ou
 * resolver um comentário atualiza os dois lugares de uma vez.
 */
export { useComments, useCreateComment, useReplyComment, useUpdateComment, useDeleteComment } from '../../api/comments';

/** Comentários abertos (os resolvidos não são destacados no texto). */
export function openComments(comments: Comment[] | undefined): Comment[] {
  return (comments ?? []).filter((comment) => !comment.resolved);
}
