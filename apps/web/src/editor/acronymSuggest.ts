/**
 * Detecta uma sigla cadastrada no texto imediatamente antes do cursor.
 *
 * Duas formas disparam a sugestão:
 * - a chave digitada ("LLM"), quando é uma palavra isolada;
 * - a forma por extenso ("Large Language Model"), quando termina no cursor.
 *
 * A sugestão é discreta: o editor mostra um botão pequeno para converter o
 * trecho no nó `acronym` (que expande a forma longa na primeira ocorrência).
 */
import type { Acronym } from '@editmytex/shared';
import { normalizeTerm } from './menus/slashCommands';
import type { AcronymSuggestion } from './menus/editorMenuStore';

const MAX_LOOKBEHIND = 120;

function boundaryBefore(text: string, index: number): boolean {
  if (index <= 0) return true;
  return !/[\p{L}\p{N}]/u.test(text[index - 1] ?? '');
}

export function detectAcronymSuggestion(
  textBeforeCursor: string,
  acronyms: Acronym[] | undefined,
  cursorPosition: number,
): AcronymSuggestion | null {
  if (!acronyms || acronyms.length === 0) return null;
  const text = textBeforeCursor.slice(-MAX_LOOKBEHIND);

  let best: AcronymSuggestion | null = null;

  for (const acronym of acronyms) {
    if (!acronym.key) continue;

    const long = acronym.long.trim();
    if (long) {
      const tail = text.slice(-long.length);
      if (
        tail.length === long.length &&
        normalizeTerm(tail) === normalizeTerm(long) &&
        boundaryBefore(text, text.length - long.length)
      ) {
        best = {
          from: cursorPosition - long.length,
          to: cursorPosition,
          acronym,
        };
      }
    }

    if (!best) {
      const match = /([\p{L}][\p{L}\p{N}-]*)$/u.exec(text);
      const word = match?.[1];
      if (word && word === acronym.key) {
        best = {
          from: cursorPosition - word.length,
          to: cursorPosition,
          acronym,
        };
      }
    }
  }

  return best;
}
