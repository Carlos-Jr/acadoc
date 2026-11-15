/**
 * Diálogo de verificação do documento.
 *
 * Carrega o projeto pela API, roda a verificação pura (`checkDocument`) e
 * apresenta os problemas em duas partes: erros e avisos primeiro, por capítulo
 * e categoria; sugestões depois, recolhidas por padrão e agregadas por tipo
 * ("28 imagens não usadas", expansível). Cada problema leva a uma ação: ir até
 * o capítulo (evento `acadoc:navigate`) ou abrir a aba de configurações que o
 * resolve (evento `acadoc:open-settings`).
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  Acronym,
  BibEntry,
  Chapter,
  DocumentIssue,
  ImageAsset,
  IssueSeverity,
  Project,
} from '@acadoc/shared';
import { checkDocument, summarizeIssues } from '@acadoc/shared';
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
import { ApiError, bibApi, chaptersApi, errorMessage, imagesApi, projectsApi } from '../api/client';
import { Button, Dialog, Spinner } from '../ui';

export interface ReviewDialogProps {
  open: boolean;
  projectId: string;
  onClose: () => void;
  /** Carregador alternativo (usado nos testes); o padrão consulta a API. */
  loadData?: (projectId: string) => Promise<ReviewData>;
}

export interface ReviewData {
  project: Project;
  chapters: Chapter[];
  images: ImageAsset[];
  bib: BibEntry[];
  acronyms: Acronym[];
}

/** Carrega tudo o que a verificação precisa. Exportada para testes e reuso. */
export async function loadReviewData(projectId: string): Promise<ReviewData> {
  const [{ project }, { chapters: summaries }] = await Promise.all([
    projectsApi.get(projectId),
    chaptersApi.list(projectId),
  ]);

  const [chapterResponses, { images }, { entries }, acronyms] = await Promise.all([
    Promise.all(summaries.map((summary) => chaptersApi.get(projectId, summary.id))),
    imagesApi.list(projectId),
    bibApi.list(projectId),
    loadAcronyms(projectId),
  ]);

  return {
    project,
    chapters: chapterResponses.map((response) => response.chapter),
    images,
    bib: entries,
    acronyms,
  };
}

