import path from 'node:path';

import { normalizeCodeTheme, type CodeTheme } from '@editmytex/shared';

/**
 * Arquivo do tema próprio do editMytex: tons de cinza no formato `.theme` do
 * Pandoc (palavras-chave em negrito preto, comentários em cinza itálico,
 * strings em cinza escuro, números em cinza e fundo cinza bem claro).
 */
export const GRAY_THEME_FILE = 'code-gray.theme';

/**
 * Valor de `--highlight-style` para o tema escolhido.
 *
 * `monochrome`, `pygments`, `tango`, `kate` e `haddock` são estilos do próprio
 * Pandoc; `gray` aponta para o arquivo de tema em `templates/`.
 */
export function highlightStyleValue(theme: CodeTheme, templatesDir: string): string {
  return theme === 'gray' ? path.join(templatesDir, GRAY_THEME_FILE) : theme;
}

/** Argumento do Pandoc para o tema guardado nas configurações (campo pode faltar em projetos antigos). */
export function highlightStyleArgument(value: unknown, templatesDir: string): string {
  return `--highlight-style=${highlightStyleValue(normalizeCodeTheme(value), templatesDir)}`;
}

/** `true` quando o tema é o arquivo próprio do editMytex (e não um estilo do Pandoc). */
export function themeNeedsFile(theme: CodeTheme): boolean {
  return theme === 'gray';
}
