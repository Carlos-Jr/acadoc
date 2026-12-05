/** Ferramentas de siglas do chat do Assistente. */
import type { DatabaseSync } from 'node:sqlite';
import type { Acronym } from '@editmytex/shared';

import { findAcronymByKey, insertAcronym, listAcronyms } from '../../db/acronyms.js';
import { acronymInputSchema } from '../../http/schemas.js';

export interface AcronymSummary {
  sigla: string;
  significado: string;
}

export function listAcronymSummaries(db: DatabaseSync, projectId: string): AcronymSummary[] {
  return listAcronyms(db, projectId).map((acronym) => ({
    sigla: acronym.key,
    significado: acronym.long,
  }));
}

export interface AddedAcronym {
  acronym: Acronym;
  /** false quando a sigla já existia no projeto (devolve a existente). */
  created: boolean;
}

/**
 * Inclui uma sigla com a mesma validação e a mesma regra de unicidade da rota
 * REST. Sigla já existente (sem diferenciar maiúsculas) devolve a existente.
 */
export function addAcronym(
  db: DatabaseSync,
  projectId: string,
  key: string,
  long: string,
): AddedAcronym {
  const parsed = acronymInputSchema.parse({ key, long });

  const existing = findAcronymByKey(db, projectId, parsed.key);
  if (existing) return { acronym: existing, created: false };

  try {
    const acronym = insertAcronym(db, {
      projectId,
      key: parsed.key,
      long: parsed.long,
    });
    return { acronym, created: true };
  } catch (error) {
    // Duas chamadas simultâneas podem esbarrar na restrição UNIQUE: a sigla
    // existente é o resultado correto.
    if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
      const raced = findAcronymByKey(db, projectId, parsed.key);
      if (raced) return { acronym: raced, created: false };
    }
    throw error;
  }
}
