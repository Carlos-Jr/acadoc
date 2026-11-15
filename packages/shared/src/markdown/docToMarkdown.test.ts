import { describe, expect, it } from 'vitest';
import type { ChapterContent, DocMark, DocNode, ImageAsset } from '../types.js';
import {
  collectLabels,
  docToMarkdown,
  escapeMarkdownText,
  safeImageFilename,
  type MarkdownContext,
} from './docToMarkdown.js';

const image: ImageAsset = {
  id: 'img-1',
  projectId: 'proj-1',
  filename: 'Foto Legal.png',
  mimeType: 'image/png',
  defaultLabel: 'fig-foto',
  defaultCaption: 'Foto',
  size: 100,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function context(overrides: Partial<MarkdownContext> = {}): MarkdownContext {
  return {
    images: [image],
    labelKinds: new Map([
      ['fig-foto', 'figure'],
      ['tab-dados', 'table'],
      ['eq-energia', 'equation'],
    ]),
    ...overrides,
  };
}

function doc(...content: DocNode[]): ChapterContent {
  return { type: 'doc', content };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

function text(value: string, marks?: DocMark[]): DocNode {
  return marks ? { type: 'text', text: value, marks } : { type: 'text', text: value };
}

describe('docToMarkdown — títulos e texto', () => {
  it('converte títulos de níveis 1 a 4', () => {
    const content = doc(
      { type: 'heading', attrs: { level: 1 }, content: [text('Capítulo')] },
      { type: 'heading', attrs: { level: 2 }, content: [text('Seção')] },
      { type: 'heading', attrs: { level: 3 }, content: [text('Subseção')] },
      { type: 'heading', attrs: { level: 4 }, content: [text('Detalhe')] },
    );

    expect(docToMarkdown(content, context())).toBe(
      '# Capítulo\n\n## Seção\n\n### Subseção\n\n#### Detalhe',
    );
  });

  it('escapa caracteres especiais do Markdown', () => {
    const content = doc(paragraph(text('# início *negrito* [x] $5 @user \\ <tag> ~ ^')));

    expect(docToMarkdown(content, context())).toBe(
      '\\# início \\*negrito\\* \\[x\\] \\$5 \\@user \\\\ \\<tag> \\~ \\^',
    );
  });

  it('não escapa # no meio do texto', () => {
    expect(escapeMarkdownText('C# 10')).toBe('C# 10');
    expect(escapeMarkdownText('# início')).toBe('\\# início');
  });

  it('escapa barra vertical apenas em tabelas', () => {
    expect(escapeMarkdownText('a | b')).toBe('a | b');
    expect(escapeMarkdownText('a | b', { table: true })).toBe('a \\| b');
  });

  it('converte quebra de linha forçada', () => {
    const content = doc(paragraph(text('Linha 1'), { type: 'hardBreak' }, text('Linha 2')));
    expect(docToMarkdown(content, context())).toBe('Linha 1  \nLinha 2');
  });
});

describe('docToMarkdown — marcas', () => {
  it('converte negrito e itálico aninhados', () => {
    const content = doc(paragraph(text('texto', [{ type: 'bold' }, { type: 'italic' }])));
    expect(docToMarkdown(content, context())).toBe('***texto***');
  });

  it('converte sublinhado e realce', () => {
    const content = doc(
      paragraph(
        text('sublinhado', [{ type: 'underline' }]),
        text(' '),
        text('realce', [{ type: 'highlight' }]),
      ),
    );
    expect(docToMarkdown(content, context())).toBe('[sublinhado]{.underline} [realce]{.mark}');
  });

  it('converte tachado, sobrescrito e subscrito', () => {
    const content = doc(
      paragraph(
        text('riscado', [{ type: 'strike' }]),
        text(' '),
        text('2', [{ type: 'superscript' }]),
        text(' '),
        text('2', [{ type: 'subscript' }]),
      ),
    );
    expect(docToMarkdown(content, context())).toBe('~~riscado~~ ^2^ ~2~');
  });

  it('converte link com negrito', () => {
    const content = doc(
      paragraph(text('site', [
        { type: 'bold' },
        { type: 'link', attrs: { href: 'https://exemplo.com' } },
      ])),
    );
    expect(docToMarkdown(content, context())).toBe('[**site**](https://exemplo.com)');
  });

  it('protege URLs com parênteses', () => {
    const content = doc(
      paragraph(text('verbete', [
        { type: 'link', attrs: { href: 'https://exemplo.com/wiki/Item_(desambiguação)' } },
      ])),
    );
    expect(docToMarkdown(content, context())).toBe(
      '[verbete](<https://exemplo.com/wiki/Item_(desambiguação)>)',
    );
  });

  it('mantém o conteúdo de código sem escapar', () => {
    const content = doc(paragraph(text('a*b_[c]', [{ type: 'code' }])));
    expect(docToMarkdown(content, context())).toBe('`a*b_[c]`');
  });

  it('aumenta a cerca quando o código contém crases', () => {
    const content = doc(paragraph(text('a`b', [{ type: 'code' }])));
    expect(docToMarkdown(content, context())).toBe('``a`b``');
  });
});

describe('docToMarkdown — listas e blocos', () => {
  it('converte lista com marcadores aninhada', () => {
    const content = doc({
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            paragraph(text('Item')),
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [paragraph(text('Subitem'))] },
                { type: 'listItem', content: [paragraph(text('Outro'))] },
              ],
            },
          ],
        },
        { type: 'listItem', content: [paragraph(text('Segundo'))] },
      ],
    });

    expect(docToMarkdown(content, context())).toBe(
      '- Item\n  - Subitem\n  - Outro\n- Segundo',
    );
  });

  it('separa parágrafos dentro do mesmo item', () => {
    const content = doc({
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [paragraph(text('Primeiro')), paragraph(text('Segundo'))],
        },
      ],
    });

    expect(docToMarkdown(content, context())).toBe('- Primeiro\n\n  Segundo');
  });

  it('converte lista numerada respeitando o início', () => {
    const content = doc({
      type: 'orderedList',
      attrs: { start: 3 },
      content: [
        { type: 'listItem', content: [paragraph(text('Terceiro'))] },
        { type: 'listItem', content: [paragraph(text('Quarto'))] },
      ],
    });

    expect(docToMarkdown(content, context())).toBe('3. Terceiro\n4. Quarto');
  });

  it('converte citação em bloco', () => {
    const content = doc({
      type: 'blockquote',
      content: [paragraph(text('Primeira linha')), paragraph(text('Segunda linha'))],
    });

    expect(docToMarkdown(content, context())).toBe('> Primeira linha\n>\n> Segunda linha');
  });

  it('converte bloco de código com linguagem', () => {
    const content = doc({
      type: 'codeBlock',
      attrs: { language: 'python' },
      content: [text('print("olá")')],
    });

    expect(docToMarkdown(content, context())).toBe('```python\nprint("olá")\n```');
  });

  it('converte régua horizontal', () => {
    expect(docToMarkdown(doc({ type: 'horizontalRule' }), context())).toBe('---');
  });
});

