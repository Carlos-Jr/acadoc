/**
 * Busca, ordenação e filtros dos painéis da barra lateral.
 *
 * Funções puras para que os painéis fiquem pequenos e as regras possam ser
 * testadas sem renderização.
 */
import type { Acronym, BibEntry, BibEntryType, ImageAsset } from '@editmytex/shared';

/** Minúsculas e sem acentos, para comparar buscas. */
export function normalizeForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function matchesQuery(haystack: string, query: string): boolean {
  const needle = normalizeForSearch(query);
  if (!needle) return true;
  return normalizeForSearch(haystack).includes(needle);
}

// --- Imagens --------------------------------------------------------------

export type ImageSort = 'name' | 'date';

export function filterImages(
  images: ImageAsset[],
  query: string,
  sort: ImageSort,
): ImageAsset[] {
  const filtered = images.filter((image) =>
    matchesQuery(`${image.filename} ${image.defaultCaption} ${image.defaultLabel}`, query),
  );

  return [...filtered].sort((a, b) => {
    if (sort === 'name') {
      return a.filename.localeCompare(b.filename, 'pt-BR');
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

// --- Bibliografia ---------------------------------------------------------

export type BibSort = 'author' | 'year' | 'recent';
export type BibFilter = 'all' | 'cited' | 'uncited';

function entryLabel(entry: BibEntry): string {
  const author = entry.fields.author ?? entry.fields.editor ?? '';
  const year = entry.fields.year ?? '';
  return `${author} ${year} ${entry.fields.title ?? ''} ${entry.key}`;
}

export function filterBibliography(
  entries: BibEntry[],
  options: {
    query: string;
    sort: BibSort;
    filter: BibFilter;
    citationCounts?: Map<string, number>;
  },
): BibEntry[] {
  const counts = options.citationCounts ?? new Map<string, number>();

  const filtered = entries.filter((entry) => {
    if (options.filter === 'cited' && (counts.get(entry.key) ?? 0) === 0) return false;
    if (options.filter === 'uncited' && (counts.get(entry.key) ?? 0) > 0) return false;
    return matchesQuery(entryLabel(entry), options.query);
  });

  return [...filtered].sort((a, b) => {
    if (options.sort === 'recent') return b.createdAt.localeCompare(a.createdAt);
    if (options.sort === 'year') {
      const yearA = Number(a.fields.year ?? 0) || 0;
      const yearB = Number(b.fields.year ?? 0) || 0;
      if (yearA !== yearB) return yearB - yearA;
      return entryLabel(a).localeCompare(entryLabel(b), 'pt-BR');
    }
    return entryLabel(a).localeCompare(entryLabel(b), 'pt-BR');
  });
}

/** Agrupa por tipo preservando a ordem recebida. */
export function groupByType(
  entries: BibEntry[],
): Array<{ type: BibEntryType; entries: BibEntry[] }> {
  const groups = new Map<BibEntryType, BibEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.type);
    if (list) list.push(entry);
    else groups.set(entry.type, [entry]);
  }
  return [...groups.entries()].map(([type, list]) => ({ type, entries: list }));
}

// --- Siglas ---------------------------------------------------------------

export function filterAcronyms(acronyms: Acronym[], query: string): Acronym[] {
  return acronyms
    .filter((acronym) => matchesQuery(`${acronym.key} ${acronym.long}`, query))
    .sort((a, b) => a.key.localeCompare(b.key, 'pt-BR'));
}
