import { useEffect, useRef, useState } from 'react';
import type { Project } from '@acadoc/shared';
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
import { Button, Dialog } from '../ui';

export interface GeneratePdfDialogProps {
  open: boolean;
  projectId: string;
  project?: Project;
  /** Abre as configurações na aba de informações acadêmicas. */
  onPreencherAgora?: () => void;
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
  if (!hasAuthor) missing.push('autor');
  if (!info.institution.trim()) missing.push('instituição');
  if (!info.city.trim()) missing.push('cidade');
  if (!info.year.trim()) missing.push('ano');
  if (elements.titlePage && !info.advisor.trim()) missing.push('orientador');
  return missing;
}

/** Etapas amigáveis exibidas enquanto o PDF é gerado. */
export const COMPILE_STEPS = [
  'Preparando capítulos',
  'Formatando referências',
  'Montando PDF',
] as const;

/**
 * Dispara o evento que avisa o restante da interface (histórico, salvamento)
 * de que uma compilação vai começar.
 */
export function announceCompile(projectId: string): void {
  window.dispatchEvent(new CustomEvent('acadoc:before-compile', { detail: { projectId } }));
}

export function GeneratePdfDialog({
  open,
  projectId,
  project,
  onPreencherAgora,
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
  const missing = project ? missingAcademicFields(project) : [];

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
    announceCompile(projectId);
    startCompile.mutate(undefined, {
      onSuccess: (created) => setJobId(created.id),
      onError: (error) =>
        setStartError(errorMessage(error, 'Não foi possível iniciar a geração do PDF.')),
    });
    // Executa uma vez por abertura do diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attempt]);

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
      title="Gerar PDF"
      size={succeeded ? 'xl' : 'md'}
      className="compile-dialog"
      footer={
        <>
          {failed ? (
            <Button variant="outline" onClick={retry}>
              Tentar novamente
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
                <span className="btn__label">Abrir em nova aba</span>
              </a>
              <a
                className="btn btn--primary btn--md"
                href={pdfUrl(projectId, job.id, true)}
                download
              >
                <Download size={17} aria-hidden="true" />
                <span className="btn__label">Baixar PDF</span>
              </a>
            </>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Concluir
          </Button>
        </>
      }
    >
      {missing.length > 0 ? (
        <div className="compile-warning" role="status">
          <AlertTriangle size={20} aria-hidden="true" />
          <div className="compile-warning__text">
            <p>
              A capa e a folha de rosto podem sair incompletas: faltam{' '}
              {missing.join(', ')}. O PDF será gerado mesmo assim.
            </p>
            {onPreencherAgora ? (
              <Button variant="ghost" size="sm" onClick={onPreencherAgora}>
                Preencher agora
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
            {COMPILE_STEPS.map((label, index) => {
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
          <div
            className="progress-bar"
            role="progressbar"
            aria-valuetext={succeeded ? 'PDF pronto' : COMPILE_STEPS[step]}
          >
            <span className="progress-bar__fill" />
          </div>
          <p className="compile-progress__hint">
            {succeeded
              ? `PDF pronto. Gerado em ${job ? formatDateTime(job.createdAt) : 'agora mesmo'}.`
              : 'Isso pode levar alguns segundos. O documento continua salvo enquanto o PDF é gerado.'}
          </p>
        </div>
      ) : null}

      {queryFailed ? (
        <div className="compile-state compile-state--error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <p>Não foi possível consultar a compilação.</p>
            <p className="compile-state__message">
              {errorMessage(jobQuery.error, 'Tente novamente em instantes.')}
            </p>
          </div>
        </div>
      ) : failed && !startError ? (
        <div className="compile-state compile-state--error" role="alert">
          <AlertCircle size={20} aria-hidden="true" />
          <div>
            <p>Não foi possível gerar o PDF.</p>
            <p className="compile-state__message">
              {job?.message || 'Revise as configurações do documento e tente novamente.'}
            </p>
          </div>
        </div>
      ) : null}

      {succeeded && job ? (
        <div className="pdf-viewer">
          <iframe
            title="Visualização do PDF"
            src={pdfUrl(projectId, job.id)}
            className="pdf-viewer__frame"
          />
        </div>
      ) : null}
    </Dialog>
  );
}
