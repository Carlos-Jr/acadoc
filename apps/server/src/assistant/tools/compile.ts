/**
 * Última geração do PDF, para o Assistente ajudar a corrigir um erro.
 *
 * Devolve a situação da compilação mais recente e, quando ela falhou, a
 * mensagem, o capítulo, o trecho, o caractere e o erro do LaTeX, com o final
 * do registro da compilação.
 */
import type { DatabaseSync } from 'node:sqlite';
import type { CompileErrorDetails, CompileErrorLocation } from '@editmytex/shared';

import { findLatestCompileJob } from '../../db/compile-jobs.js';
import { readCompileLog } from '../../compiler/log.js';

/** Final do registro entregue ao modelo. */
export const COMPILE_LOG_TAIL = 6_000;

export interface CompileErrorReading {
  situacao: 'sem_compilacao' | 'em_andamento' | 'sucesso' | 'erro';
  modo?: 'completo' | 'rascunho';
  quando?: string;
  mensagem?: string | null;
  local?: Record<string, unknown> | null;
  caractere?: Record<string, unknown> | null;
  ocorrencias?: Array<Record<string, unknown>>;
  erroLatex?: string | null;
  registro?: string | null;
}

function locationForModel(location: CompileErrorLocation): Record<string, unknown> {
  return {
    parte:
      location.area === 'front'
        ? 'informações do documento (capa, resumo, pré-textuais)'
        : location.area === 'references'
          ? 'referências bibliográficas'
          : 'capítulo',
    capitulo: location.chapter,
    capituloId: location.chapterId,
    secao: location.section,
    trecho: location.excerpt,
  };
}

function detailsForModel(details: CompileErrorDetails | null): Partial<CompileErrorReading> {
  if (!details) return { local: null, caractere: null, ocorrencias: [], erroLatex: null };
  return {
    local: details.location ? locationForModel(details.location) : null,
    caractere: details.character
      ? {
          caractere: details.character.invisible ? null : details.character.char,
          codigo: details.character.codePoint,
          nome: details.character.name,
          invisivel: details.character.invisible,
        }
      : null,
    ocorrencias: details.occurrences.map(locationForModel),
    erroLatex: details.latexError,
  };
}

export async function readLatestCompileError(
  db: DatabaseSync,
  projectId: string,
  options: { logTail?: number } = {},
): Promise<CompileErrorReading> {
  const job = findLatestCompileJob(db, projectId);
  if (!job) return { situacao: 'sem_compilacao' };

  const base = {
    modo: job.mode === 'draft' ? ('rascunho' as const) : ('completo' as const),
    quando: job.finishedAt ?? job.createdAt,
  };
  if (job.status === 'queued' || job.status === 'running') {
    return { situacao: 'em_andamento', ...base };
  }
  if (job.status === 'success') return { situacao: 'sucesso', ...base };

  const registro = job.logPath
    ? await readCompileLog(job.logPath, { maxChars: options.logTail ?? COMPILE_LOG_TAIL })
    : null;
  return {
    situacao: 'erro',
    ...base,
    mensagem: job.message,
    ...detailsForModel(job.details),
    registro,
  };
}
