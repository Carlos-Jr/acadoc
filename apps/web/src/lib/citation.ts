import type { BibEntry, CitationStyle } from '@editmytex/shared';
import {
  citationLabel as formatCitationLabel,
  formatCitation as formatSharedCitation,
  type CitationMode,
} from '@editmytex/shared';

export type { CitationMode };

/** Rótulo curto da referência (formato narrativo), ex.: "Vaswani et al. (2017)". */
export function citationLabel(entry: BibEntry): string {
  return formatCitationLabel(entry, 'narrative');
}

/** Texto completo com título, usado em listas auxiliares. */
export function entrySummary(entry: BibEntry): string {
  const title = entry.fields.title?.trim();
  return title ? `${citationLabel(entry)} — ${title}` : citationLabel(entry);
}

function stripParentheses(label: string): string {
  return label.startsWith('(') && label.endsWith(')') ? label.slice(1, -1) : label;
}

export interface CitationDisplay {
  text: string;
  missingKeys: string[];
}

/**
 * Texto exibido no chip de citação, conforme o estilo do projeto, o modo e a
 * localização. Usa `formatCitation` de `@editmytex/shared` para manter o mesmo
 * formato do PDF.
 */
export function citationDisplay(
  keys: string[],
  entries: BibEntry[],
  mode: CitationMode,
  locator: string | null | undefined,
  style: CitationStyle = 'abnt',
  numbers?: Map<string, number>,
): CitationDisplay {
  const missingKeys = keys.filter((key) => !entries.some((entry) => entry.key === key));
  const location = locator?.trim() || null;

  if (missingKeys.length === 0) {
    const found = keys
      .map((key) => entries.find((entry) => entry.key === key))
      .filter((entry): entry is BibEntry => Boolean(entry));
    return {
      text: formatSharedCitation(found, { mode, style, locator: location, numbers }),
      missingKeys,
    };
  }

  const labels = keys.map((key) => {
    const entry = entries.find((item) => item.key === key);
    if (!entry) return key;
    return formatSharedCitation([entry], { mode, style, locator: null, numbers });
  });

  if (style === 'ieee' || style === 'abnt-numeric') {
    return { text: labels.join(', '), missingKeys };
  }

  if (mode === 'narrative') {
    return {
      text: `${labels.join('; ')}${location ? `, ${location}` : ''}`,
      missingKeys,
    };
  }

  return {
    text: `(${labels.map(stripParentheses).join('; ')}${location ? `, ${location}` : ''})`,
    missingKeys,
  };
}
