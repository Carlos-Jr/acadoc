import katex from 'katex';

/**
 * Valida uma expressão LaTeX para uso com amsmath no PDF.
 *
 * A renderização com KaTeX funciona como analisador sintático; o HTML
 * resultante é descartado. O valor entregue ao editor não contém delimitadores
 * (`$`, `\[`, `\(`).
 */
export function isValidLatex(latex: string): boolean {
  const expression = latex.trim();
  if (expression === '') return false;

  try {
    katex.renderToString(expression, {
      displayMode: true,
      throwOnError: true,
      strict: 'ignore',
      trust: false,
    });
    return true;
  } catch {
    return false;
  }
}

/** Remove delimitadores que o modelo eventualmente inclua, mantendo o corpo. */
export function stripLatexDelimiters(value: string): string {
  let latex = value.trim();

  if (latex.startsWith('$$') && latex.endsWith('$$') && latex.length >= 4) {
    latex = latex.slice(2, -2).trim();
  } else if (latex.startsWith('$') && latex.endsWith('$') && latex.length >= 2) {
    latex = latex.slice(1, -1).trim();
  }

  if (latex.startsWith('\\[') && latex.endsWith('\\]')) {
    latex = latex.slice(2, -2).trim();
  } else if (latex.startsWith('\\(') && latex.endsWith('\\)')) {
    latex = latex.slice(2, -2).trim();
  }

  return latex;
}
