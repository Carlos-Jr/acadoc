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
      '| Nome | Valor |\n| --- | --- |\n| A | 1 |\n\n: Dados coletados {#tab-dados}',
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
      '| A\\|B | C |\n| :---: | ---: |\n| 1 | 2 |',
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
      '![Figura de teste](images/Foto-Legal.png){#fig-foto width=70%}',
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
      'Figura `\\ref{fig-foto}`{=latex} Tabela `\\ref{tab-dados}`{=latex} Equação `\\ref{eq-energia}`{=latex}',
    );
  });

  it('usa ?? quando o alvo da referência não existe', () => {
    const content = doc(paragraph(text('Ver '), { type: 'crossRef', attrs: { target: 'fig-inexistente' } }));
    expect(docToMarkdown(content, context())).toBe('Ver ??');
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