describe('docToMarkdown — tabelas', () => {
  it('converte tabela com cabeçalho, legenda e label', () => {
    const content = doc({
      type: 'table',
      attrs: { caption: 'Dados coletados', label: 'tab-dados' },
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', content: [paragraph(text('Nome'))] },
            { type: 'tableHeader', content: [paragraph(text('Valor'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [paragraph(text('A'))] },
            { type: 'tableCell', content: [paragraph(text('1'))] },
          ],
        },
      ],
    });

    expect(docToMarkdown(content, context())).toBe(
      '| Nome | Valor |\n| --- | --- |\n| A | 1 |\n\n: Dados coletados {#tab-dados}\n\nFonte: Elaborado pelo autor.',
    );
  });

  it('envolve a tabela com a fonte no modo LaTeX', () => {
    const content = doc({
      type: 'table',
      attrs: { caption: 'Dados', label: 'tab-dados', source: 'Dados da pesquisa' },
      content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph(text('A'))] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph(text('1'))] }] },
      ],
    });

    expect(docToMarkdown(content, context({ target: 'latex' }))).toBe(
      '::: {source="Dados da pesquisa."}\n\n'
      + '| A |\n| --- |\n| 1 |\n\n: Dados {#tab-dados}\n\n:::',
    );
  });

  it('escapa barras verticais e aplica alinhamento', () => {
    const content = doc({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            { type: 'tableHeader', attrs: { textAlign: 'center' }, content: [paragraph(text('A|B'))] },
            { type: 'tableHeader', attrs: { textAlign: 'right' }, content: [paragraph(text('C'))] },
          ],
        },
        {
          type: 'tableRow',
          content: [
            { type: 'tableCell', content: [paragraph(text('1'))] },
            { type: 'tableCell', content: [paragraph(text('2'))] },
          ],
        },
      ],
    });

    expect(docToMarkdown(content, context())).toBe(
      '| A\\|B | C |\n| :---: | ---: |\n| 1 | 2 |\n\nFonte: Elaborado pelo autor.',
    );
  });
});

