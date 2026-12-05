/**
 * Preparação das configurações ao abrir e ao salvar o diálogo.
 *
 * O rascunho é uma cópia profunda para que "Cancelar" não altere o projeto.
 * Autores e `authorDetails` precisam andar juntos: a lista de detalhes é a
 * fonte da verdade (nome, afiliação e e-mail) e `authors` reflete os nomes.
 */
import type { AcademicInfo, AuthorDetail, DocumentSettings } from '@editmytex/shared';
import { defaultSettings, normalizeFooter } from '@editmytex/shared';
import { normalizeCodeTheme } from '../../lib/codeThemes';

export function cloneSettings(settings: DocumentSettings): DocumentSettings {
  return JSON.parse(JSON.stringify(settings)) as DocumentSettings;
}

/**
 * Completa `authorDetails` a partir de `authors` (projetos antigos tinham só
 * a lista de nomes) e descarta detalhes além dos nomes informados.
 */
export function normalizeAuthorDetails(info: AcademicInfo): AuthorDetail[] {
  const details = info.authorDetails ?? [];
  const total = Math.max(details.length, info.authors.length);
  return Array.from({ length: total }, (_, index) => {
    const detail = details[index];
    return {
      name: detail?.name || info.authors[index] || '',
      affiliation: detail?.affiliation ?? '',
      email: detail?.email ?? '',
    };
  });
}

/** Cópia do projeto pronta para edição no diálogo. */
export function prepareDraft(settings: DocumentSettings): DocumentSettings {
  const draft = cloneSettings(settings);
  const defaults = defaultSettings(draft.template, draft.info.title, draft.language);
  // Projetos antigos podem não ter os campos novos; completa com os padrões.
  draft.info = { ...defaults.info, ...draft.info };
  draft.elements = { ...defaults.elements, ...(draft.elements ?? {}) };
  draft.pretextual = { ...defaults.pretextual, ...(draft.pretextual ?? {}) };
  draft.footer = normalizeFooter(draft.footer);
  // Projetos antigos não têm o tema dos blocos de código: vale o padrão.
  draft.codeTheme = normalizeCodeTheme(draft.codeTheme);
  draft.info.authorDetails = normalizeAuthorDetails(draft.info);
  draft.info.authors = draft.info.authorDetails.map((detail) => detail.name);
  // O estilo APA deixou de ser oferecido; documentos antigos passam a usar ABNT.
  if ((draft.citationStyle as string) === 'apa') draft.citationStyle = 'abnt';
  return draft;
}

function cleanKeywords(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

/** Configurações finais enviadas à API. */
export function prepareSettingsForSave(draft: DocumentSettings): DocumentSettings {
  const details = draft.info.authorDetails
    .map((detail) => ({
      name: detail.name.trim(),
      affiliation: detail.affiliation.trim(),
      email: detail.email.trim(),
    }))
    .filter((detail) => detail.name || detail.affiliation || detail.email);

  return {
    ...draft,
    info: {
      ...draft.info,
      authors: details.map((detail) => detail.name).filter(Boolean),
      authorDetails: details,
      keywordsPt: cleanKeywords(draft.info.keywordsPt),
      keywordsEn: cleanKeywords(draft.info.keywordsEn),
    },
  };
}

/** Mantém `authors` em sincronia ao editar a lista de autores. */
export function withAuthorDetails(
  info: AcademicInfo,
  authorDetails: AuthorDetail[],
): AcademicInfo {
  return { ...info, authorDetails, authors: authorDetails.map((detail) => detail.name) };
}
