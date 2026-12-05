/**
 * Avisos ignorados na verificação do documento.
 *
 * O autor pode ignorar uma ocorrência ou desativar um tipo inteiro de
 * verificação textual. A escolha é guardada por projeto no `localStorage`, para
 * que o aviso não volte ao reabrir o documento. As funções de leitura e
 * escrita toleram armazenamento indisponível (navegação privada, cota etc.).
 */
import type { DocumentIssue } from '@editmytex/shared';
import { isTextCheck, textIssueLocation } from './textChecks';

export interface ReviewIgnoreState {
  /** Chaves das ocorrências ignoradas. */
  occurrences: string[];
  /** Códigos de verificação desativados no projeto. */
  disabled: string[];
}

export const EMPTY_IGNORE_STATE: ReviewIgnoreState = { occurrences: [], disabled: [] };

const STORAGE_PREFIX = 'editmytex:verificacao-ignorados';

export function ignoreStorageKey(projectId: string): string {
  return `${STORAGE_PREFIX}:${projectId}`;
}

/**
 * Chave estável de uma ocorrência: tipo + capítulo + trecho.
 *
 * Nas verificações textuais, o trecho vem da localização guardada; nos demais
 * avisos, a própria mensagem já traz o elemento afetado.
 */
export function issueIgnoreKey(issue: DocumentIssue): string {
  const location = textIssueLocation(issue);
  const snippet = location?.quote ?? issue.message;
  return [issue.code, issue.chapterId ?? '', snippet].join('|');
}

function normalizeState(value: unknown): ReviewIgnoreState {
  if (!value || typeof value !== 'object') return { ...EMPTY_IGNORE_STATE };
  const record = value as Record<string, unknown>;
  const occurrences = Array.isArray(record.occurrences)
    ? record.occurrences.filter((item): item is string => typeof item === 'string')
    : [];
  const disabled = Array.isArray(record.disabled)
    ? record.disabled.filter((item): item is string => typeof item === 'string')
    : [];
  return { occurrences: [...new Set(occurrences)], disabled: [...new Set(disabled)] };
}

/** Lê o estado do projeto; devolve vazio quando não há nada guardado. */
export function readIgnoreState(projectId: string): ReviewIgnoreState {
  if (typeof window === 'undefined') return { ...EMPTY_IGNORE_STATE };
  try {
    const raw = window.localStorage.getItem(ignoreStorageKey(projectId));
    if (!raw) return { ...EMPTY_IGNORE_STATE };
    return normalizeState(JSON.parse(raw));
  } catch {
    return { ...EMPTY_IGNORE_STATE };
  }
}

/** Grava o estado do projeto; falhas de armazenamento não interrompem o painel. */
export function writeIgnoreState(projectId: string, state: ReviewIgnoreState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ignoreStorageKey(projectId), JSON.stringify(state));
  } catch {
    // Sem armazenamento: o estado continua válido apenas nesta sessão.
  }
}

/** Remove uma ocorrência da lista, sem duplicar. */
function withOccurrence(state: ReviewIgnoreState, key: string): ReviewIgnoreState {
  return {
    occurrences: state.occurrences.includes(key)
      ? state.occurrences
      : [...state.occurrences, key],
    disabled: state.disabled,
  };
}

export function ignoreOccurrence(
  state: ReviewIgnoreState,
  issue: DocumentIssue,
): ReviewIgnoreState {
  return withOccurrence(state, issueIgnoreKey(issue));
}

export function disableCheck(state: ReviewIgnoreState, code: string): ReviewIgnoreState {
  return {
    occurrences: state.occurrences,
    disabled: state.disabled.includes(code) ? state.disabled : [...state.disabled, code],
  };
}

/** Reativa todas as verificações desativadas do projeto. */
export function enableChecks(state: ReviewIgnoreState): ReviewIgnoreState {
  return { occurrences: state.occurrences, disabled: [] };
}

/** O aviso está oculto por ocorrência ignorada ou por tipo desativado. */
export function isIssueIgnored(issue: DocumentIssue, state: ReviewIgnoreState): boolean {
  if (state.disabled.includes(issue.code)) return true;
  return state.occurrences.includes(issueIgnoreKey(issue));
}

/** Avisos visíveis, na mesma ordem, sem os ignorados. */
export function filterIgnoredIssues(
  issues: DocumentIssue[],
  state: ReviewIgnoreState,
): DocumentIssue[] {
  if (state.occurrences.length === 0 && state.disabled.length === 0) return issues;
  return issues.filter((issue) => !isIssueIgnored(issue, state));
}

/** Quantas verificações textuais estão desativadas. */
export function disabledTextChecks(state: ReviewIgnoreState): number {
  return state.disabled.filter((code) => isTextCheck(code)).length;
}

/** O aviso pertence a uma verificação que pode ser desativada por inteiro. */
export function canDisableCheck(issue: DocumentIssue): boolean {
  return isTextCheck(issue.code);
}
