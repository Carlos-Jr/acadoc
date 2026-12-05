import { useMemo, useState } from 'react';
import type { Comment } from '@editmytex/shared';
import { Check, MessageSquare, Reply, RotateCcw, Trash2 } from 'lucide-react';
import { errorMessage } from '../api/client';
import { useComments, useDeleteComment, useReplyComment, useUpdateComment } from '../api/comments';
import { PanelLoading } from './PanelLoading';
import { formatRelativeDate } from '../lib/format';
import { Button, IconButton, useToast } from '../ui';
import { requestScrollTo } from './events';
import { PanelSegmented } from './PanelControls';
import { t } from '@editmytex/shared';

export interface CommentsPanelProps {
  projectId: string;
  chapterId: string | null;
  /** Comentários do projeto inteiro; o painel filtra pelo capítulo aberto. */
  comments: Comment[];
  currentUserId: string | null;
  /** Dono do projeto pode excluir qualquer comentário. */
  canModerate: boolean;
}

type CommentFilter = 'open' | 'resolved';

const FILTER_OPTIONS: Array<{ value: CommentFilter; label: string }> = [
  { value: 'open', label: t('Abertos') },
  { value: 'resolved', label: t('Resolvidos') },
];

/** Comentários do capítulo: responder, resolver/reabrir e navegar até o trecho. */
export function CommentsPanel({
  projectId,
  chapterId,
  comments,
  currentUserId,
  canModerate,
}: CommentsPanelProps) {
  const replyComment = useReplyComment(projectId);
  const updateComment = useUpdateComment(projectId);
  const deleteComment = useDeleteComment(projectId);
  // Mesma consulta da página do editor (compartilhada pelo cache).
  const loading = useComments(projectId).isLoading;
  const toast = useToast();

  const [filter, setFilter] = useState<CommentFilter>('open');
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});

  const chapterComments = useMemo(
    () => comments.filter((comment) => comment.chapterId === chapterId),
    [comments, chapterId],
  );

  const openCount = chapterComments.filter((comment) => !comment.resolved).length;

  const visible = useMemo(
    () =>
      chapterComments
        .filter((comment) => (filter === 'open' ? !comment.resolved : comment.resolved))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [chapterComments, filter],
  );

  const sendReply = (comment: Comment) => {
    const body = (replyDraft[comment.id] ?? '').trim();
    if (!body) return;
    replyComment.mutate(
      { commentId: comment.id, body },
      {
        onSuccess: () => {
          setReplyDraft((current) => ({ ...current, [comment.id]: '' }));
          toast.push(t('Resposta enviada.'));
        },
        onError: (error) => toast.push(errorMessage(error), 'error'),
      },
    );
  };

  const toggleResolved = (comment: Comment) => {
    updateComment.mutate(
      { commentId: comment.id, body: { resolved: !comment.resolved } },
      {
        onSuccess: () =>
          toast.push(comment.resolved ? t('Comentário reaberto.') : t('Comentário resolvido.')),
        onError: (error) => toast.push(errorMessage(error), 'error'),
      },
    );
  };

  const remove = (comment: Comment) => {
    deleteComment.mutate(comment.id, {
      onSuccess: () => toast.push(t('Comentário excluído.')),
      onError: (error) => toast.push(errorMessage(error), 'error'),
    });
  };

  return (
    <>
      <div className="panel-toolbar panel-toolbar--compact">
        <PanelSegmented
          label={t('Filtrar comentários')}
          options={FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
        />
        <span className="panel-toolbar__title">
          {openCount === 1 ? t('1 aberto') : t('{openCount} abertos', { openCount })}
        </span>
      </div>

      {!chapterId ? (
        <p className="panel-empty">{t('Abra um capítulo para ver os comentários.')}</p>
      ) : loading && comments.length === 0 ? (
        <PanelLoading label={t('Carregando comentários…')} />
      ) : visible.length === 0 ? (
        <p className="panel-empty">
          <MessageSquare size={16} aria-hidden="true" />
          {filter === 'open'
            ? t('Nenhum comentário aberto neste capítulo.')
            : t('Nenhum comentário resolvido neste capítulo.')}
        </p>
      ) : (
        <ul className="panel-list comment-list" aria-label={t('Comentários do capítulo')}>
          {visible.map((comment) => {
            const canDelete = canModerate || comment.authorId === currentUserId;
            return (
              <li key={comment.id} className="comment-item">
                <div className="comment-item__header">
                  <span className="comment-item__author">{comment.authorName}</span>
                  <span className="comment-item__date">{formatRelativeDate(comment.createdAt)}</span>
                </div>

                <button
                  type="button"
                  className="comment-item__quote"
                  title={comment.anchor.quote}
                  onClick={() =>
                    requestScrollTo({
                      quote: comment.anchor.quote,
                      prefix: comment.anchor.prefix,
                      suffix: comment.anchor.suffix,
                      commentId: comment.id,
                    })
                  }
                >
                  “{comment.anchor.quote}”
                </button>

                <p className="comment-item__body">{comment.body}</p>

                {comment.replies.length > 0 ? (
                  <ul className="comment-replies" aria-label={t('Respostas')}>
                    {comment.replies.map((reply) => (
                      <li key={reply.id} className="comment-reply">
                        <span className="comment-reply__author">{reply.authorName}</span>
                        <span className="comment-reply__body">{reply.body}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="comment-item__reply">
                  <textarea
                    className="comment-item__input"
                    rows={2}
                    aria-label={t('Responder a {authorName}', { authorName: comment.authorName })}
                    placeholder={t('Responder…')}
                    value={replyDraft[comment.id] ?? ''}
                    onChange={(event) =>
                      setReplyDraft((current) => ({
                        ...current,
                        [comment.id]: event.target.value,
                      }))
                    }
                  />
                  <IconButton
                    label={t('Enviar resposta')}
                    size="sm"
                    variant="soft"
                    disabled={!(replyDraft[comment.id] ?? '').trim()}
                    onClick={() => sendReply(comment)}
                  >
                    <Reply size={15} />
                  </IconButton>
                </div>

                <div className="comment-item__actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    iconLeft={comment.resolved ? <RotateCcw size={14} /> : <Check size={14} />}
                    onClick={() => toggleResolved(comment)}
                  >
                    {comment.resolved ? t('Reabrir') : t('Resolver')}
                  </Button>
                  {canDelete ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      iconLeft={<Trash2 size={14} />}
                      onClick={() => remove(comment)}
                    >
                      {t('Excluir')}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