describe('docToMarkdown — figuras, equações e referências', () => {
  it('converte figura com imagem, legenda, label e largura', () => {
    const content = doc({
      type: 'figure',
      attrs: {
        imageId: 'img-1',
        caption: 'Figura de teste',
        label: 'fig-foto',
        width: 70,
      },
    });

    expect(docToMarkdown(content, context())).toBe(
      '![Figura de teste](images/Foto-Legal.png){#fig-foto width=70%}\n\nFonte: Elaborado pelo autor.',
    );
  });

  it('emite a fonte da figura como atributo no modo LaTeX', () => {
    const content = doc({
      type: 'figure',
      attrs: {
        imageId: 'img-1',
        caption: 'Figura de teste',
        label: 'fig-foto',
        width: 70,
      },
    });

    expect(docToMarkdown(content, context({ target: 'latex' }))).toBe(
      '![Figura de teste](images/Foto-Legal.png){#fig-foto width=70% source="Elaborado pelo autor."}',
    );
  });

  it('respeita a fonte informada e o idioma do documento', () => {
    const content = doc({
      type: 'figure',
      attrs: {
        imageId: 'img-1',
        caption: 'Test figure',
        label: 'fig-teste',
        source: 'Adaptado de Silva (2020)',
      },
    });

    expect(docToMarkdown(content, context({ language: 'en' }))).toBe(
      '![Test figure](images/Foto-Legal.png){#fig-teste width=80%}\n\nSource: Adaptado de Silva (2020).',
    );
  });

  it('usa largura padrão quando não informada', () => {
    const content = doc({
      type: 'figure',
      attrs: { imageId: 'img-1', caption: 'Sem largura', label: 'fig-foto' },
    });

    expect(docToMarkdown(content, context())).toContain('width=80%');
  });

  it('converte equação em linha', () => {
    const content = doc(paragraph(text('Energia '), { type: 'mathInline', attrs: { latex: 'E = mc^2' } }));
    expect(docToMarkdown(content, context())).toBe('Energia $E = mc^2$');
  });

  it('converte equação em bloco com label em LaTeX bruto', () => {
    const content = doc({
      type: 'mathBlock',
      attrs: { latex: 'E = mc^2', label: 'eq-energia' },
    });

    expect(docToMarkdown(content, context())).toBe(
      '```{=latex}\n\\begin{equation}\\label{eq-energia}\nE = mc^2\n\\end{equation}\n```',
    );
  });

  it('converte equação em bloco sem label', () => {
    const content = doc({ type: 'mathBlock', attrs: { latex: 'a^2 + b^2 = c^2', label: null } });
    expect(docToMarkdown(content, context())).toBe('$$a^2 + b^2 = c^2$$');
  });

  it('converte citação parentética com locator', () => {
    const content = doc(
      paragraph({
        type: 'citation',
        attrs: { keys: ['vaswani2017', 'silva2024'], mode: 'parenthetical', locator: 'p. 10' },
      }),
    );

    expect(docToMarkdown(content, context())).toBe('[@vaswani2017; @silva2024, p. 10]');
  });

  it('converte citação narrativa', () => {
    const content = doc(
      paragraph(
        text('Segundo '),
        { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'narrative', locator: null } },
        text(', o modelo é eficiente.'),
      ),
    );

    expect(docToMarkdown(content, context())).toBe('Segundo @vaswani2017, o modelo é eficiente.');
  });

  it('converte citação solta no nível de bloco', () => {
    const content = doc({
      type: 'citation',
      attrs: { keys: ['vaswani2017'], mode: 'parenthetical', locator: null },
    });

    expect(docToMarkdown(content, context())).toBe('[@vaswani2017]');
  });

  it('mantém o label da equação no modo de exportação', () => {
    const content = doc({ type: 'mathBlock', attrs: { latex: 'E = mc^2', label: 'eq-energia' } });
    expect(docToMarkdown(content, context({ target: 'markdown' }))).toBe('$$\nE = mc^2\n$$ {#eq-energia}');
  });

  it('converte referência cruzada com o nome do tipo', () => {
    const content = doc(
      paragraph(
        { type: 'crossRef', attrs: { target: 'fig-foto' } },
        text(' '),
        { type: 'crossRef', attrs: { target: 'tab-dados' } },
        text(' '),
        { type: 'crossRef', attrs: { target: 'eq-energia' } },
      ),
    );

    expect(docToMarkdown(content, context())).toBe(
      'Figura `\\ref{fig-foto}`{=latex} Tabela `\\ref{tab-dados}`{=latex} Equação (`\\ref{eq-energia}`{=latex})',
    );
  });

  it('usa ?? quando o alvo da referência não existe', () => {
    const content = doc(paragraph(text('Ver '), { type: 'crossRef', attrs: { target: 'fig-inexistente' } }));
    expect(docToMarkdown(content, context())).toBe('Ver ??');
  });
});