async function loadAcronyms(projectId: string): Promise<Acronym[]> {
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/acronyms`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      'error',
      'Não foi possível carregar as siglas do projeto.',
    );
  }
  const body = (await response.json()) as { acronyms?: Acronym[] };
  return body.acronyms ?? [];
}

/** Dispara o evento que leva o editor até o ponto do problema. */
export function navigateToIssue(issue: DocumentIssue): boolean {
  if (!issue.chapterId) return false;
  window.dispatchEvent(
    new CustomEvent('acadoc:navigate', {
      detail: { chapterId: issue.chapterId, target: issue.target },
    }),
  );
  return true;
}

/** Dispara o evento que abre as configurações na aba certa. */
export function openIssueSettings(tab: NonNullable<DocumentIssue['settingsTab']>): void {
  window.dispatchEvent(new CustomEvent('acadoc:open-settings', { detail: { tab } }));
}

const CATEGORY_ORDER = [
  'Configurações',
  'Estrutura',
  'Referências cruzadas',
  'Figuras e tabelas',
  'Referências',
  'Siglas',
];

function categoryFor(code: string): string {
  switch (code) {
    case 'abstract_length':
    case 'keywords_count':
    case 'missing_required_info':
    case 'no_bibliography_but_citations':
      return 'Configurações';
    case 'empty_chapter':
    case 'chapter_without_text_after_heading':
    case 'heading_skip':
    case 'very_long_paragraph':
    case 'pending_marker':
    case 'hints_remaining':
      return 'Estrutura';
    case 'broken_crossref':
    case 'duplicate_label':
      return 'Referências cruzadas';
    case 'figure_without_caption':
    case 'figure_without_source':
    case 'figure_not_referenced':
    case 'table_without_caption':
    case 'table_without_source':
    case 'table_not_referenced':
    case 'image_unused':
      return 'Figuras e tabelas';
    case 'missing_bib_entry':
    case 'unused_bib_entry':
    case 'bib_missing_fields':
    case 'duplicate_bib_entry':
      return 'Referências';
    case 'undefined_acronym':
    case 'acronym_unused':
      return 'Siglas';
    default:
      return 'Outros';
  }
}

interface IssueCategory {
  name: string;
  issues: DocumentIssue[];
}

interface IssueGroup {
  key: string;
  title: string;
  categories: IssueCategory[];
}

function groupIssues(issues: DocumentIssue[], data: ReviewData | null): IssueGroup[] {
  const chapterOrder = new Map<string, number>();
  data?.chapters.forEach((chapter, index) => chapterOrder.set(chapter.id, index));

  const chapterTitles = new Map<string, string>();
  data?.chapters.forEach((chapter) => chapterTitles.set(chapter.id, chapter.title.trim()));

  const groups = new Map<string, { title: string; order: number; issues: DocumentIssue[] }>();
  for (const issue of issues) {
    const key = issue.chapterId ?? '__documento';
    const existing = groups.get(key);
    if (existing) {
      existing.issues.push(issue);
      continue;
    }
    groups.set(key, {
      title: issue.chapterId
        ? chapterTitles.get(issue.chapterId) || 'Capítulo'
        : 'Documento',
      order: issue.chapterId ? (chapterOrder.get(issue.chapterId) ?? Number.MAX_SAFE_INTEGER) : -1,
      issues: [issue],
    });
  }

  return [...groups.entries()]
    .sort(([, a], [, b]) => a.order - b.order)
    .map(([key, group]) => {
      const byCategory = new Map<string, DocumentIssue[]>();
      for (const issue of group.issues) {
        const category = categoryFor(issue.code);
        const list = byCategory.get(category);
        if (list) list.push(issue);
        else byCategory.set(category, [issue]);
      }

      const categories = [...byCategory.entries()]
        .map(([name, categoryIssues]) => ({ name, issues: categoryIssues }))
        .sort(
          (a, b) => categoryIndex(a.name) - categoryIndex(b.name),
        );

      return { key, title: group.title, categories };
    });
}

function categoryIndex(name: string): number {
  const index = CATEGORY_ORDER.indexOf(name);
  return index === -1 ? CATEGORY_ORDER.length : index;
}

/** Nome de cada sugestão para o título agregado ("28 imagens não usadas"). */
const SUGGESTION_TITLES: Record<string, [singular: string, plural: string]> = {
  image_unused: ['imagem não usada', 'imagens não usadas'],
  unused_bib_entry: ['referência não citada', 'referências não citadas'],
  acronym_unused: ['sigla não usada', 'siglas não usadas'],
  hints_remaining: ['dica da estrutura guiada', 'dicas da estrutura guiada'],
  figure_without_source: ['figura sem fonte', 'figuras sem fonte'],
  table_without_source: ['tabela sem fonte', 'tabelas sem fonte'],
  very_long_paragraph: ['parágrafo muito longo', 'parágrafos muito longos'],
  chapter_without_text_after_heading: ['título sem texto', 'títulos sem texto'],
};

export interface SuggestionGroup {
  code: string;
  label: string;
  issues: DocumentIssue[];
}

/**
 * Agrupa as sugestões por tipo. O título já carrega a contagem, para que
 * dezenas de itens iguais não ocupem a lista com linhas repetidas.
 */
export function groupSuggestions(issues: DocumentIssue[]): SuggestionGroup[] {
  const byCode = new Map<string, DocumentIssue[]>();
  for (const issue of issues) {
    const list = byCode.get(issue.code);
    if (list) list.push(issue);
    else byCode.set(issue.code, [issue]);
  }

  return [...byCode.entries()]
    .map(([code, groupIssues]) => {
      const names = SUGGESTION_TITLES[code];
      const label = names
        ? `${groupIssues.length} ${groupIssues.length === 1 ? names[0] : names[1]}`
        : groupIssues.length === 1
          ? groupIssues[0]!.message
          : `${groupIssues.length} ${(categoryFor(code) || 'outros').toLowerCase()}`;
      return { code, label, issues: groupIssues };
    })
    .sort((a, b) => b.issues.length - a.issues.length);
}

const SEVERITY_ICON: Record<IssueSeverity, typeof AlertCircle> = {
  error: AlertCircle,
  warning: AlertTriangle,
  info: Lightbulb,
};

const SEVERITY_LABEL: Record<IssueSeverity, string> = {
  error: 'Erro',
  warning: 'Aviso',
  info: 'Sugestão',
};

const REVIEW_STYLES = `
.review-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 18px;
}
.review-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
}
.review-count--error { background: var(--danger-soft); color: #a53434; }
.review-count--warning { background: var(--warning-soft); color: #7a5314; }
.review-count--info { background: var(--accent-soft); color: var(--accent-ink); }
.review-count--muted { background: var(--bg-alt); color: var(--muted); }
.review-groups { display: flex; flex-direction: column; gap: 22px; }
.review-group__title {
  font-size: 13px;
  font-weight: 650;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border);
}
.review-category { margin-top: 12px; }
.review-category__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-strong);
  margin-bottom: 6px;
}
.review-category__count {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--muted-soft);
}
.review-list { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.review-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 9px;
  transition: background 0.13s ease;
}
.review-item:hover { background: var(--surface-soft); }
.review-item__icon { display: inline-flex; flex: 0 0 auto; margin-top: 2px; }
.review-item__icon--error { color: var(--danger); }
.review-item__icon--warning { color: var(--warning); }
.review-item__icon--info { color: var(--accent); }
.review-item__body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.review-item__context {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted-soft);
}
.review-item__message { font-size: 13.5px; line-height: 1.5; color: var(--text); }
.review-item__actions { display: flex; flex-wrap: wrap; gap: 4px; }
.review-item__actions .btn { min-height: 26px; padding: 0 6px; font-size: 12.5px; border-radius: 6px; }
.review-suggestions {
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}
.review-suggestions__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text-strong);
  font-size: 13.5px;
  font-weight: 600;
  text-align: left;
}
.review-suggestions__toggle:hover { background: var(--surface-soft); }
.review-suggestions__title { flex: 1; }
.review-suggestions__hint {
  font-size: 12px;
  font-weight: 500;
  color: var(--muted);
}
.review-suggestion-list { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
.review-suggestion {
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
}
.review-suggestion--open { background: var(--surface-soft); }
.review-suggestion__summary {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 9px 12px;
  border: none;
  border-radius: 10px;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  color: var(--text);
}
.review-suggestion__summary:hover { color: var(--accent); }
.review-suggestion__label { flex: 1; min-width: 0; }
.review-suggestion__chevron { flex: 0 0 auto; color: var(--muted); transition: transform 0.14s ease; }
.review-suggestion--open .review-suggestion__chevron { transform: rotate(90deg); }
.review-suggestion .review-list { padding: 0 4px 6px; }
.review-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 46px 24px;
  text-align: center;
  color: var(--muted);
}
.review-state h3 { font-size: 17px; color: var(--text-strong); }
.review-state p { max-width: 420px; font-size: 13.5px; line-height: 1.55; }
.review-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: var(--success-soft);
  color: var(--success);
}
.review-state--error .review-state__icon { background: var(--danger-soft); color: var(--danger); }
.review-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 46px 24px;
  font-size: 14px;
  color: var(--muted);
}
.review-error-message { margin-bottom: 12px; font-size: 13.5px; line-height: 1.55; color: #8f2f2f; }
`;

function plural(value: number, singular: string, pluralForm: string): string {
  return `${value} ${value === 1 ? singular : pluralForm}`;
}

interface IssueRowProps {
  issue: DocumentIssue;
  chapterTitle?: string;
  onGoTo: (issue: DocumentIssue) => void;
  onOpenSettings: (issue: DocumentIssue) => void;
}

function IssueRow({ issue, chapterTitle, onGoTo, onOpenSettings }: IssueRowProps) {
  const Icon = SEVERITY_ICON[issue.severity];
  const canNavigate = Boolean(issue.chapterId);
  const canOpenSettings = Boolean(issue.settingsTab);
  return (
    <li className="review-item">
      <span
        className={`review-item__icon review-item__icon--${issue.severity}`}
        title={SEVERITY_LABEL[issue.severity]}
      >
        <Icon size={17} aria-hidden="true" />
        <span className="visually-hidden">{SEVERITY_LABEL[issue.severity]}</span>
      </span>
      <div className="review-item__body">
        {chapterTitle ? <span className="review-item__context">{chapterTitle}</span> : null}
        <p className="review-item__message">{issue.message}</p>
        {canNavigate || canOpenSettings ? (
          <div className="review-item__actions">
            {canNavigate ? (
              <Button size="sm" variant="ghost" onClick={() => onGoTo(issue)}>
                Ir para
              </Button>
            ) : null}
            {canOpenSettings ? (
              <Button
                size="sm"
                variant="ghost"
                iconLeft={<Settings2 size={15} aria-hidden="true" />}
                onClick={() => onOpenSettings(issue)}
              >
                Abrir configurações
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function ReviewDialog({ open, projectId, onClose, loadData }: ReviewDialogProps) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [issues, setIssues] = useState<DocumentIssue[] | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [openSuggestionTypes, setOpenSuggestionTypes] = useState<string[]>([]);
  const suggestionsId = useId();

  // Mantém o carregador atual sem reiniciar a verificação a cada render.
  const loadRef = useRef(loadData ?? loadReviewData);
  loadRef.current = loadData ?? loadReviewData;

  useEffect(() => {
    if (!open) {
      setStatus('idle');
      setData(null);
      setIssues(null);
      setError('');
      setSuggestionsOpen(false);
      setOpenSuggestionTypes([]);
      return;
    }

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
        setIssues(
          checkDocument({
            project: loaded.project,
            chapters: loaded.chapters,
            images: loaded.images,
            bib: loaded.bib,
            acronyms: loaded.acronyms,
          }),
        );
        setStatus('ready');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(errorMessage(caught, 'Não foi possível verificar o documento.'));
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, attempt]);

  const summary = useMemo(() => summarizeIssues(issues ?? []), [issues]);

  // Erros e avisos pedem ação; sugestões vão para uma seção recolhida.
  const problems = useMemo(
    () => (issues ?? []).filter((issue) => issue.severity !== 'info'),
    [issues],
  );
  const suggestions = useMemo(
    () => (issues ?? []).filter((issue) => issue.severity === 'info'),
    [issues],
  );
  const groups = useMemo(() => groupIssues(problems, data), [problems, data]);
  const suggestionGroups = useMemo(() => groupSuggestions(suggestions), [suggestions]);

  const chapterTitles = useMemo(() => {
    const titles = new Map<string, string>();
    data?.chapters.forEach((chapter) => titles.set(chapter.id, chapter.title.trim()));
    return titles;
  }, [data]);

  const refresh = () => setAttempt((value) => value + 1);

  const goTo = (issue: DocumentIssue) => {
    if (!navigateToIssue(issue)) return;
    onClose();
  };

  const openSettings = (issue: DocumentIssue) => {
    if (!issue.settingsTab) return;
    openIssueSettings(issue.settingsTab);
    onClose();
  };

  const footer = (
    <>
      <span className="toolbar__spacer" />
      <Button
        variant="outline"
        onClick={refresh}
        loading={status === 'loading'}
        iconLeft={<RefreshCw size={16} aria-hidden="true" />}
      >
        Verificar novamente
      </Button>
      <Button variant="primary" onClick={onClose}>
        Concluir
      </Button>
    </>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Verificar documento"
      description="Conferimos rótulos, citações, figuras e configurações antes de gerar o PDF."
      size="xl"
      className="review-dialog"
      footer={footer}
    >
      <style>{REVIEW_STYLES}</style>

      {status === 'loading' ? (
        <div className="review-loading" role="status">
          <Spinner size="sm" label="Verificando" />
          Verificando o documento…
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="review-state review-state--error" role="alert">
          <span className="review-state__icon">
            <AlertCircle size={26} aria-hidden="true" />
          </span>
          <h3>Não foi possível verificar</h3>
          <p className="review-error-message">{error}</p>
          <Button variant="outline" onClick={refresh} iconLeft={<RefreshCw size={16} />}>
            Tentar novamente
          </Button>
        </div>
      ) : null}

      {status === 'ready' && issues ? (
        <>
          {issues.length === 0 ? (
            <div className="review-state" role="status">
              <span className="review-state__icon">
                <CheckCircle2 size={28} aria-hidden="true" />
              </span>
              <h3>Tudo certo</h3>
              <p>
                Nenhum problema encontrado. O documento está pronto para ser gerado em PDF.
              </p>
            </div>
          ) : (
            <>
              <div className="review-summary" role="status" aria-live="polite">
                {summary.errors > 0 ? (
                  <span className="review-count review-count--error">
                    <AlertCircle size={15} aria-hidden="true" />
                    {plural(summary.errors, 'erro', 'erros')}
                  </span>
                ) : null}
                {summary.warnings > 0 ? (
                  <span className="review-count review-count--warning">
                    <AlertTriangle size={15} aria-hidden="true" />
                    {plural(summary.warnings, 'aviso', 'avisos')}
                  </span>
                ) : null}
                {summary.infos > 0 ? (
                  <span className="review-count review-count--info">
                    <Lightbulb size={15} aria-hidden="true" />
                    {plural(summary.infos, 'sugestão', 'sugestões')}
                  </span>
                ) : null}
                <span className="review-count review-count--muted">
                  {issues.length} no total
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
                        <div
                          className="review-category"
                          key={`${group.key}-${category.name}`}
                        >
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
                <section className="review-suggestions" aria-label="Sugestões">
                  <button
                    type="button"
                    className="review-suggestions__toggle"
                    aria-expanded={suggestionsOpen}
                    aria-controls={suggestionsId}
                    onClick={() => setSuggestionsOpen((value) => !value)}
                  >
                    <Lightbulb size={16} aria-hidden="true" />
                    <span className="review-suggestions__title">Sugestões</span>
                    <span className="review-suggestions__hint">
                      {suggestionsOpen ? 'recolher' : 'mostrar'}
                    </span>
                    {suggestionsOpen ? (
                      <ChevronDown size={16} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={16} aria-hidden="true" />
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
                                size={15}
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
          )}
        </>
      ) : null}
    </Dialog>
  );
}
