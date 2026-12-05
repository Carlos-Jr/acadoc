/**
 * Seletor do tema dos blocos de código.
 *
 * Cada opção mostra o mesmo trecho de Python com as classes `hljs-*` usadas no
 * editor, dentro da classe do tema: a pré-visualização é HTML/CSS e usa
 * exatamente as cores que o bloco terá no texto.
 */
import type { CodeTheme } from '@editmytex/shared';
import { CODE_THEME_OPTIONS, codeThemeClass, normalizeCodeTheme } from '../../lib/codeThemes';
import './settings-extra.css';
import { t } from '@editmytex/shared';

interface PreviewToken {
  text: string;
  /** Classe `hljs-*` do token; sem classe, texto comum do código. */
  className?: string;
}

/** Duas linhas de Python bastam para mostrar cores, negrito e comentário. */
const PREVIEW_LINES: PreviewToken[][] = [
  [
    { text: 'def', className: 'hljs-keyword' },
    { text: ' media' },
    { text: '(v)', className: 'hljs-params' },
    { text: ':' },
  ],
  [
    { text: '    ' },
    { text: 'return', className: 'hljs-keyword' },
    { text: ' ' },
    { text: 'sum', className: 'hljs-built_in' },
    { text: t('(v) / ') },
    { text: '2', className: 'hljs-number' },
    { text: '  ' },
    { text: '# média', className: 'hljs-comment' },
  ],
];

export function CodeThemePreview({ theme }: { theme: CodeTheme }) {
  return (
    <pre className={`code-preview ${codeThemeClass(theme)}`} aria-hidden="true">
      <code>
        {PREVIEW_LINES.map((line, lineIndex) => (
          <span key={lineIndex} className="code-preview__line">
            {line.map((token, tokenIndex) =>
              token.className ? (
                <span key={tokenIndex} className={token.className}>
                  {token.text}
                </span>
              ) : (
                <span key={tokenIndex}>{token.text}</span>
              ),
            )}
          </span>
        ))}
      </code>
    </pre>
  );
}

export interface CodeThemePickerProps {
  value: CodeTheme;
  onChange: (theme: CodeTheme) => void;
}

/** Cartões com uma pré-visualização cada; um só tema pode ficar marcado. */
export function CodeThemePicker({ value, onChange }: CodeThemePickerProps) {
  const current = normalizeCodeTheme(value);

  return (
    <div className="code-theme-picker" role="radiogroup" aria-label={t('Tema dos blocos de código')}>
      {CODE_THEME_OPTIONS.map((option) => {
        const checked = option.value === current;
        return (
          <label
            key={option.value}
            className={['code-theme-option', checked ? 'code-theme-option--checked' : '']
              .filter(Boolean)
              .join(' ')}
            data-theme={option.value}
          >
            <input
              type="radio"
              name="code-theme"
              value={option.value}
              checked={checked}
              onChange={() => onChange(option.value)}
            />
            <span className="code-theme-option__name">{option.label}</span>
            <CodeThemePreview theme={option.value} />
          </label>
        );
      })}
    </div>
  );
}