describe('docToMarkdown — notas, siglas e dicas', () => {
  it('converte nota de rodapé em nota Markdown', () => {
    const content = doc(
      paragraph(
        text('Texto'),
        { type: 'footnote', attrs: { text: 'Nota com *ênfase* e [colchetes]' } },
        text('.'),
      ),
    );

    expect(docToMarkdown(content, context())).toBe(
      'Texto^[Nota com \\*ênfase\\* e \\[colchetes\\]].',
    );
  });

  it('expande a sigla apenas na primeira ocorrência do documento', () => {
    const acronyms = [
      {
        id: 'acr-1',
        projectId: 'proj-1',
        key: 'LLM',
        long: 'Large Language Model',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const acronymState = { seen: new Set<string>() };
    const first = doc(paragraph(text('Um '), { type: 'acronym', attrs: { key: 'LLM' } }));
    const second = doc(paragraph(text('Outro '), { type: 'acronym', attrs: { key: 'LLM' } }));
    const merged = doc(...(first.content ?? []), ...(second.content ?? []));

    expect(docToMarkdown(merged, context({ acronyms, acronymState }))).toBe(
      'Um Large Language Model (LLM)\n\nOutro LLM',
    );
  });

  it('mantém o texto da chave quando a sigla não existe no projeto', () => {
    const content = doc(paragraph({ type: 'acronym', attrs: { key: 'XML' } }));
    expect(docToMarkdown(content, context({ acronyms: [] }))).toBe('XML');
  });

  it('nunca inclui nós hint na saída', () => {
    const content = doc(
      { type: 'hint', attrs: { text: 'Segredo da estrutura guiada' } },
      paragraph(text('Texto visível')),
    );

    expect(docToMarkdown(content, context())).toBe('Texto visível');
  });

  it('ignora a marca pending, mantendo o texto normal', () => {
    const content = doc(paragraph(text('Trecho pendente', [{ type: 'pending' }])));
    expect(docToMarkdown(content, context())).toBe('Trecho pendente');
  });
});

describe('docToMarkdown — seções e referências cruzadas', () => {
  it('inclui o label do título como atributo do heading', () => {
    const content = doc({
      type: 'heading',
      attrs: { level: 2, label: 'sec-resultados' },
      content: [text('Resultados')],
    });

    expect(docToMarkdown(content, context())).toBe('## Resultados {#sec-resultados}');
  });

  it('referencia seções com número e com título', () => {
    const labelKinds = new Map([
      ['sec-metodo', 'section' as const],
      ['sec-apendice', 'appendix' as const],
      ['sec-anexo', 'annex' as const],
    ]);
    const ctx = context({ labelKinds });

    expect(docToMarkdown(doc(paragraph({ type: 'crossRef', attrs: { target: 'sec-metodo' } })), ctx))
      .toBe('Seção `\\ref{sec-metodo}`{=latex}');

    expect(docToMarkdown(doc(paragraph({
      type: 'crossRef',
      attrs: { target: 'sec-metodo', format: 'number-title' },
    })), ctx)).toBe('Seção `\\ref{sec-metodo}`{=latex} – `\\nameref{sec-metodo}`{=latex}');

    expect(docToMarkdown(doc(paragraph({
      type: 'crossRef',
      attrs: { target: 'sec-apendice', format: 'number-title' },
    })), ctx)).toBe('Apêndice `\\ref{sec-apendice}`{=latex} – `\\nameref{sec-apendice}`{=latex}');

    expect(docToMarkdown(doc(paragraph({ type: 'crossRef', attrs: { target: 'sec-anexo' } })), ctx))
      .toBe('Anexo `\\ref{sec-anexo}`{=latex}');
  });

  it('usa os termos do idioma inglês', () => {
    const labelKinds = new Map([['sec-method', 'section' as const]]);
    const ctx = context({ labelKinds, language: 'en' });

    expect(docToMarkdown(doc(paragraph({
      type: 'crossRef',
      attrs: { target: 'sec-method', format: 'number-title' },
    })), ctx)).toBe('Section `\\ref{sec-method}`{=latex} – `\\nameref{sec-method}`{=latex}');
  });

  it('escreve o número por extenso na exportação (docx/zip)', () => {
    const numbering = new Map([
      ['fig-foto', { kind: 'figure' as const, label: 'fig-foto', number: 2 }],
      ['tab-dados', { kind: 'table' as const, label: 'tab-dados', number: 1 }],
      ['eq-energia', { kind: 'equation' as const, label: 'eq-energia', number: 1 }],
      ['sec-metodo', {
        kind: 'section' as const,
        label: 'sec-metodo',
        number: 1,
        numberText: '3.1',
        title: 'Metodologia',
      }],
      ['sec-anexo', { kind: 'annex' as const, label: 'sec-anexo', number: 1, numberText: 'A' }],
    ]);
    const ctx = context({ target: 'markdown', numbering });

    expect(docToMarkdown(doc(paragraph(
      text('Ver '),
      { type: 'crossRef', attrs: { target: 'fig-foto' } },
      text(', '),
      { type: 'crossRef', attrs: { target: 'tab-dados' } },
      text(', '),
      { type: 'crossRef', attrs: { target: 'eq-energia' } },
    )), ctx)).toBe('Ver Figura 2, Tabela 1, Equação (1)');

    expect(docToMarkdown(doc(paragraph(
      { type: 'crossRef', attrs: { target: 'sec-metodo' } },
    )), ctx)).toBe('Seção 3.1');

    expect(docToMarkdown(doc(paragraph(
      { type: 'crossRef', attrs: { target: 'sec-metodo', format: 'number-title' } },
    )), ctx)).toBe('Seção 3.1 – Metodologia');

    expect(docToMarkdown(doc(paragraph(
      { type: 'crossRef', attrs: { target: 'sec-anexo' } },
    )), ctx)).toBe('Anexo A');
  });

  it('usa ?? na exportação quando o rótulo não está na numeração', () => {
    const ctx = context({ target: 'markdown', numbering: new Map() });
    expect(docToMarkdown(doc(paragraph(
      { type: 'crossRef', attrs: { target: 'fig-foto' } },
    )), ctx)).toBe('??');
  });
});

describe('collectLabels', () => {
  it('coleta labels de figuras, tabelas e equações de todos os capítulos', () => {
    const first = doc(
      { type: 'figure', attrs: { label: 'fig-a', imageId: 'img-1' } },
      { type: 'mathBlock', attrs: { label: 'eq-a', latex: 'x' } },
    );
    const second = doc(
      { type: 'table', attrs: { label: 'tab-a' } },
      { type: 'figure', attrs: { label: 'fig-b', imageId: 'img-1' } },
    );

    const labels = collectLabels([first, second]);

    expect(labels.get('fig-a')).toBe('figure');
    expect(labels.get('eq-a')).toBe('equation');
    expect(labels.get('tab-a')).toBe('table');
    expect(labels.get('fig-b')).toBe('figure');
    expect(labels.size).toBe(4);
  });

  it('coleta o label de títulos como seção', () => {
    const content = doc({
      type: 'heading',
      attrs: { level: 2, label: 'sec-metodo' },
      content: [text('Método')],
    });

    expect(collectLabels([content]).get('sec-metodo')).toBe('section');
  });

  it('ignora labels vazios e nós sem label', () => {
    const content = doc(
      { type: 'figure', attrs: { label: '  ', imageId: 'img-1' } },
      { type: 'figure', attrs: { imageId: 'img-1' } },
      paragraph(text('Sem label')),
    );

    expect(collectLabels([content]).size).toBe(0);
  });
});

describe('safeImageFilename', () => {
  it('remove caminhos e caracteres perigosos', () => {
    expect(safeImageFilename('../../etc/passwd.png')).toBe('passwd.png');
    expect(safeImageFilename('minha foto.jpeg')).toBe('minha-foto.jpeg');
    expect(safeImageFilename('ação.png')).toBe('acao.png');
    expect(safeImageFilename('..')).toBe('imagem');
  });
});
