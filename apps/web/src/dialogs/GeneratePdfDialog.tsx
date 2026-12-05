import { useEffect, useRef, useState } from 'react';
import type { CompileJob, CompileMode, Project } from '@editmytex/shared';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Download,
  ExternalLink,
  FileText,
  Loader2,
} from 'lucide-react';
import { errorMessage, pdfUrl } from '../api/client';
import { useCompileJob, useStartCompile } from '../api/hooks';
import { formatDateTime } from '../lib/format';
import { rememberPdf } from '../pdf/lastPdfStore';
import { Button, Dialog } from '../ui';
import { CompileErrorPanel } from './CompileErrorPanel';
import { t, translate, UI_LOCALES } from '@editmytex/shared';

export interface GeneratePdfDialogProps {
  open: boolean;
  projectId: string;
  project?: Project;
  /** 'full' (padrão) = PDF completo; 'draft' = "PDF rápido (rascunho)". */
  mode?: CompileMode;
  /** Abre as configurações na aba de informações acadêmicas. */
  onPreencherAgora?: () => void;
  /** Revisores veem o erro, mas não vão ao texto nem pedem ajuda ao Assistente. */
  canWrite?: boolean;
  onClose: () => void;
}

/** Campos pré-textuais que deixam capa ou folha de rosto incompletas. */
export function missingAcademicFields(project: Project): string[] {
  const { info, elements } = project.settings;
  if (!elements.cover && !elements.titlePage) return [];

  const missing: string[] = [];
  const hasAuthor =
    info.authors.some((author) => author.trim()) ||
    (info.authorDetails?.some((author) => author.name.trim()) ?? false);
  if (!hasAuthor) missing.push(t('autor'));
  if (!info.institution.trim()) missing.push(t('instituição'));
  if (!info.city.trim()) missing.push(t('cidade'));
  if (!info.year.trim()) missing.push(t('ano'));
  if (elements.titlePage && !info.advisor.trim()) missing.push(t('orientador'));
  return missing;
}

/** Etapas amigáveis exibidas enquanto o PDF completo é gerado. */
export const COMPILE_STEPS = [
  t('Preparando capítulos'),
  t('Formatando referências'),
  t('Montando PDF'),
] as const;

/**
 * Etapas do rascunho: o texto vai direto para o Markdown, sem capa, sumário
 * ou listas para montar.
 */
export const DRAFT_COMPILE_STEPS = [
  t('Preparando texto'),
  t('Formatando referências'),
  t('Montando PDF'),
] as const;

/**
 * Mensagem do erro sem o trecho do texto, que o painel de detalhes já mostra
 * com o caractere destacado.
 */
export function messageWithoutExcerpt(job: CompileJob): string {
  const message = job.message ?? '';
  const excerpt = job.details?.location?.excerpt;
  if (!excerpt) return message;
  // A mensagem pode ter sido montada em qualquer idioma da interface.
  return UI_LOCALES.reduce(
    (text, locale) => text.replace(translate(locale, ' Trecho: "{excerpt}".', { excerpt }), ''),
    message,
  );
}

/** Título do diálogo conforme o modo. */
export function compileDialogTitle(mode: CompileMode): string {
  return mode === 'draft' ? t('PDF rápido (rascunho)') : t('Gerar PDF');
}

/**
 * Dispara o evento que avisa o restante da interface (histórico, salvamento)
 * de que uma compilação vai começar.
 */
export function announceCompile(projectId: string, mode: CompileMode = 'full'): void {
  window.dispatchEvent(
    new CustomEvent('editmytex:before-compile', { detail: { projectId, mode } }),
  );
}

