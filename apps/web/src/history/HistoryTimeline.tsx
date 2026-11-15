/**
 * Linha do tempo do projeto: painel à direita com os pontos salvos, agrupados
 * por dia. Abre pelo evento `acadoc:open-history` ou por Ctrl+Alt+H.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Bookmark,
  Clock3,
  FileDown,
  History,
  LogOut,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { CommitTrigger, ProjectCommit } from '@acadoc/shared';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { IconButton } from '../ui/IconButton';
import { Spinner } from '../ui/Spinner';
import { TextField } from '../ui/TextField';
import {
  commitSummary,
  formatCommitTime,
  formatTotalWords,
  groupCommitsByDay,
  hasCollaborators,
  TRIGGER_LABELS,
} from './summary';

const TRIGGER_ICONS: Record<CommitTrigger, typeof Clock3> = {
  idle: Clock3,
  switch: ArrowLeftRight,
  leave: LogOut,
  compile: FileDown,
  manual: Bookmark,
  restore: RotateCcw,
  auto: Sparkles,
};

export interface HistoryTimelineProps {
  commits: ProjectCommit[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  hasNextPage: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  selectedCommitId: string | null;
  onSelect: (commitId: string) => void;
  onClose: () => void;
  canEdit: boolean;
  onSavePoint: (label?: string) => void;
  saving: boolean;
}

export function HistoryTimeline({
  commits,
  loading,
  error,
  onRetry,
  hasNextPage,
  loadingMore,
  onLoadMore,
  selectedCommitId,
  onSelect,
  onClose,
  canEdit,
  onSavePoint,
  saving,
}: HistoryTimelineProps) {
  const [onlyNamed, setOnlyNamed] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [label, setLabel] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const closeSaveDialog = useCallback(() => setSaveOpen(false), []);

  const visible = onlyNamed ? commits.filter((commit) => Boolean(commit.label)) : commits;
  const groups = useMemo(() => groupCommitsByDay(visible), [visible]);
  const showAuthor = useMemo(() => hasCollaborators(commits), [commits]);
  const namedCount = useMemo(
    () => commits.filter((commit) => Boolean(commit.label)).length,
    [commits],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saveOpen) return;
      // Um diálogo aberto (restaurar, nomear…) controla o próprio Esc.
      if (document.querySelector('[role="dialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, saveOpen]);

  // Rolagem infinita: o próximo bloco de pontos é pedido ao chegar perto do fim.
  useEffect(() => {
    if (!hasNextPage || loadingMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onLoadMore();
      },
      { root: listRef.current, rootMargin: '160px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, loadingMore, onLoadMore]);

  const submitSave = () => {
    onSavePoint(label.trim() || undefined);
    setLabel('');
    setSaveOpen(false);
  };

  return (
    <aside className="history-drawer" aria-label="Histórico do projeto">
      <header className="history-drawer__header">
        <div className="history-drawer__heading">
          <span className="history-drawer__icon" aria-hidden="true">
            <History size={18} />
          </span>
          <div>
            <h2 className="history-drawer__title">Histórico do projeto</h2>
            <p className="history-drawer__subtitle">Pontos salvos enquanto você escreve</p>
          </div>
        </div>
        <IconButton label="Fechar histórico" size="sm" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </header>

      <div className="history-drawer__toolbar">
        {canEdit ? (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Bookmark size={15} />}
            onClick={() => setSaveOpen(true)}
            disabled={saving}
          >
            Salvar ponto agora
          </Button>
        ) : null}
        <label className="history-filter">
          <input
            type="checkbox"
            checked={onlyNamed}
            onChange={(event) => setOnlyNamed(event.target.checked)}
          />
          <span>Somente nomeados</span>
          {onlyNamed ? <span className="history-filter__count">{namedCount}</span> : null}
        </label>
      </div>

      <div className="history-drawer__list" ref={listRef}>
        {loading ? (
          <div className="history-drawer__state" role="status">
            <Spinner size="sm" />
            <span>Carregando histórico…</span>
          </div>
        ) : error ? (
          <div className="history-drawer__state">
            <p>Não foi possível carregar o histórico.</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          </div>
        ) : visible.length === 0 ? (
          <div className="history-drawer__state">
            <Bookmark size={22} aria-hidden="true" />
            <p>
              {onlyNamed
                ? 'Nenhum ponto nomeado ainda. Ao salvar, dê um nome para encontrá-lo aqui.'
                : 'Nenhum ponto ainda. Eles são criados automaticamente enquanto você escreve.'}
            </p>
          </div>
        ) : (
          groups.map((group) => (
            <section key={group.key} className="history-day" aria-label={group.label}>
              <h3 className="history-day__label">{group.label}</h3>
              <ul className="history-day__list">
                {group.commits.map((commit) => {
                  const Icon = TRIGGER_ICONS[commit.trigger];
                  const selected = commit.id === selectedCommitId;
                  return (
                    <li key={commit.id}>
                      <button
                        type="button"
                        className={[
                          'history-item',
                          selected ? 'history-item--selected' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => onSelect(commit.id)}
                        aria-current={selected || undefined}
                        aria-label={`Ver projeto em ${formatCommitTime(commit.createdAt)}: ${commitSummary(commit)}`}
                      >
                        <span className="history-item__time">
                          {formatCommitTime(commit.createdAt)}
                        </span>
                        <span
                          className="history-item__trigger"
                          role="img"
                          title={TRIGGER_LABELS[commit.trigger]}
                          aria-label={TRIGGER_LABELS[commit.trigger]}
                        >
                          <Icon size={14} aria-hidden="true" />
                        </span>
                        <span className="history-item__body">
                          <span className="history-item__summary">{commitSummary(commit)}</span>
                          <span className="history-item__meta">
                            {showAuthor ? `${commit.authorName} · ` : ''}
                            {formatTotalWords(commit.totalWords)}
                          </span>
                          {commit.label ? (
                            <span className="history-badge" title={commit.label}>
                              <Bookmark size={11} aria-hidden="true" />
                              {commit.label}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))
        )}

        {hasNextPage && !loading ? (
          <div className="history-drawer__more" ref={sentinelRef}>
            <Button variant="ghost" size="sm" loading={loadingMore} onClick={onLoadMore}>
              Carregar pontos anteriores
            </Button>
          </div>
        ) : null}
      </div>

      <Dialog
        open={saveOpen}
        onClose={closeSaveDialog}
        title="Salvar ponto agora"
        description="Crie um ponto para voltar a este momento depois. O nome é opcional e os pontos nomeados nunca são removidos automaticamente."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeSaveDialog}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={submitSave} loading={saving}>
              Salvar ponto
            </Button>
          </>
        }
      >
        <TextField
          label="Nome do ponto (opcional)"
          placeholder="Versão enviada ao orientador"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (!saving) submitSave();
          }}
          maxLength={80}
          autoFocus
        />
      </Dialog>
    </aside>
  );
}
