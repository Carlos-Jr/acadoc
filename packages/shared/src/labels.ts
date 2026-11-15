/**
 * Normalização e validação de labels de figuras, tabelas e equações.
 *
 * Os labels são usados nas referências cruzadas e nos comandos `\label`/`\ref`
 * do LaTeX. Por isso só podem conter letras minúsculas sem acento, dígitos e
 * hífens, sempre começando pelo prefixo do tipo.
 */

export type LabelPrefix = 'fig' | 'tab' | 'eq';

const VALID_LABEL = /^(?:fig|tab|eq)-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Gera um label a partir de um texto livre.
 *
 * Exemplos:
 * - `slugLabel('fig', 'Arquitetura do Sistema')` → `fig-arquitetura-do-sistema`
 * - `slugLabel('tab', 'Ação')` → `tab-acao`
 * - `slugLabel('eq', 'Energia')` → `eq-energia`
 */
export function slugLabel(prefix: LabelPrefix, text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return `${prefix}-${slug || 'sem-titulo'}`;
}

/** Indica se o texto é um label válido (`fig-`, `tab-` ou `eq-`). */
export function isValidLabel(label: string): boolean {
  return VALID_LABEL.test(label);
}