export function GeneratePdfDialog({
  open,
  projectId,
  project,
  mode = 'full',
  onPreencherAgora,
  canWrite = true,
  onClose,
}: GeneratePdfDialogProps) {
  const startCompile = useStartCompile(projectId);
  const [jobId, setJobId] = useState<string | null>(null);
  const [startError, setStartError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0);
  const startedRef = useRef(false);

  const jobQuery = useCompileJob(projectId, jobId);
  const job = jobQuery.data;
  const status = job?.status ?? 'queued';
  const draft = mode === 'draft';
  const steps = draft ? DRAFT_COMPILE_STEPS : COMPILE_STEPS;
  // O rascunho não tem capa nem folha de rosto: não há o que avisar.
  const missing = project && !draft ? missingAcademicFields(project) : [];

  useEffect(() => {
    if (!open) {
      startedRef.current = false;
      setJobId(null);
      setStartError('');
      setAttempt(0);
      setStep(0);
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;
    announceCompile(projectId, mode);
    startCompile.mutate(mode, {
      onSuccess: (created) => setJobId(created.id),
      onError: (error) =>
        setStartError(errorMessage(error, t('Não foi possível iniciar a geração do PDF.'))),
    });
    // Executa uma vez por abertura do diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attempt, mode]);

  useEffect(() => {
    if (!open || (status !== 'queued' && status !== 'running')) return;
    setStep(0);
    const timers = [
      window.setTimeout(() => setStep(1), 1500),
      window.setTimeout(() => setStep(2), 3500),
    ];
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [open, status, jobId]);

  const retry = () => {
    startedRef.current = false;
    setJobId(null);
    setStartError('');
    setStep(0);
    setAttempt((value) => value + 1);
  };

  const queryFailed = jobQuery.isError;
  const isWorking = !queryFailed && (!job || status === 'queued' || status === 'running');
  const failed = status === 'error' || Boolean(startError) || queryFailed;
  const succeeded = status === 'success' && Boolean(job) && !queryFailed;

  // Guarda o PDF pronto para o menu do cabeçalho ("Baixar último PDF").
  const rememberedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!succeeded || !job) return;
    if (rememberedRef.current === job.id) return;
    rememberedRef.current = job.id;
    rememberPdf(projectId, {
      jobId: job.id,
      createdAt: job.createdAt,
      mode: job.mode ?? mode,
    });
  }, [succeeded, job, projectId, mode]);

  const stepState = (index: number): 'done' | 'active' | 'pending' => {
    if (succeeded) return 'done';
    if (index < step) return 'done';
    if (index === step) return 'active';
    return 'pending';
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={compileDialogTitle(mode)}
      size={succeeded ? 'xl' : failed && job?.details ? 'lg' : 'md'}
      className="compile-dialog"
      footer={
        <>
          {failed ? (
            <Button variant="outline" onClick={retry}>
              {t('Tentar novamente')}
            </Button>
          ) : null}
          <span className="toolbar__spacer" />
          {succeeded && job ? (
            <>
              <a
                className="btn btn--outline btn--md"
                href={pdfUrl(projectId, job.id)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={17} aria-hidden="true" />
                <span className="btn__label">{t('Abrir em nova aba')}</span>
              </a>
              <a
                className="btn btn--primary btn--md"
                href={pdfUrl(projectId, job.id, true)}
                download
              >
                <Download size={17} aria-hidden="true" />
                <span className="btn__label">{t('Baixar PDF')}</span>
              </a>
            </>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            {t('Concluir')}
          </Button>
        </>
      }
    >
      {missing.length > 0 ? (
        <div className="compile-warning" role="status">
          <AlertTriangle size={20} aria-hidden="true" />
          <div className="compile-warning__text">
            <p>
              {t('A capa e a folha de rosto podem sair incompletas: faltam')}{' '}
              {missing.join(', ')}. {t('O PDF será gerado mesmo assim.')}
            </p>
            {onPreencherAgora ? (
              <Button variant="ghost" size="sm" onClick={onPreencherAgora}>
                {t('Preencher agora')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {startError ? (
        <div className="compile-state compile-state--error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <p>{startError}</p>
        </div>
      ) : null}

      {!startError && !queryFailed && (isWorking || succeeded) ? (
        <div className="compile-progress">
          <ol className="compile-progress__steps">
            {steps.map((label, index) => {
              const state = stepState(index);
              return (
                <li key={label} className={`compile-step compile-step--${state}`}>
                  <span className="compile-step__icon">
                    {state === 'done' ? (
                      <Check size={15} aria-hidden="true" />
                    ) : state === 'active' ? (
                      <Loader2 size={15} className="spin" aria-hidden="true" />
                    ) : (
                      <FileText size={15} aria-hidden="true" />
                    )}
                  </span>
                  {label}
                </li>
              );
            })}
          </ol>
          {/* Com o PDF pronto a barra não anima: fica cheia, estática e na cor
              de sucesso. Só há animação enquanto algo está em andamento. */}
          <div
            className={['progress-bar', succeeded ? 'progress-bar--done' : '']
              .filter(Boolean)
              .join(' ')}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={succeeded ? 100 : undefined}
            aria-valuetext={succeeded ? t('PDF pronto') : steps[step]}
          >
            <span className="progress-bar__fill" />
          </div>
          <p className="compile-progress__hint">
            {succeeded
              ? t('PDF pronto. Gerado em {0}.', { 0: job ? formatDateTime(job.createdAt) : t('agora mesmo') })
              : t('Isso pode levar alguns segundos. O documento continua salvo enquanto o PDF é gerado.')}
          </p>
        </div>
      ) : null}

      {queryFailed ? (
        <div className="compile-state compile-state--error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <p>{t('Não foi possível consultar a compilação.')}</p>
            <p className="compile-state__message">
              {errorMessage(jobQuery.error, t('Tente novamente em instantes.'))}
            </p>
          </div>
        </div>
      ) : failed && !startError ? (
        <div className="compile-state compile-state--error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <p>{t('Não foi possível gerar o PDF.')}</p>
            <p className="compile-state__message">
              {(job ? messageWithoutExcerpt(job) : '') ||
                t('Revise as configurações do documento e tente novamente.')}
            </p>
          </div>
        </div>
      ) : null}

      {failed && !startError && !queryFailed && job && (job.details || job.logAvailable) ? (
        <CompileErrorPanel
          projectId={projectId}
          job={job}
          canWrite={canWrite}
          onClose={onClose}
        />
      ) : null}

      {succeeded && job ? (
        <div className="pdf-viewer">
          <iframe
            title={t('Visualização do PDF')}
            src={pdfUrl(projectId, job.id)}
            className="pdf-viewer__frame"
          />
        </div>
      ) : null}
    </Dialog>
  );
}
