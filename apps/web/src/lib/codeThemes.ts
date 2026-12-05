/**
 * Temas de realce dos blocos de código.
 *
 * A lista é a mesma do contrato (`CodeTheme`) e vale para o editor e para o
 * PDF. As cores ficam em `styles/code-theme.css`, em classes `code-theme-*`,
 * para que a pré-visualização das configurações use exatamente o mesmo CSS do
 * bloco no editor. Todos os temas são para fundo claro.
 */
import type { CodeTheme } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export interface CodeThemeOption {
  value: CodeTheme;
  /** Nome mostrado nas configurações e nos testes. */
  label: string;
  /** Uma linha explicando o estilo, quando é preciso. */
  description: string;
}

export const CODE_THEME_OPTIONS: readonly CodeThemeOption[] = [
  {
    value: 'monochrome',
    label: t('Preto e branco'),
    description: t('Sem cores; as palavras-chave ficam em negrito.'),
  },
  {
    value: 'gray',
    label: t('Tons de cinza'),
    description: t('Cinzas neutros, com o mesmo contraste do texto.'),
  },
  {
    value: 'pygments',
    label: t('Pygments'),
    description: t('Verde, azul e vinho, o estilo Pygments do Pandoc.'),
  },
  {
    value: 'tango',
    label: t('Tango'),
    description: t('Azul escuro e verde oliva, o estilo Tango do Pandoc.'),
  },
  {
    value: 'kate',
    label: t('Kate'),
    description: t('Azul e vermelho vivos, o estilo Kate do Pandoc.'),
  },
  {
    value: 'haddock',
    label: t('Haddock'),
    description: t('Azul e verde suaves, o estilo Haddock do Pandoc.'),
  },
];

/** Tema usado quando o projeto ainda não escolheu (ou trouxe um valor inválido). */
export const DEFAULT_CODE_THEME: CodeTheme = 'monochrome';

/** Aceita só os temas conhecidos; qualquer outro valor cai no padrão. */
export function normalizeCodeTheme(value: unknown): CodeTheme {
  const found = CODE_THEME_OPTIONS.find((option) => option.value === value);
  return found ? found.value : DEFAULT_CODE_THEME;
}

/** Nome do tema para textos de ajuda e leitores de tela. */
export function codeThemeLabel(value: unknown): string {
  const theme = normalizeCodeTheme(value);
  return CODE_THEME_OPTIONS.find((option) => option.value === theme)?.label ?? theme;
}

/** Classes CSS do tema: `code-theme` traz os estilos comuns, a outra as cores. */
export function codeThemeClass(value: unknown): string {
  return t('code-theme code-theme-{0}', { 0: normalizeCodeTheme(value) });
}
