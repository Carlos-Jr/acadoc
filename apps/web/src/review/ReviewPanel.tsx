/**
 * Painel "Verificar documento" da barra lateral.
 *
 * Carrega o projeto pela API, roda a verificação (`evaluateDocument`) e mostra
 * os problemas em duas partes: erros e avisos primeiro, por capítulo e
 * categoria; sugestões depois, recolhidas por padrão e agregadas por tipo.
 * Cada problema leva a uma ação: ir até o capítulo (evento `editmytex:navigate`)
 * ou abrir a aba de configurações que o resolve (evento `editmytex:open-settings`).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { DocumentIssue, IssueSeverity } from '@editmytex/shared';
import { t, summarizeIssues } from '@editmytex/shared';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  RefreshCw,
  Settings2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { Button, Spinner } from '../ui';
import {
  SEVERITY_LABEL,
  evaluateDocument,
  groupIssues,
  groupSuggestions,
  loadReviewData,
  navigateToIssue,
  openIssueSettings,
  plural,
  splitIssues,
  type ReviewData,
} from './checks';
import {
  canDisableCheck,
  disableCheck,
  disabledTextChecks,
  enableChecks,
  filterIgnoredIssues,
  ignoreOccurrence,
  readIgnoreState,
  writeIgnoreState,
  type ReviewIgnoreState,
} from './ignore';
import './review.css';

export interface ReviewPanelProps {
  projectId: string;
  /** Carregador alternativo (usado nos testes); o padrão consulta a API. */
  loadData?: (projectId: string) => Promise<ReviewData>;
}

const SEVERITY_ICON: Record<IssueSeverity, typeof AlertCircle> = {
  error: AlertCircle,
  warning: AlertTriangle,
  info: Lightbulb,
};

interface IssueRowProps {
  issue: DocumentIssue;
  chapterTitle?: string;
  onGoTo: (issue: DocumentIssue) => void;
  onOpenSettings: (issue: DocumentIssue) => void;
  onIgnore: (issue: DocumentIssue) => void;
  onDisableCheck: (code: string) => void;
}

