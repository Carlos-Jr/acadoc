import { describe, it, expect } from 'vitest';
import { latexToDoc, looksLikeLatex } from './latexToDoc.js';

const pieces = [
  '\\section{', '}', '{', '\\textbf', '\\cite[', ']', '&', '\\\\', '$', '$$', '%',
  '\\begin{itemize}', '\\item', '\\end{itemize}', '\\begin{tabular}{l}', '\\label{a:b}',
  '\\ref{', '\\href{', '\\footnote{', '\\includegraphics', '\\begin{equation}', '\\end{equation}',
  'texto', 'ção', ' ', '\n', '\n\n', '\\', '~', '--', '`', "'", '\\begin{figure}', '\\end{figure}',
  '\\url{https://x/~y}', '\\multicolumn{2}{c}{', '\\end{tabular}', '\\begin{document}', '\\end{document}',
];

describe('latexToDoc — robustez', () => {
  it('nunca lança exceção em entradas aleatórias', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let round = 0; round < 300; round += 1) {
      let text = '';
      const length = 1 + Math.floor(random() * 60);
      for (let index = 0; index < length; index += 1) {
        text += pieces[Math.floor(random() * pieces.length)] ?? '';
      }
      expect(() => latexToDoc(text)).not.toThrow();
      expect(() => looksLikeLatex(text)).not.toThrow();
    }
  });
});
