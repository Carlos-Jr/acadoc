import type { Acronym } from '@editmytex/shared';

/**
 * Siglas do projeto usadas pelo nó `acronym` e pelo comando "/sigla".
 *
 * A consulta vem do cliente HTTP compartilhado (`src/api/acronyms.ts`), o mesmo
 * usado pela seção de siglas da barra lateral: qualquer alteração feita lá
 * aparece imediatamente no documento, inclusive o destaque dos chips.
 */
export { useAcronyms } from '../../api/acronyms';

/** Procura a sigla pela chave no cache carregado. */
export function findAcronym(acronyms: Acronym[] | undefined, key: string): Acronym | null {
  if (!acronyms || !key) return null;
  return acronyms.find((acronym) => acronym.key === key) ?? null;
}
