import { useGoalCelebration } from '../lib/celebrate';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import type { WritingStats } from '@editmytex/shared';
import { CalendarCheck, FileText, RefreshCw, Target, TrendingUp } from 'lucide-react';
import './writing.css';
import { Button, IconButton } from '../ui';
import { statsApi } from './statsApi';
import {
  buildRecentDays,
  chartBars,
  formatSignedWords,
  goalProgress,
  wordsOn,
} from './statsData';
import { useToast } from '../ui';
import { intlLocale, t } from '@editmytex/shared';

export interface StatsPanelProps {
  projectId: string;
}

const CHART_WIDTH = 300;
const CHART_HEIGHT = 84;

function wordsLabel(count: number): string {
  return `${count.toLocaleString(intlLocale())} ${count === 1 ? t('palavra') : t('palavras')}`;
}

/**
 * Estatísticas de escrita: total do documento, saldo de hoje, meta diária
 * editável, sequência de dias e gráfico dos últimos 30 dias em SVG.
 */
export function StatsPanel({ projectId }: StatsPanelProps) {
  const [stats, setStats] = useState<WritingStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [goalInput, setGoalInput] = useState('');
  const [goalError, setGoalError] = useState('');
  const [goalStatus, setGoalStatus] = useState('');
  const [savingGoal, setSavingGoal] = useState(false);
  const goalId = useId();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    statsApi
      .get(projectId)
      .then((result) => {
        if (!active) return;
        setStats(result);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : t('Não foi possível carregar as estatísticas.'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, reloadToken]);

  useEffect(() => {
    setGoalInput(stats?.dailyGoal != null ? String(stats.dailyGoal) : '');
  }, [stats?.dailyGoal]);

  const today = useMemo(() => new Date(), [stats, reloadToken]);
  const days = useMemo(() => buildRecentDays(stats?.days ?? [], today), [stats, today]);
  const bars = useMemo(
    () => chartBars(days, { width: CHART_WIDTH, height: CHART_HEIGHT }),
    [days],
  );

  const todayWords = stats ? wordsOn(stats.days, today) : 0;
  const progress = stats ? goalProgress(todayWords, stats.dailyGoal) : 0;

  const toast = useToast();
  // Confetes quando a meta diária é cruzada com o painel aberto (uma vez por dia e meta).
  const todayKey = today.toISOString().slice(0, 10);
  useGoalCelebration(
    stats?.dailyGoal ? `diaria:${projectId}:${todayKey}:${stats.dailyGoal}` : null,
    todayWords,
    stats?.dailyGoal,
    () => toast.push(t('Meta diária atingida: {0} palavras hoje. Parabéns!', { 0: todayWords.toLocaleString(intlLocale()) })),
  );

  const submitGoal = async (value: number | null) => {
    setSavingGoal(true);
    setGoalError('');
    setGoalStatus('');
    try {
      const next = await statsApi.setGoal(projectId, value);
      setStats(next);
      setGoalStatus(value === null ? t('Meta removida.') : t('Meta atualizada.'));
    } catch (cause) {
      setGoalError(
        cause instanceof Error ? cause.message : t('Não foi possível salvar a meta diária.'),
      );
    } finally {
      setSavingGoal(false);
    }
  };

  const handleGoalSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = goalInput.trim();
    if (!trimmed) {
      void submitGoal(null);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setGoalError(t('Informe um número inteiro de palavras (ou deixe em branco para remover a meta).'));
      return;
    }
    void submitGoal(parsed === 0 ? null : parsed);
  };

  return (
    <section className="writing-panel stats" aria-label={t('Estatísticas de escrita')}>
      <header className="writing-panel__header">
        <h2 className="writing-panel__title">
          <TrendingUp size={18} aria-hidden="true" />
          {t('Estatísticas')}
        </h2>
        <IconButton
          label={t('Atualizar estatísticas')}
          size="sm"
          variant="ghost"
          onClick={() => setReloadToken((token) => token + 1)}
        >
          <RefreshCw size={15} />
        </IconButton>
      </header>

      {loading && !stats ? (
        <p className="writing-panel__hint" role="status">
          {t('Carregando estatísticas…')}
        </p>
      ) : null}

      {error ? (
        <div className="stats__error" role="alert">
          <p>{error}</p>
          <Button size="sm" variant="outline" onClick={() => setReloadToken((token) => token + 1)}>
            {t('Tentar novamente')}
          </Button>
        </div>
      ) : null}

      {stats ? (
        <>
          <div className="stats__cards">
            <div className="stats__card">
              <span className="stats__card-value" aria-label={t('{0} no documento', { 0: wordsLabel(stats.totalWords) })}>
                {stats.totalWords.toLocaleString(intlLocale())}
              </span>
              <span className="stats__card-label">
                <FileText size={14} aria-hidden="true" />
                {t('palavras no documento')}
              </span>
            </div>
            <div className="stats__card">
              <span className="stats__card-value" aria-label={t('{0} palavras hoje', { 0: formatSignedWords(todayWords) })}>
                {formatSignedWords(todayWords)}
              </span>
              <span className="stats__card-label">
                <Target size={14} aria-hidden="true" />
                {t('hoje')}
              </span>
            </div>
            <div className="stats__card">
              <span className="stats__card-value" aria-label={t('{streak} dias seguidos', { streak: stats.streak })}>
                {stats.streak.toLocaleString(intlLocale())}
              </span>
              <span className="stats__card-label">
                <CalendarCheck size={14} aria-hidden="true" />
                {stats.streak === 1 ? t('dia seguido') : t('dias seguidos')}
              </span>
            </div>
          </div>

          <div className="stats__goal-progress">
            <div className="stats__goal-text">
              <span>{t('Meta diária')}</span>
              <span>
                {stats.dailyGoal == null
                  ? t('sem meta')
                  : t('{0} de {1}', { 0: todayWords.toLocaleString(intlLocale()), 1: stats.dailyGoal.toLocaleString(intlLocale()) })}
              </span>
            </div>
            <div
              className="stats__progress"
              role="progressbar"
              aria-label={t('Progresso da meta diária')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <span className="stats__progress-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <form className="stats__goal" onSubmit={handleGoalSubmit}>
            <label className="field__label stats__goal-label" htmlFor={goalId}>
              {t('Meta diária (palavras)')}
            </label>
            <div className="stats__goal-row">
              <input
                id={goalId}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                className="field__input stats__goal-input"
                value={goalInput}
                placeholder={t('ex.: 500')}
                onChange={(event) => setGoalInput(event.target.value)}
              />
              <Button size="sm" variant="primary" type="submit" loading={savingGoal}>
                {t('Salvar')}
              </Button>
              {stats.dailyGoal != null ? (
                <Button
                  size="sm"
                  variant="ghost"
                  type="button"
                  disabled={savingGoal}
                  onClick={() => void submitGoal(null)}
                >
                  {t('Remover')}
                </Button>
              ) : null}
            </div>
            {goalError ? (
              <p className="field__error" role="alert">
                {goalError}
              </p>
            ) : null}
            <p className="writing-panel__status" role="status" aria-live="polite">
              {goalStatus}
            </p>
          </form>

          <figure className="stats__chart">
            <figcaption className="stats__chart-title">{t('Últimos 30 dias')}</figcaption>
            <svg
              className="stats__chart-svg"
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              role="img"
              aria-label={t('Palavras escritas por dia nos últimos 30 dias')}
              preserveAspectRatio="none"
            >
              {bars.map((bar) => (
                <rect
                  key={bar.date}
                  className={bar.negative ? 'stats__bar stats__bar--negative' : 'stats__bar'}
                  x={bar.x}
                  y={bar.y}
                  width={bar.width}
                  height={bar.height}
                  rx={1.5}
                >
                  <title>{t('{date}: {words} palavras', { date: bar.date, words: bar.words })}</title>
                </rect>
              ))}
            </svg>
            <div className="stats__chart-labels" aria-hidden="true">
              <span>{days[0]?.label ?? ''}</span>
              <span>{t('hoje')}</span>
            </div>
          </figure>
        </>
      ) : null}
    </section>
  );
}
