/**
 * Indicador discreto do histórico: "Ponto salvo há 3 min".
 *
 * Pode ser montado por qualquer tela que esteja dentro de `HistoryProvider`
 * (o próprio provedor já o exibe no canto inferior esquerdo).
 */
import { useEffect, useState } from 'react';
import { Clock3, History } from 'lucide-react';
import { formatRelativeDate } from '../lib/format';
import { useHistory } from './context';
import { t } from '@editmytex/shared';

const REFRESH_MS = 30_000;

export function HistoryStatus() {
  const { lastCommit, saving, saveFailed, openTimeline } = useHistory();
  const [, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((value) => value + 1), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (saving) {
    return (
      <div className="history-status" role="status">
        <span className="history-status__dot history-status__dot--saving" aria-hidden="true" />
        <span className="history-status__text">{t('Salvando ponto…')}</span>
      </div>
    );
  }

  if (saveFailed) {
    return (
      <button
        type="button"
        className="history-status history-status--warning"
        onClick={openTimeline}
        aria-label={t('Histórico do projeto: não foi possível salvar o ponto')}
      >
        <span className="history-status__dot history-status__dot--warning" aria-hidden="true" />
        <span className="history-status__text">{t('Não foi possível salvar o ponto')}</span>
      </button>
    );
  }

  if (!lastCommit) {
    return (
      <button
        type="button"
        className="history-status"
        onClick={openTimeline}
        aria-label={t('Histórico do projeto')}
      >
        <History size={14} aria-hidden="true" />
        <span className="history-status__text">{t('Histórico do projeto')}</span>
      </button>
    );
  }

  const relative = formatRelativeDate(lastCommit.createdAt);
  return (
    <button
      type="button"
      className="history-status"
      onClick={openTimeline}
      aria-label={t('Histórico do projeto: ponto salvo {relative}', { relative })}
      title={t('Ver histórico do projeto (Ctrl+Alt+H)')}
    >
      <Clock3 size={14} aria-hidden="true" />
      <span className="history-status__text">{t('Ponto salvo')} {relative}</span>
      {lastCommit.label ? <span className="history-status__label">{lastCommit.label}</span> : null}
    </button>
  );
}
