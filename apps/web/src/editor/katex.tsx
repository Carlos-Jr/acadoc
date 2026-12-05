import { useMemo } from 'react';
import katex from 'katex';
import { t } from '@editmytex/shared';

export interface LatexRender {
  html: string;
  error: string | null;
}

export function renderLatex(latex: string, displayMode = false): LatexRender {
  try {
    const html = katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      strict: false,
      output: 'html',
    });
    return { html, error: null };
  } catch (error) {
    return {
      html: '',
      error:
        error instanceof Error
          ? error.message.replace(/^KaTeX parse error:\s*/i, '')
          : t('Não foi possível exibir a equação.'),
    };
  }
}

interface KatexProps {
  latex: string;
  display?: boolean;
  className?: string;
}

/** Renderização somente-leitura de uma expressão LaTeX. */
export function Katex({ latex, display = false, className }: KatexProps) {
  const rendered = useMemo(() => renderLatex(latex, display), [latex, display]);
  if (rendered.error) {
    return (
      <span
        className={['katex-error-text', className ?? ''].filter(Boolean).join(' ')}
        title={rendered.error}
      >
        {latex || t('equação vazia')}
      </span>
    );
  }
  return (
    <span
      className={['katex-wrap', display ? 'katex-wrap--display' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  );
}
