import { describe, expect, it } from 'vitest';
import type { ChapterContent, DocMark, DocNode } from '../types.js';
import { collectLabels, docToMarkdown } from '../markdown/docToMarkdown.js';
import {
  latexPlainText,
  latexToDoc,
  looksLikeLatex,
  normalizeLatexLabel,
  shouldConvertLatexClipboard,
  type LatexToDocOptions,
} from './latexToDoc.js';

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------

function blocks(latex: string, options?: LatexToDocOptions): DocNode[] {
  return latexToDoc(latex, options).doc.content ?? [];
}

function first(latex: string, options?: LatexToDocOptions): DocNode {
  const content = blocks(latex, options);
  expect(content.length).toBeGreaterThan(0);
  return content[0]!;
}

function text(value: string, marks?: DocMark[]): DocNode {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

function walk(nodes: DocNode[], visit: (node: DocNode) => void): void {
  for (const node of nodes) {
    visit(node);
    if (node.content) walk(node.content, visit);
  }
}

function find(nodes: DocNode[], type: string): DocNode[] {
  const found: DocNode[] = [];
  walk(nodes, (node) => {
    if (node.type === type) found.push(node);
  });
  return found;
}

function flatText(nodes: DocNode[]): string {
  let out = '';
  walk(nodes, (node) => {
    if (node.type === 'text') out += node.text ?? '';
  });
  return out;
}

function paragraphText(latex: string, options?: LatexToDocOptions): string {
  return flatText(blocks(latex, options));
}

// ---------------------------------------------------------------------------
// Detecção
// ---------------------------------------------------------------------------

describe('looksLikeLatex', () => {
  it('reconhece comandos e ambientes de LaTeX', () => {
    expect(looksLikeLatex('\\section{Introdução}')).toBe(true);
    expect(looksLikeLatex('Um texto com \\textbf{negrito}.')).toBe(true);
    expect(looksLikeLatex('Veja \\cite{silva2020}.')).toBe(true);
    expect(looksLikeLatex('\\begin{itemize}\n\\item A\n\\end{itemize}')).toBe(true);
    expect(looksLikeLatex('\\begin{center}Texto\\end{center}')).toBe(true);
    expect(looksLikeLatex('\\documentclass{article}')).toBe(true);
    expect(looksLikeLatex('Como em $\\alpha + \\beta$...')).toBe(true);
    expect(looksLikeLatex('$$E = mc^2$$')).toBe(true);
    expect(looksLikeLatex('\\[ x^2 \\]')).toBe(true);
  });

  it('não converte texto comum com símbolos isolados', () => {
    expect(looksLikeLatex('O produto custa $ 100 e o desconto é 5%.')).toBe(false);
    expect(looksLikeLatex('100% de aproveitamento')).toBe(false);
    expect(looksLikeLatex('C:\\Users\\Maria\\Documentos')).toBe(false);
    expect(looksLikeLatex('Uma barra \\ no meio do texto')).toBe(false);
    expect(looksLikeLatex('% apenas uma linha comentada')).toBe(false);
    expect(looksLikeLatex('A fórmula $x^2$ é simples.')).toBe(false);
    expect(looksLikeLatex('Texto normal, sem nada de especial.')).toBe(false);
    expect(looksLikeLatex('')).toBe(false);
    expect(looksLikeLatex('   ')).toBe(false);
  });

  it('reconhece um trecho de dissertação', () => {
    const trecho = String.raw`
      \chapter{Introdução}
      Segundo \citet{silva2020}, o método \emph{funciona} bem.
    `;
    expect(looksLikeLatex(trecho)).toBe(true);
  });
});

describe('shouldConvertLatexClipboard', () => {
  it('converte quando só há texto LaTeX', () => {
    expect(shouldConvertLatexClipboard({ text: '\\section{Introdução}' })).toBe(true);
  });

  it('converte quando o HTML não tem texto (metadados do Overleaf)', () => {
    expect(
      shouldConvertLatexClipboard({
        text: '\\section{Introdução}',
        html: '<meta charset="utf-8">',
      }),
    ).toBe(true);
  });

  it('mantém o comportamento quando o HTML rico não é LaTeX', () => {
    expect(
      shouldConvertLatexClipboard({
        text: '\\section{Introdução}',
        html: '<p><strong>Introdução</strong> de um documento do Word</p>',
      }),
    ).toBe(false);
  });

  it('ignora texto comum', () => {
    expect(shouldConvertLatexClipboard({ text: 'Olá, mundo!', html: '<p>Olá, mundo!</p>' })).toBe(
      false,
    );
  });
});

// ---------------------------------------------------------------------------
// Títulos
// ---------------------------------------------------------------------------

describe('latexToDoc — títulos', () => {
  it('desloca os títulos para o mais alto virar nível 2', () => {
    const nodes = blocks(`
      \\chapter{Capítulo}
      \\section{Seção}
      \\subsection{Subseção}
      \\subsubsection{Subsubseção}
    `);
    expect(nodes.map((node) => [node.type, node.attrs?.level, flatText(node.content ?? [])])).toEqual([
      ['heading', 2, 'Capítulo'],
      ['heading', 3, 'Seção'],
      ['heading', 4, 'Subseção'],
      ['heading', 4, 'Subsubseção'],
    ]);
  });

  it('nunca deixa um título colado no nível 1 do capítulo', () => {
    const nodes = blocks('\\chapter{Introdução}\n\\section{Contexto}');
    expect(nodes.map((node) => node.attrs?.level)).toEqual([2, 3]);
    expect(nodes.every((node) => (node.attrs?.level as number) >= 2)).toBe(true);
  });

  it('sobe os níveis quando o trecho começa em subsection', () => {
    const nodes = blocks('\\subsection{Detalhes}\n\\subsubsection{Minúcias}');
    expect(nodes.map((node) => node.attrs?.level)).toEqual([2, 3]);
  });

  it('limita o nível mais profundo em 4', () => {
    const nodes = blocks('\\chapter{Capítulo}\n\\section{Seção}\n\\subsection{Sub}\n\\subsubsection{Subsub}');
    expect(nodes.map((node) => node.attrs?.level)).toEqual([2, 3, 4, 4]);
  });

  it('trata as versões com asterisco da mesma forma', () => {
    const nodes = blocks('\\section*{Agradecimentos}\n\\subsection*{Detalhes}');
    expect(nodes.map((node) => node.attrs?.level)).toEqual([2, 3]);
    expect(flatText(nodes[0]?.content ?? [])).toBe('Agradecimentos');
  });

  it('usa o nível 2 para section mesmo sem chapter', () => {
    expect(first('\\section{Introdução}').attrs?.level).toBe(2);
  });

  it('normaliza o \\label logo depois do título', () => {
    const nodes = blocks(`
      \\section{Metodologia}\\label{sec:metodologia}
      \\subsection{Coleta}\\label{chap:coleta}
    `);
    expect(nodes[0]?.attrs?.label).toBe('sec-metodologia');
    expect(nodes[1]?.attrs?.label).toBe('sec-coleta');
  });

  it('gera rótulos únicos a partir do título', () => {
    const nodes = blocks('\\section{Introdução}\n\\section{Introdução}');
    expect(nodes.map((node) => node.attrs?.label)).toEqual([
      'sec-introducao',
      'sec-introducao-2',
    ]);
  });

  it('evita rótulos já usados no projeto', () => {
    const nodes = blocks('\\section{Introdução}\\label{sec:introducao}', {
      existingLabels: ['sec-introducao'],
    });
    expect(nodes[0]?.attrs?.label).toBe('sec-introducao-2');
  });

  it('mantém a formatação dentro do título', () => {
    const heading = first('\\section{A \\textbf{grande} ideia}');
    expect(heading.content?.[1]).toEqual(text('grande', [{ type: 'bold' }]));
    expect(heading.attrs?.label).toBe('sec-a-grande-ideia');
  });
});

// ---------------------------------------------------------------------------
// Parágrafos, comentários e quebras
// ---------------------------------------------------------------------------

describe('latexToDoc — parágrafos', () => {
  it('separa parágrafos por linha em branco e por \\par', () => {
    const nodes = blocks('Primeiro parágrafo.\n\nSegundo parágrafo.\\par Terceiro parágrafo.');
    expect(nodes.map((node) => flatText(node.content ?? []))).toEqual([
      'Primeiro parágrafo.',
      'Segundo parágrafo.',
      'Terceiro parágrafo.',
    ]);
  });

  it('transforma \\\\ em quebra de linha', () => {
    const node = first('Primeira linha \\\\ segunda linha');
    expect(node.content).toEqual([
      text('Primeira linha '),
      { type: 'hardBreak' },
      text('segunda linha'),
    ]);
  });

  it('remove comentários e preserva \\%', () => {
    const nodes = blocks('Texto com 95\\% de acerto. % comentário ignorado\nOutra linha');
    expect(flatText(nodes)).toBe('Texto com 95% de acerto. Outra linha');
  });

  it('não remove comentários dentro de verbatim', () => {
    const nodes = blocks('\\begin{verbatim}\n100% puro\n\\end{verbatim}');
    expect(nodes[0]?.type).toBe('codeBlock');
    expect(flatText(nodes)).toBe('100% puro');
  });
});

// ---------------------------------------------------------------------------
// Formatação e escapes
// ---------------------------------------------------------------------------

describe('latexToDoc — formatação', () => {
  it('converte negrito, itálico, ênfase e sublinhado', () => {
    const node = first('\\textbf{a} \\textit{b} \\emph{c} \\underline{d}');
    expect(node.content).toEqual([
      text('a', [{ type: 'bold' }]),
      text(' '),
      text('b', [{ type: 'italic' }]),
      text(' '),
      text('c', [{ type: 'italic' }]),
      text(' '),
      text('d', [{ type: 'underline' }]),
    ]);
  });

  it('converte monoespaçado, sobrescrito e subscrito', () => {
    const node = first('\\texttt{código} x\\textsuperscript{2} H\\textsubscript{2}O');
    expect(node.content).toEqual([
      text('código', [{ type: 'code' }]),
      text(' x'),
      text('2', [{ type: 'superscript' }]),
      text(' H'),
      text('2', [{ type: 'subscript' }]),
      text('O'),
    ]);
  });

  it('aceita declarações de grupo ({\\bf …}, {\\it …})', () => {
    const node = first('{\\bf negrito} e {\\it itálico}');
    expect(node.content).toEqual([
      text('negrito', [{ type: 'bold' }]),
      text(' e '),
      text('itálico', [{ type: 'italic' }]),
    ]);
  });

  it('converte \\url e \\href em links', () => {
    const node = first('Veja \\url{https://exemplo.com} e \\href{https://editmytex.dev}{o site}.');
    expect(node.content).toEqual([
      text('Veja '),
      text('https://exemplo.com', [{ type: 'link', attrs: { href: 'https://exemplo.com' } }]),
      text(' e '),
      text('o site', [{ type: 'link', attrs: { href: 'https://editmytex.dev' } }]),
      text('.'),
    ]);
  });

  it('não altera o endereço de um link', () => {
    const node = first('\\url{https://exemplo.com/~maria/a_b?x=1&y=2}');
    const link = node.content?.[0]?.marks?.find((mark) => mark.type === 'link');
    expect(link?.attrs?.href).toBe('https://exemplo.com/~maria/a_b?x=1&y=2');
    expect(node.content?.[0]?.text).toBe('https://exemplo.com/~maria/a_b?x=1&y=2');
  });

  it('converte acentos e símbolos escapados', () => {
    expect(paragraphText("\\'a \\~a \\^e \\c{c} \\\"o")).toBe('á ã ê ç ö');
    expect(paragraphText('\\& \\% \\$ \\# \\_ \\{ \\}')).toBe('& % $ # _ { }');
    expect(paragraphText('\\ldots')).toBe('…');
    expect(paragraphText('\\LaTeX')).toBe('LaTeX');
  });

  it('converte travessões, aspas curvas e espaço não separável', () => {
    expect(paragraphText('a -- b --- c')).toBe('a – b — c');
    expect(paragraphText('``aspas\'\' simples ``outra\'\'')).toBe('“aspas” simples “outra”');
    expect(paragraphText('Figura~1')).toBe('Figura\u00A01');
  });
});

// ---------------------------------------------------------------------------
// Matemática
// ---------------------------------------------------------------------------

describe('latexToDoc — matemática', () => {
  it('converte $…$ e \\(…\\) em equação inline', () => {
    const node = first('A energia é $E = mc^2$ e também \\(a + b\\).');
    const maths = find(node.content ?? [], 'mathInline');
    expect(maths.map((match) => match.attrs?.latex)).toEqual(['E = mc^2', 'a + b']);
  });

  it('mantém o $ sem fechamento como texto', () => {
    expect(paragraphText('Custa $ 100')).toBe('Custa $ 100');
  });

  it('converte $$…$$ e \\[…\\] em equação de bloco', () => {
    const nodes = blocks('$$E = mc^2$$\n\n\\[ a + b = c \\]');
    expect(nodes.map((node) => node.type)).toEqual(['mathBlock', 'mathBlock']);
    expect(nodes[0]?.attrs?.latex).toBe('E = mc^2');
    expect(nodes[1]?.attrs?.latex).toBe('a + b = c');
  });

  it('converte equation e equation* com label', () => {
    const node = first(
      '\\begin{equation}\\label{eq:energia}\nE = mc^2\n\\end{equation}',
    );
    expect(node.type).toBe('mathBlock');
    expect(node.attrs).toEqual({ latex: 'E = mc^2', label: 'eq-energia' });
  });

  it('embrulha align em aligned e gather em gathered', () => {
    const align = first('\\begin{align}\na &= b \\\\\nc &= d\n\\end{align}');
    expect(align.attrs?.latex).toBe('\\begin{aligned}\na &= b \\\\\nc &= d\n\\end{aligned}');

    const gather = first('\\begin{gather}\na = b \\\\\nc = d\n\\end{gather}');
    expect(gather.attrs?.latex).toBe('\\begin{gathered}\na = b \\\\\nc = d\n\\end{gathered}');
  });

  it('remove \\nonumber e \\notag', () => {
    const node = first('\\begin{equation}\na = b \\nonumber \\notag\n\\end{equation}');
    expect(node.attrs?.latex).toBe('a = b');
  });

  it('mantém equações multline e align* como blocos', () => {
    const nodes = blocks('\\begin{multline}\na + b + c \\\\\n+ d\n\\end{multline}\n\\begin{align*}x &= 1\\end{align*}');
    expect(nodes).toHaveLength(2);
    expect(nodes[0]?.type).toBe('mathBlock');
    expect(nodes[0]?.attrs?.latex).toBe('\\begin{gathered}\na + b + c \\\\\n+ d\n\\end{gathered}');
    expect(nodes[1]?.attrs?.label).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Citações e referências cruzadas
// ---------------------------------------------------------------------------

describe('latexToDoc — citações', () => {
  it('converte \\cite e \\citep em citação parentética', () => {
    const node = first('Como em \\cite{silva2020} e \\citep[p. 10]{knuth1984}.');
    const citations = find(node.content ?? [], 'citation');
    expect(citations[0]?.attrs).toEqual({
      keys: ['silva2020'],
      mode: 'parenthetical',
      locator: null,
    });
    expect(citations[1]?.attrs).toEqual({
      keys: ['knuth1984'],
      mode: 'parenthetical',
      locator: 'p. 10',
    });
  });

  it('aceita espaço entre o comando e o argumento', () => {
    const node = first('Como em \\cite [p. 10]{knuth1984}.');
    expect(find(node.content ?? [], 'citation')[0]?.attrs?.locator).toBe('p. 10');
  });

  it('converte \\citet e \\textcite em citação narrativa', () => {
    const node = first('\\citet{silva2020} afirma que \\textcite[p. 2]{knuth1984} mostra.');
    const citations = find(node.content ?? [], 'citation');
    expect(citations.map((citation) => citation.attrs?.mode)).toEqual([
      'narrative',
      'narrative',
    ]);
    expect(citations[1]?.attrs?.locator).toBe('p. 2');
  });

  it('separa várias chaves por vírgula', () => {
    const node = first('\\cite{silva2020, knuth1984,lamport1994}');
    expect(find(node.content ?? [], 'citation')[0]?.attrs?.keys).toEqual([
      'silva2020',
      'knuth1984',
      'lamport1994',
    ]);
  });

  it('cria o nó mesmo quando a chave não existe, sem aviso extra na colagem', () => {
    const result = latexToDoc('\\cite{silva2020, ausente}');
    const citation = find(result.doc.content ?? [], 'citation')[0];
    expect(citation?.attrs?.keys).toEqual(['silva2020', 'ausente']);
  });

  it('cria os nós mesmo quando a chave não existe', () => {
    const node = first('\\cite{naoexiste}');
    expect(find(node.content ?? [], 'citation')).toHaveLength(1);
  });
});

describe('latexToDoc — referências cruzadas', () => {
  it('converte fig:, tab:, eq: e sec:/chap: nos rótulos do projeto', () => {
    const node = first(
      'Ver \\ref{fig:arquitetura}, \\autoref{tab:dados}, \\eqref{eq:energia} e \\cref{sec:metodos}.',
    );
    const refs = find(node.content ?? [], 'crossRef');
    expect(refs.map((ref) => ref.attrs?.target)).toEqual([
      'fig-arquitetura',
      'tab-dados',
      'eq-energia',
      'sec-metodos',
    ]);
  });

  it('usa o tipo declarado no \\label do próprio trecho', () => {
    const nodes = blocks(`
      \\begin{equation}\\label{minhaformula}x = 1\\end{equation}
      Como em \\ref{minhaformula}.
    `);
    expect(nodes[0]?.attrs?.label).toBe('eq-minhaformula');
    expect(find(nodes[1]?.content ?? [], 'crossRef')[0]?.attrs?.target).toBe('eq-minhaformula');
  });

  it('não duplica o nome do tipo exibido pelo nó', () => {
    const node = first('A Figura~\\ref{fig:arquitetura} mostra e a Tabela \\ref{tab:dados} lista.');
    const texts = node.content?.filter((child) => child.type === 'text') ?? [];
    expect(texts.map((child) => child.text)).toEqual(['A ', ' mostra e a ', ' lista.']);
    expect(find(node.content ?? [], 'crossRef')).toHaveLength(2);
  });

  it('mantém o nome quando o tipo não corresponde', () => {
    const node = first('O método \\ref{fig:arquitetura} acima.');
    expect(flatText(node.content ?? [])).toBe('O método  acima.');
  });

  it('separa várias referências em um único comando', () => {
    const node = first('Veja \\cref{fig:arquitetura, tab:dados}.');
    expect(find(node.content ?? [], 'crossRef').map((ref) => ref.attrs?.target)).toEqual([
      'fig-arquitetura',
      'tab-dados',
    ]);
  });
});

// ---------------------------------------------------------------------------
// Listas, citações longas e notas
// ---------------------------------------------------------------------------

describe('latexToDoc — listas e citações longas', () => {
  it('converte itemize e enumerate aninhados', () => {
    const nodes = blocks(`
      \\begin{itemize}
        \\item Primeiro
        \\item Segundo
        \\begin{enumerate}
          \\item Aninhado
          \\item Outro
        \\end{enumerate}
      \\end{itemize}
    `);
    const list = nodes[0];
    expect(list?.type).toBe('bulletList');
    expect(list?.content).toHaveLength(2);
    expect(list?.content?.[1]?.content?.[1]?.type).toBe('orderedList');
    expect(list?.content?.[1]?.content?.[1]?.content).toHaveLength(2);
  });

  it('respeita o início do enumerate', () => {
    const list = first('\\begin{enumerate}[start=3]\\item Três\\item Quatro\\end{enumerate}');
    expect(list.type).toBe('orderedList');
    expect(list.attrs?.start).toBe(3);
  });

  it('converte quote e quotation em citação longa', () => {
    const node = first('\\begin{quote}\nUma frase citada.\n\\end{quote}');
    expect(node.type).toBe('blockquote');
    expect(flatText(node.content ?? [])).toBe('Uma frase citada.');
  });

  it('converte verbatim e lstlisting em bloco de código', () => {
    const nodes = blocks(`
      \\begin{verbatim}
      def soma(a, b):
          return a + b
      \\end{verbatim}
      \\begin{lstlisting}[language=Python]
      print("olá")
      \\end{lstlisting}
    `);
    expect(nodes.map((node) => node.type)).toEqual(['codeBlock', 'codeBlock']);
    expect(flatText(nodes[0]?.content ?? [])).toBe('def soma(a, b):\n    return a + b');
    // A sintaxe do LaTeX vira o id do contrato; verbatim fica sem linguagem.
    expect(nodes[0]?.attrs).toEqual({ language: null, lineNumbers: false });
    expect(nodes[1]?.attrs?.language).toBe('python');
  });

  it('traduz os nomes de linguagem do lstlisting para os ids do contrato', () => {
    const cases: [string, string | null][] = [
      ['Python', 'python'],
      ['py', 'python'],
      ['C++', 'cpp'],
      ['cpp', 'cpp'],
      ['Matlab', 'matlab'],
      ['sh', 'bash'],
      ['Shell', 'bash'],
      ['SQL', 'sql'],
      ['R', 'r'],
      ['JavaScript', 'javascript'],
      ['TS', 'typescript'],
      ['tex', 'latex'],
      ['HTML', 'xml'],
      ['yml', 'yaml'],
      ['Fortran90', 'fortran'],
      ['cobol', null],
    ];

    for (const [name, expected] of cases) {
      const nodes = blocks(`\\begin{lstlisting}[language=${name}]\nx\n\\end{lstlisting}`);
      expect(nodes[0]?.attrs?.language, name).toBe(expected);
    }
  });

  it('numera as linhas com numbers=left (lstlisting) e linenos (minted)', () => {
    const listing = blocks('\\begin{lstlisting}[language=Python,numbers=left]\nprint(1)\n\\end{lstlisting}');
    expect(listing[0]?.attrs).toEqual({ language: 'python', lineNumbers: true });

    const minted = blocks('\\begin{minted}[linenos]{python}\nprint(1)\n\\end{minted}');
    expect(minted[0]?.attrs).toEqual({ language: 'python', lineNumbers: true });

    const semNumeros = blocks('\\begin{lstlisting}[language=Python,numbers=none]\nprint(1)\n\\end{lstlisting}');
    expect(semNumeros[0]?.attrs).toEqual({ language: 'python', lineNumbers: false });
  });

  it('converte minted com a linguagem entre chaves', () => {
    const nodes = blocks('\\begin{minted}{c++}\nint main() {}\n\\end{minted}');
    expect(nodes[0]?.attrs).toEqual({ language: 'cpp', lineNumbers: false });
    expect(flatText(nodes[0]?.content ?? [])).toBe('int main() {}');
  });

  it('converte \\footnote em nota de rodapé', () => {
    const node = first('Texto com nota\\footnote{Uma observação com \\emph{ênfase}.}.');
    expect(node.content?.find((child) => child.type === 'footnote')?.attrs).toEqual({
      text: 'Uma observação com ênfase.',
    });
  });
});

// ---------------------------------------------------------------------------
// Tabelas e figuras
// ---------------------------------------------------------------------------

describe('latexToDoc — tabelas', () => {
  it('converte tabular com cabeçalho, legenda e rótulo', () => {
    const node = first(`
      \\begin{table}[htbp]
        \\caption{Resultados por métrica}
        \\label{tab:resultados}
        \\begin{tabular}{|l|c|}
          \\hline
          Métrica & Valor \\\\
          \\hline
          Acurácia & 95\\% \\\\
          \\hline
        \\end{tabular}
      \\end{table}
    `);
    expect(node.type).toBe('table');
    expect(node.attrs?.caption).toBe('Resultados por métrica');
    expect(node.attrs?.label).toBe('tab-resultados');
    expect(node.attrs?.variant).toBe('table');
    expect(node.content?.map((row) => row.type)).toEqual(['tableRow', 'tableRow']);
    expect(node.content?.[0]?.content?.map((cell) => cell.type)).toEqual([
      'tableHeader',
      'tableHeader',
    ]);
    expect(flatText([node.content?.[1]?.content?.[1] ?? { type: 'text' }])).toBe('95%');
  });

  it('converte tabular solto em tabela', () => {
    const node = first('\\begin{tabular}{ll}\na & b \\\\\nc & d \\\\\n\\end{tabular}');
    expect(node.type).toBe('table');
    expect(node.content).toHaveLength(2);
  });

  it('ignora booktabs e simplifica multicolumn', () => {
    const node = first(`
      \\begin{tabular}{lll}
        \\toprule
        \\multicolumn{2}{c}{Grupo} & Total \\\\
        \\midrule
        a & b & c \\\\
        \\bottomrule
      \\end{tabular}
    `);
    const header = node.content?.[0]?.content ?? [];
    expect(flatText(header[0]?.content ?? [])).toBe('Grupo');
    expect(flatText(header[1]?.content ?? [])).toBe('Total');
  });

  it('aproveita a fonte declarada', () => {
    const node = first(`
      \\begin{table}
        \\caption{Dados}
        \\fonte{Elaborado pelo autor}
        \\begin{tabular}{ll}a & b \\\\\\end{tabular}
      \\end{table}
    `);
    expect(node.attrs?.source).toBe('Elaborado pelo autor');
  });
});

describe('latexToDoc — figuras', () => {
  it('cria um nó figure sem imagem, com legenda, rótulo e largura', () => {
    const result = latexToDoc(`
      \\begin{figure}[htbp]
        \\centering
        \\includegraphics[width=0.6\\linewidth]{arquitetura.png}
        \\caption{Arquitetura do sistema}
        \\label{fig:arquitetura}
      \\end{figure}
    `);
    const figure = result.doc.content?.[0];
    expect(figure?.type).toBe('figure');
    expect(figure?.attrs).toEqual({
      imageId: '',
      caption: 'Arquitetura do sistema',
      label: 'fig-arquitetura',
      width: 60,
      source: '',
    });
  });

  it('usa 80% quando a largura não é informada e aceita \\textwidth', () => {
    const padrao = first('\\begin{figure}\\includegraphics{foto.png}\\caption{Foto}\\end{figure}');
    expect(padrao.attrs?.width).toBe(80);

    const largura = first(
      '\\begin{figure}\\includegraphics[width=\\textwidth]{foto.png}\\caption{Foto}\\end{figure}',
    );
    expect(largura.attrs?.width).toBe(100);

    const fracao = first(
      '\\begin{figure}\\includegraphics[width=0.35\\textwidth]{foto.png}\\caption{Foto}\\end{figure}',
    );
    expect(fracao.attrs?.width).toBe(35);
  });

  it('gera o rótulo a partir da legenda quando o trecho não traz \\label', () => {
    const node = first('\\begin{figure}\\includegraphics{a.png}\\caption{Curva de aprendizado}\\end{figure}');
    expect(node.attrs?.label).toBe('fig-curva-de-aprendizado');
  });

  it('mantém a formatação da legenda como texto', () => {
    const node = first(
      '\\begin{figure}\\includegraphics{a.png}\\caption{Curva \\textbf{final}}\\end{figure}',
    );
    expect(node.attrs?.caption).toBe('Curva final');
  });

  it('cria a figura a partir de um includegraphics solto no texto', () => {
    const nodes = blocks('Veja a seguir.\n\n\\includegraphics[width=0.5\\linewidth]{imagem.png}');
    expect(nodes.map((node) => node.type)).toEqual(['paragraph', 'figure']);
    expect(nodes[1]?.attrs).toEqual({
      imageId: '',
      caption: '',
      label: 'fig-imagem',
      width: 50,
      source: '',
    });
  });

  it('não deixa o caminho do arquivo no texto', () => {
    const result = latexToDoc(
      '\\begin{figure}\\includegraphics{figuras/arquitetura.png}\\caption{Arquitetura}\\end{figure}',
    );
    const figure = result.doc.content?.[0];
    expect(figure?.type).toBe('figure');
    expect(figure?.attrs?.caption).toBe('Arquitetura');
    expect(flatText(result.doc.content ?? [])).not.toContain('arquitetura.png');
  });
});

// ---------------------------------------------------------------------------
// Comandos desconhecidos, preâmbulo e texto malformado
// ---------------------------------------------------------------------------

describe('latexToDoc — comandos desconhecidos', () => {
  it('preserva o conteúdo dos argumentos e descarta o comando', () => {
    expect(paragraphText('\\comandoinventado{texto importante}')).toBe('texto importante');
    expect(paragraphText('Um \\foo{valor} e \\bar[opção]{outro}.')).toBe(
      'Um valor e outro.',
    );
  });

  it('não deixa barras invertidas no texto', () => {
    const nodes = blocks('\\foo{Um} \\section{Título} \\cite{x} \\alpha \\beta');
    expect(flatText(nodes)).not.toContain('\\');
  });

  it('converte ambientes desconhecidos em parágrafos', () => {
    const nodes = blocks('\\begin{meuambiente}\nConteúdo preservado.\n\\end{meuambiente}');
    expect(nodes[0]?.type).toBe('paragraph');
    expect(flatText(nodes)).toBe('Conteúdo preservado.');
  });

  it('não confunde um comando parecido com título', () => {
    const nodes = blocks('\\sectioning{Texto comum}');
    expect(nodes[0]?.type).toBe('paragraph');
    expect(flatText(nodes)).toBe('Texto comum');
  });

  it('ignora preâmbulo e comandos estruturais', () => {
    const nodes = blocks(String.raw`
      \documentclass[12pt]{article}
      \usepackage[utf8]{inputenc}
      \newcommand{\foo}[1]{#1}
      \title{Meu trabalho}
      \author{Eu}
      \begin{document}
      \maketitle
      \tableofcontents
      \section{Introdução}
      O texto começa aqui.
      \bibliography{refs}
      \end{document}
    `);
    expect(nodes.map((node) => node.type)).toEqual(['heading', 'paragraph']);
    expect(flatText(nodes)).toBe('IntroduçãoO texto começa aqui.');
  });
});

describe('latexToDoc — entrada malformada', () => {
  it('nunca lança exceção com chaves desbalanceadas', () => {
    expect(() => latexToDoc('\\section{Título sem fechamento')).not.toThrow();
    expect(() => latexToDoc('\\textbf{negrito')).not.toThrow();
    expect(() => latexToDoc('{{{fecha')).not.toThrow();
    expect(() => latexToDoc('\\begin{itemize}\\item sem fim')).not.toThrow();
  });

  it('degrada para texto limpo', () => {
    const result = latexToDoc('\\textbf{Texto sem fechamento com \\comando');
    expect(result.doc.type).toBe('doc');
    expect(flatText(result.doc.content ?? [])).not.toContain('\\textbf');
    expect(flatText(result.doc.content ?? [])).toContain('Texto sem fechamento');
  });

  it('converte texto vazio em documento vazio', () => {
    expect(latexToDoc('').doc).toEqual({ type: 'doc', content: [] });
  });
});

describe('latexPlainText', () => {
  it('remove comandos e chaves', () => {
    expect(latexPlainText('\\section{Título} com \\textbf{força}')).toBe('Título com força');
  });
});

describe('normalizeLatexLabel', () => {
  it('normaliza os prefixos conhecidos', () => {
    expect(normalizeLatexLabel('fig:Arquitetura Geral', 'figure')).toBe('fig-arquitetura-geral');
    expect(normalizeLatexLabel('tab:Resultados', 'table')).toBe('tab-resultados');
    expect(normalizeLatexLabel('eq:energia', 'equation')).toBe('eq-energia');
    expect(normalizeLatexLabel('sec:Metodologia', 'section')).toBe('sec-metodologia');
    expect(normalizeLatexLabel('chap:intro', 'section')).toBe('sec-intro');
  });

  it('usa o tipo do elemento quando não há prefixo', () => {
    expect(normalizeLatexLabel('arquitetura', 'figure')).toBe('fig-arquitetura');
    expect(normalizeLatexLabel('energia', 'equation')).toBe('eq-energia');
    expect(normalizeLatexLabel('introducao', 'section')).toBe('sec-introducao');
  });
});

// ---------------------------------------------------------------------------
// Exemplos reais
// ---------------------------------------------------------------------------

const dissertacao = String.raw`
\chapter{Introdução}\label{chap:introducao}

A crescente adoção de modelos de linguagem tem transformado a área de
Processamento de Linguagem Natural \cite{silva2020, knuth1984}. Segundo
\citet{lamport1994}, a documentação técnica precisa de \emph{rigor} e de
padronização --- o que nem sempre acontece.

\section{Problema de pesquisa}\label{sec:problema}

O problema pode ser resumido pela Equação~\eqref{eq:objetivo}, em que $f(x)$
representa a função de perda:

\begin{equation}\label{eq:objetivo}
  \min_{\theta} \; \frac{1}{N} \sum_{i=1}^{N} L(y_i, f_\theta(x_i))
\end{equation}

\section{Objetivos}\label{sec:objetivos}

\begin{itemize}
  \item Investigar a \textbf{acurácia} dos modelos;
  \item Comparar os resultados da Tabela~\ref{tab:resultados}.
\end{itemize}

\begin{table}[htbp]
  \centering
  \caption{Resultados experimentais}\label{tab:resultados}
  \begin{tabular}{lcc}
    \toprule
    Modelo & Acurácia & F1 \\
    \midrule
    BERT & 91,2\% & 0,89 \\
    GPT & 93,5\% & 0,92 \\
    \bottomrule
  \end{tabular}
  \fonte{Elaborado pelo autor (2026).}
\end{table}

\begin{figure}[htbp]
  \centering
  \includegraphics[width=\textwidth]{resultados.png}
  \caption{Curva de aprendizado}\label{fig:curva}
\end{figure}

\begin{quote}
  A ciência é a arte da dúvida metódica.
\end{quote}

\begin{verbatim}
modelo.fit(X, y)
\end{verbatim}
`;

describe('latexToDoc — dissertação completa', () => {
  const result = latexToDoc(dissertacao);
  const nodes = result.doc.content ?? [];

  it('produz os blocos esperados', () => {
    expect(nodes.map((node) => node.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'paragraph',
      'mathBlock',
      'heading',
      'bulletList',
      'table',
      'figure',
      'blockquote',
      'codeBlock',
    ]);
  });

  it('coloca todos os títulos abaixo do título do capítulo', () => {
    expect(find(nodes, 'heading').map((heading) => heading.attrs?.level)).toEqual([2, 3, 3]);
  });

  it('mantém acentos e pontuação tipográfica', () => {
    const text = flatText(nodes);
    expect(text).toContain('rigor');
    expect(text).toContain('padronização — o que nem sempre acontece');
    expect(text).toContain('91,2%');
  });

  it('resolve citações e referências cruzadas', () => {
    expect(find(nodes, 'citation')).toHaveLength(2);
    expect(find(nodes, 'crossRef').map((ref) => ref.attrs?.target)).toEqual([
      'eq-objetivo',
      'tab-resultados',
    ]);
  });

  it('não deixa comandos LaTeX crus no texto', () => {
    walk(nodes, (node) => {
      if (node.type === 'text' && !node.marks?.some((mark) => mark.type === 'code')) {
        expect(node.text ?? '').not.toMatch(/\\[A-Za-z]+/);
      }
    });
  });

  it('não avisa nada: citações órfãs e figuras viram nós do editor', () => {
    expect(find(nodes, 'citation')).toHaveLength(2);
    expect(find(nodes, 'figure')).toHaveLength(1);
    expect(result).not.toHaveProperty('warnings');
  });

  it('passa por docToMarkdown sem gerar comandos crus indevidos', () => {
    const doc = result.doc as ChapterContent;
    const markdown = docToMarkdown(doc, {
      images: [],
      labelKinds: collectLabels([doc]),
      target: 'latex',
    });
    expect(markdown).not.toMatch(
      /\\(?:section|chapter|textbf|emph|cite|includegraphics)\b|\\begin\{itemize\}/,
    );
    expect(markdown).toContain('## Introdução');
    expect(markdown).toContain('$f(x)$');
    expect(markdown).toContain('[@silva2020; @knuth1984]');
    expect(markdown).toContain('\\ref{eq-objetivo}');
    expect(markdown).toContain('### Problema de pesquisa');
    // Figura sem imagem: fica a legenda, sem tentar buscar um arquivo que não existe.
    expect(markdown).toContain('\\caption{Curva de aprendizado}');
    expect(markdown).not.toContain('images/');
  });
});
