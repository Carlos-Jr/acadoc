/**
 * Linguagens dos blocos de código.
 *
 * A lista oficial é a do contrato (`CODE_LANGUAGES`); aqui ficam só os
 * utilitários de interface: as opções do seletor (com "Texto simples" para o
 * bloco sem realce) e a validação de um id vindo do documento.
 */
import { t, CODE_LANGUAGES, type CodeLanguageId } from '@editmytex/shared';

/** Valor do seletor para o bloco sem realce (atributo `language` nulo). */
export const PLAIN_TEXT_LANGUAGE = '';
export const PLAIN_TEXT_LABEL = t('Texto simples');

/** Opções do seletor de linguagem: "Texto simples" primeiro. */
export const CODE_LANGUAGE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: PLAIN_TEXT_LANGUAGE, label: PLAIN_TEXT_LABEL },
  ...CODE_LANGUAGES.map((language) => ({ value: language.id, label: language.label })),
];

/** Aceita apenas ids de `CODE_LANGUAGES`; qualquer outro valor vira `null`. */
export function normalizeCodeLanguage(value: unknown): CodeLanguageId | null {
  const found = CODE_LANGUAGES.find((language) => language.id === value);
  return found ? found.id : null;
}

/** Nome da linguagem como aparece na interface ("Texto simples" quando nula). */
export function codeLanguageLabel(value: unknown): string {
  const language = normalizeCodeLanguage(value);
  if (!language) return PLAIN_TEXT_LABEL;
  return CODE_LANGUAGES.find((item) => item.id === language)?.label ?? PLAIN_TEXT_LABEL;
}

/** Opções do seletor a partir de uma linguagem guardada no documento. */
export function codeLanguageOptionValue(value: unknown): string {
  return normalizeCodeLanguage(value) ?? PLAIN_TEXT_LANGUAGE;
}