function IssueRow({
  issue,
  chapterTitle,
  onGoTo,
  onOpenSettings,
  onIgnore,
  onDisableCheck,
}: IssueRowProps) {
  const Icon = SEVERITY_ICON[issue.severity];
  const canNavigate = Boolean(issue.chapterId);
  const canOpenSettings = Boolean(issue.settingsTab);
  const canDisable = canDisableCheck(issue);
  return (
    <li className="review-item">
      <span
        className={`review-item__icon review-item__icon--${issue.severity}`}
        title={SEVERITY_LABEL[issue.severity]}
      >
        <Icon size={16} aria-hidden="true" />
        <span className="visually-hidden">{SEVERITY_LABEL[issue.severity]}</span>
      </span>
      <div className="review-item__body">
        {chapterTitle ? <span className="review-item__context">{chapterTitle}</span> : null}
        <p className="review-item__message">{issue.message}</p>
        <div className="review-item__actions">
          {canNavigate ? (
            <Button size="sm" variant="ghost" onClick={() => onGoTo(issue)}>
              {t('Ir para')}
            </Button>
          ) : null}
          {canOpenSettings ? (
            <Button
              size="sm"
              variant="ghost"
              iconLeft={<Settings2 size={15} aria-hidden="true" />}
              onClick={() => onOpenSettings(issue)}
            >
              {t('Abrir configurações')}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => onIgnore(issue)}>
            {t('Ignorar')}
          </Button>
          {canDisable ? (
            <Button
              size="sm"
              variant="ghost"
              title={t('Desativa este tipo de verificação no projeto')}
              onClick={() => onDisableCheck(issue.code)}
            >
              {t('Não verificar mais isto')}
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

type ReviewStatus = 'loading' | 'ready' | 'error';

export function ReviewPanel({ projectId, loadData }: ReviewPanelProps) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [issues, setIssues] = useState<DocumentIssue[] | null>(null);
  const [status, setStatus] = useState<ReviewStatus>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [openSuggestionTypes, setOpenSuggestionTypes] = useState<string[]>([]);
  const [ignoreState, setIgnoreState] = useState<ReviewIgnoreState>(() =>
    readIgnoreState(projectId),
  );
  const suggestionsId = useId();

  useEffect(() => {
    setIgnoreState(readIgnoreState(projectId));
  }, [projectId]);

  // Mantém o carregador atual sem reiniciar a verificação a cada render.
  const loadRef = useRef(loadData ?? loadReviewData);
  loadRef.current = loadData ?? loadReviewData;

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setError('');
    setSuggestionsOpen(false);
    setOpenSuggestionTypes([]);

    loadRef
      .current(projectId)
      .then((loaded) => {
        if (cancelled) return;
        setData(loaded);
        setIssues(evaluateDocument(loaded));
        setStatus('ready');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(errorMessage(caught, t('Não foi possível verificar o documento.')));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, attempt]);

  const visibleIssues = useMemo(
    () => filterIgnoredIssues(issues ?? [], ignoreState),
    [issues, ignoreState],
  );
  const summary = useMemo(() => summarizeIssues(visibleIssues), [visibleIssues]);
  const { problems, suggestions } = useMemo(() => splitIssues(visibleIssues), [visibleIssues]);
  const groups = useMemo(() => groupIssues(problems, data?.chapters ?? []), [problems, data]);
  const suggestionGroups = useMemo(() => groupSuggestions(suggestions), [suggestions]);
  const disabledChecks = disabledTextChecks(ignoreState);

  const chapterTitles = useMemo(() => {
    const titles = new Map<string, string>();
    data?.chapters.forEach((chapter) => titles.set(chapter.id, chapter.title.trim()));
    return titles;
  }, [data]);

  const refresh = () => setAttempt((value) => value + 1);

  const goTo = (issue: DocumentIssue) => {
    navigateToIssue(issue);
  };

  const openSettings = (issue: DocumentIssue) => {
    if (!issue.settingsTab) return;
    openIssueSettings(issue.settingsTab);
  };

  const updateIgnoreState = (update: (current: ReviewIgnoreState) => ReviewIgnoreState) => {
    setIgnoreState((current) => {
      const next = update(current);
      writeIgnoreState(projectId, next);
      return next;
    });
  };

  const ignore = (issue: DocumentIssue) => {
    updateIgnoreState((current) => ignoreOccurrence(current, issue));
  };

  const disableCheckType = (code: string) => {
    updateIgnoreState((current) => disableCheck(current, code));
  };

  const reactivateChecks = () => {
    updateIgnoreState((current) => enableChecks(current));
  };

  return (
    <div className="review-panel" role="group" aria-label={t('Verificação do documento')}>
      <div className="review-panel__toolbar">
        <Button
          size="sm"
          variant="ghost"
          onClick={refresh}
          loading={status === 'loading'}
          iconLeft={<RefreshCw size={15} aria-hidden="true" />}
          aria-label={t('Verificar novamente')}
          title={t('Verificar novamente')}
        />
      </div>

      <div className="review-panel__scroll">
        {disabledChecks > 0 ? (
          <div className="review-disabled" role="status">
            <span>
              {plural(disabledChecks, t('verificação desativada'), t('verificações desativadas'))}
            </span>
            <Button size="sm" variant="ghost" onClick={reactivateChecks}>
              {t('Reativar')}
            </Button>
          </div>
        ) : null}

        {status === 'loading' ? (
          <div className="review-loading" role="status">
            <Spinner size="sm" label={t('Verificando')} />
            {t('Verificando o documento…')}
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="review-state review-state--error" role="alert">
            <span className="review-state__icon">
              <AlertCircle size={24} aria-hidden="true" />
            </span>
            <h3>{t('Não foi possível verificar')}</h3>
            <p className="review-error-message">{error}</p>
            <Button variant="outline" size="sm" onClick={refresh} iconLeft={<RefreshCw size={15} />}>
              {t('Tentar novamente')}
            </Button>
          </div>
        ) : null}

        {status === 'ready' && issues ? (
          visibleIssues.length === 0 ? (
            <div className="review-state" role="status">
              <span className="review-state__icon">
                <CheckCircle2 size={26} aria-hidden="true" />
              </span>
              <h3>{t('Tudo certo')}</h3>
              <p>{t('Nenhum problema encontrado. O documento está pronto para ser gerado em PDF.')}</p>
            </div>
          ) : (
            <>
              <div className="review-summary" role="status" aria-live="polite">
                {summary.errors > 0 ? (
                  <span className="review-count review-count--error">
                    <AlertCircle size={14} aria-hidden="true" />
                    {plural(summary.errors, 'erro', 'erros')}
                  </span>
                ) : null}
                {summary.warnings > 0 ? (
                  <span className="review-count review-count--warning">
                    <AlertTriangle size={14} aria-hidden="true" />
                    {plural(summary.warnings, 'aviso', 'avisos')}
                  </span>
                ) : null}
                {summary.infos > 0 ? (
                  <span className="review-count review-count--info">
                    <Lightbulb size={14} aria-hidden="true" />
                    {plural(summary.infos, t('sugestão'), t('sugestões'))}
                  </span>
                ) : null}
                <span className="review-count review-count--muted">
                  {visibleIssues.length} {t('no total')}
                </span>
              </div>

              {groups.length > 0 ? (
                <div className="review-groups">
                  {groups.map((group) => (
                    <section
                      key={group.key}
                      className="review-group"
                      aria-labelledby={`review-group-${group.key}`}
                    >
                      <h3 className="review-group__title" id={`review-group-${group.key}`}>
                        {group.title}
                      </h3>
                      {group.categories.map((category) => (
                        <div className="review-category" key={`${group.key}-${category.name}`}>
                          <h4 className="review-category__title">
                            {category.name}
                            <span className="review-category__count">
                              {category.issues.length}
                            </span>
                          </h4>
                          <ul className="review-list">
                            {category.issues.map((issue, index) => (
                              <IssueRow
                                key={`${issue.code}-${issue.target ?? ''}-${index}`}
                                issue={issue}
                                onGoTo={goTo}
                                onOpenSettings={openSettings}
                                onIgnore={ignore}
                                onDisableCheck={disableCheckType}
                              />
                            ))}
                          </ul>
                        </div>
                      ))}
                    </section>
                  ))}
                </div>
              ) : null}

              {suggestions.length > 0 ? (
                <section className="review-suggestions" aria-label={t('Sugestões')}>
                  <button
                    type="button"
                    className="review-suggestions__toggle"
                    aria-expanded={suggestionsOpen}
                    aria-controls={suggestionsId}
                    onClick={() => setSuggestionsOpen((value) => !value)}
                  >
                    <Lightbulb size={15} aria-hidden="true" />
                    <span className="review-suggestions__title">{t('Sugestões')}</span>
                    <span className="review-suggestions__hint">
                      {suggestionsOpen ? 'recolher' : 'mostrar'}
                    </span>
                    {suggestionsOpen ? (
                      <ChevronDown size={15} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={15} aria-hidden="true" />
                    )}
                  </button>

                  {suggestionsOpen ? (
                    <div className="review-suggestion-list" id={suggestionsId}>
                      {suggestionGroups.map((group) => {
                        const expanded = openSuggestionTypes.includes(group.code);
                        const listId = `${suggestionsId}-${group.code}`;
                        return (
                          <div
                            className={[
                              'review-suggestion',
                              expanded ? 'review-suggestion--open' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            key={group.code}
                          >
                            <button
                              type="button"
                              className="review-suggestion__summary"
                              aria-expanded={expanded}
                              aria-controls={listId}
                              onClick={() =>
                                setOpenSuggestionTypes((current) =>
                                  current.includes(group.code)
                                    ? current.filter((code) => code !== group.code)
                                    : [...current, group.code],
                                )
                              }
                            >
                              <ChevronRight
                                className="review-suggestion__chevron"
                                size={14}
                                aria-hidden="true"
                              />
                              <span className="review-suggestion__label">{group.label}</span>
                            </button>
                            {expanded ? (
                              <ul className="review-list" id={listId}>
                                {group.issues.map((issue, index) => (
                                  <IssueRow
                                    key={`${issue.code}-${issue.target ?? ''}-${index}`}
                                    issue={issue}
                                    chapterTitle={
                                      issue.chapterId
                                        ? chapterTitles.get(issue.chapterId)
                                        : undefined
                                    }
                                    onGoTo={goTo}
                                    onOpenSettings={openSettings}
                                    onIgnore={ignore}
                                    onDisableCheck={disableCheckType}
                                  />
                                ))}
                              </ul>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              ) : null}
            </>
          )
        ) : null}
      </div>
    </div>
  );
}
