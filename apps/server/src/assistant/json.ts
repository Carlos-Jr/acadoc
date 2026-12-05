import type { AssistantMode } from '@editmytex/shared';

import { stripLatexDelimiters } from './latex.js';
import { MAIN_FIELDS } from './json-stream.js';
import { t } from '@editmytex/shared';

/** Motivo da rejeição de uma resposta do modelo. */
export type SuggestionProblem = 'json' | 'field' | 'markers' | 'latex';

export class SuggestionError extends Error {
  readonly problem: SuggestionProblem;

  constructor(problem: SuggestionProblem, message: string) {
    super(message);
    this.name = 'SuggestionError';
    this.problem = problem;
  }
}

export interface ParsedSuggestion {
  field: 'text' | 'caption' | 'latex';
  value: string;
  explanation: string | null;
}

/** Remove cercas de código e espaços ao redor da resposta do modelo. */
export function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json|latex|markdown|md)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  return trimmed;
}

/** Localiza o primeiro objeto JSON completo, tolerando texto antes/depois. */
function findJsonObject(text: string): string | null {
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (character === undefined) break;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
    } else if (character === '{') {
      depth += 1;
    } else if (character === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }

  return null;
}

function normalizeCaption(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
    .replace(/^(?:Figura|Figure|Tabela|Table|Quadro|Gráfico|Fig\.?)\s*\d*\s*[–—:-]\s*/i, '')
    .replace(/\.+$/, '')
    .trim();
}

function normalizeText(value: string): string {
  return value.trim();
}

function fieldForMode(mode: AssistantMode): ParsedSuggestion['field'] {
  return MAIN_FIELDS[mode];
}

/**
 * Converte a resposta bruta do modelo em uma sugestão. Lança `SuggestionError`
 * quando o JSON não é válido ou não tem o campo esperado.
 */
export function parseModelResponse(raw: string, mode: AssistantMode): ParsedSuggestion {
  const cleaned = stripCodeFences(raw);

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const object = findJsonObject(cleaned);
    if (object === null) {
      throw new SuggestionError('json', t('A resposta do Assistente não é um JSON válido.'));
    }
    try {
      parsed = JSON.parse(object);
    } catch {
      throw new SuggestionError('json', t('A resposta do Assistente não é um JSON válido.'));
    }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new SuggestionError('json', t('A resposta do Assistente não é um objeto JSON.'));
  }

  const field = fieldForMode(mode);
  const record = parsed as Record<string, unknown>;
  const value = record[field];
  if (typeof value !== 'string') {
    throw new SuggestionError('field', t('A resposta do Assistente não contém o campo "{field}".', { field }));
  }

  const explanationValue = record['explanation'];
  const explanation =
    typeof explanationValue === 'string' && explanationValue.trim() !== ''
      ? explanationValue.trim()
      : null;

  if (field === 'caption') {
    return { field, value: normalizeCaption(value), explanation };
  }
  if (field === 'latex') {
    return { field, value: stripLatexDelimiters(value), explanation };
  }
  return { field, value: normalizeText(value), explanation };
}
