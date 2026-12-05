/**
 * Diferenças palavra a palavra entre o trecho original e a sugestão.
 *
 * Nós protegidos (citações, referências, fórmulas, siglas e notas) aparecem
 * como partes próprias para que a interface os desenhe como chips, e não como
 * texto comum riscado ou sublinhado.
 */
import { diffSequences, tokenKey } from './tokens';
import {
  flattenOriginalTokens,
  flattenSuggestedTokens,
  markerText,
  type SerializedSelection,
} from './serialize';
import { t } from '@editmytex/shared';

export interface DiffTextPart {
  kind: 'text';
  change: 'equal' | 'removed' | 'added';
  text: string;
}

export interface DiffMarkerPart {
  kind: 'marker';
  change: 'equal' | 'removed' | 'added';
  id: number;
  description: string;
}

export type AssistantDiffPart = DiffTextPart | DiffMarkerPart;

function descriptionOf(serialized: SerializedSelection, id: number): string {
  return serialized.placeholders[String(id)] ?? t('elemento protegido');
}

export function diffAssistantText(
  serialized: SerializedSelection,
  suggestion: string,
): AssistantDiffPart[] {
  const original = flattenOriginalTokens(serialized);
  const suggested = flattenSuggestedTokens(suggestion);
  const steps = diffSequences(
    original.map((item) => item.key),
    suggested.map((token) => tokenKey(token)),
  );

  const parts: AssistantDiffPart[] = [];

  const pushText = (change: DiffTextPart['change'], text: string): void => {
    if (!text) return;
    const last = parts[parts.length - 1];
    if (last?.kind === 'text' && last.change === change) {
      parts[parts.length - 1] = { ...last, text: last.text + text };
    } else {
      parts.push({ kind: 'text', change, text });
    }
  };

  for (const step of steps) {
    if (step.type === 'equal' && step.a !== undefined) {
      const token = original[step.a]?.token ?? null;
      if (!token) continue;
      if (token.kind === 'text') {
        pushText('equal', token.text);
      } else {
        parts.push({
          kind: 'marker',
          change: 'equal',
          id: token.id,
          description: token.description,
        });
      }
      continue;
    }

    if (step.type === 'removed' && step.a !== undefined) {
      const token = original[step.a]?.token ?? null;
      if (!token) continue;
      if (token.kind === 'text') {
        pushText('removed', token.text);
      } else {
        parts.push({
          kind: 'marker',
          change: 'removed',
          id: token.id,
          description: token.description,
        });
      }
      continue;
    }

    if (step.type === 'added' && step.b !== undefined) {
      const token = suggested[step.b];
      if (!token) continue;
      if (token.kind === 'text') {
        pushText('added', token.text);
      } else if (token.kind === 'marker') {
        const known = serialized.markerNodes.has(token.id);
        if (known) {
          parts.push({
            kind: 'marker',
            change: 'added',
            id: token.id,
            description: descriptionOf(serialized, token.id),
          });
        } else {
          pushText('added', markerText(token.id));
        }
      }
    }
  }

  return parts;
}
