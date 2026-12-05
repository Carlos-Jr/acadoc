/**
 * Detalhes dos erros de compilação: onde o erro está (capítulo, seção,
 * trecho), qual caractere, todas as ocorrências e o erro do LaTeX.
 */
import { describe, expect, it } from 'vitest';

import { describeCompileError, latexErrorExcerpt } from '../src/compiler/errors.js';
import { tidyCompileLog } from '../src/compiler/log.js';

const TEX = [
  '\\documentclass{abntex2}', // 1
  '\\begin{document}', // 2
  '\\begin{resumo}', // 3
  'Resumo com um emoji 😀 no meio.', // 4
  '\\end{resumo}', // 5
  '\\chapter{Introdução}\\label{sec-introducao}', // 6
  'Texto da introdução sem problemas.', // 7
  '\\chapter{Metodologia}\\label{sec-metodologia}', // 8
  '\\section{Investigação de \\emph{formulações}}\\label{sec-inv}', // 9
  'Foi mantida uma constante cinética efetiva de', // 10
  'aproximadamente 1,0 min⁻¹, inferida da curva simulada publicada por Soni', // 11
  '(\\citeproc{ref-soni2013}{73}).', // 12
  '', // 13
  'Depois, foram obtidos erro absoluto médio de 0,277 min⁻¹ e raiz do erro', // 14
  'quadrático médio de 0,537 min⁻¹.', // 15
  '', // 16
  'Um comando \\textbf{quebrado} \\comandoinexistente aqui.', // 17
  '\\phantomsection\\label{refs}', // 18
  '\\begin{CSLReferences}{0}{0}', // 19
  'SONI, A. Título com ⁻ estranho. 2013.', // 20
  '\\end{CSLReferences}', // 21
  '\\end{document}', // 22
].join('\n');

const CHAPTERS = [
  { id: 'cap-intro', title: 'Introdução' },
  { id: 'cap-met', title: 'Metodologia' },
];

/** O TeX informa a linha 8, mas o texto está na 11 (como em produção). */
const UNICODE_LOG = [
  'Error producing PDF.',
  '! LaTeX Error: Unicode character ⁻ (U+207B)',
  '               not set up for use with LaTeX.',
  '',
  'See the LaTeX manual or LaTeX Companion for explanation.',
  'Type  H <return>  for immediate help.',
  ' ...                                              ',
  '                                                  ',
  'l.8 aproximadamente 1,0 min⁻',
  '[falhou]',
].join('\n');

describe('erro de caractere sem representação', () => {
  const report = describeCompileError({
    log: UNICODE_LOG,
    tex: TEX,
    timedOut: false,
    spawnFailed: false,
    stage: 'pdf',
    chapters: CHAPTERS,
  });

  it('aponta o capítulo, a seção e o trecho mesmo com a linha do TeX deslocada', () => {
    const location = report.details?.location;
    expect(location).toMatchObject({
      area: 'chapter',
      chapter: 'Metodologia',
      chapterId: 'cap-met',
      section: 'Investigação de formulações',
      search: '⁻',
    });
    expect(location?.excerpt).toContain('aproximadamente 1,0 min⁻¹, inferida');
    // A chave interna da citação não aparece no trecho.
    expect(location?.excerpt).not.toContain('ref-soni2013');
  });

  it('descreve o caractere e cita o local na mensagem', () => {
    expect(report.details?.character).toEqual({
      char: '⁻',
      codePoint: 'U+207B',
      name: 'sinal de menos sobrescrito',
      invisible: false,
    });
    expect(report.message).toContain('"⁻" (U+207B, sinal de menos sobrescrito)');
    expect(report.message).toContain('no capítulo "Metodologia"');
    expect(report.message).toContain('Trecho: "');
    expect(report.message).toContain('não pôde ser representado');
    expect(report.message).toContain('caractere comum');
  });

  it('lista cada trecho com o caractere uma vez, inclusive nas referências', () => {
    const occurrences = report.details?.occurrences ?? [];
    expect(occurrences.map((item) => item.area)).toEqual(['chapter', 'chapter', 'references']);
    expect(occurrences[1]?.excerpt).toContain('0,277 min⁻¹');
    expect(occurrences[2]).toMatchObject({ area: 'references', chapter: null, search: null });
    expect(report.message).toContain('aparece em 3 trechos');
  });

  it('guarda o erro do LaTeX sem a marca interna do editMytex', () => {
    const latex = report.details?.latexError ?? '';
    expect(latex.startsWith('! LaTeX Error: Unicode character ⁻ (U+207B)')).toBe(true);
    expect(latex).toContain('l.8 aproximadamente 1,0 min⁻');
    expect(latex).not.toContain('[falhou]');
  });
});

describe('outras localizações', () => {
  it('reconhece caracteres nas informações do documento e caracteres invisíveis', () => {
    const emoji = describeCompileError({
      log: '! Package inputenc Error: Unicode character 😀 (U+1F600)\nl.4 Resumo com um emoji 😀',
      tex: TEX,
      timedOut: false,
      spawnFailed: false,
      stage: 'pdf',
      chapters: CHAPTERS,
    });
    expect(emoji.details?.location?.area).toBe('front');
    expect(emoji.details?.character?.name).toBe('emoji');
    expect(emoji.message).toContain('nas informações do documento');

    const invisible = describeCompileError({
      log: '! LaTeX Error: Unicode character ​ (U+200B)\nl.7 Texto',
      tex: TEX.replace('Texto da introdução', 'Texto​ da introdução'),
      timedOut: false,
      spawnFailed: false,
      stage: 'pdf',
      chapters: CHAPTERS,
    });
    expect(invisible.details?.character).toMatchObject({ invisible: true, name: 'espaço de largura zero' });
    expect(invisible.details?.location?.excerpt).toContain('Texto[U+200B] da introdução');
    expect(invisible.message).toContain('caractere invisível (U+200B, espaço de largura zero)');
  });

  it('localiza um comando inválido pelo contexto do TeX', () => {
    const report = describeCompileError({
      log: [
        '! Undefined control sequence.',
        'l.15 Um comando \\textbf {quebrado} \\comandoinexistente',
        '                                                  aqui.',
      ].join('\n'),
      tex: TEX,
      timedOut: false,
      spawnFailed: false,
      stage: 'pdf',
      chapters: CHAPTERS,
    });
    expect(report.details?.location).toMatchObject({ chapter: 'Metodologia', chapterId: 'cap-met' });
    expect(report.details?.location?.excerpt).toContain('Um comando quebrado');
    expect(report.message).toContain('comando que não pôde ser interpretado no capítulo "Metodologia"');
    expect(report.details?.latexError).toContain('aqui.');
  });

  it('sem o .tex, mantém a mensagem e o erro do LaTeX', () => {
    const report = describeCompileError({
      log: '! Package inputenc Error: Unicode character 😀 (U+1F600)\n(inputenc) not set up for use with LaTeX.',
      timedOut: false,
      spawnFailed: false,
      stage: 'pdf',
    });
    expect(report.message).toContain('"😀" (U+1F600, emoji)');
    expect(report.details?.location).toBeNull();
    expect(report.details?.latexError).toContain('U+1F600');
  });

  it('tempo esgotado e motor ausente não têm detalhes', () => {
    expect(
      describeCompileError({ log: '', timedOut: true, spawnFailed: false }).details,
    ).toBeNull();
    expect(
      describeCompileError({ log: '', timedOut: false, spawnFailed: true, tool: 'engine' }).details,
    ).toBeNull();
  });
});

describe('registro da compilação', () => {
  it('sem "!", o erro do LaTeX são as últimas linhas sem avisos de opção obsoleta', () => {
    const excerpt = latexErrorExcerpt(
      '[WARNING] Deprecated: --highlight-style.\nError parsing YAML metadata at line 3\nmapping values are not allowed',
    );
    expect(excerpt).toBe('Error parsing YAML metadata at line 3\nmapping values are not allowed');
  });

  it('troca os caminhos internos por nomes curtos e corta o início de registros longos', () => {
    const tidy = tidyCompileLog(
      '$ pandoc /data/p/b/chapters.md --template /app/templates/academic.latex --output /data/p/b/build.pdf',
      '/data/p/b',
      { templatesDir: '/app/templates' },
    );
    expect(tidy).toBe('$ pandoc chapters.md --template templates/academic.latex --output build.pdf');

    const cut = tidyCompileLog('a'.repeat(50) + 'FIM', '/x', { maxChars: 10 });
    expect(cut.endsWith('aaaaaaaFIM')).toBe(true);
    expect(cut).toContain('início do registro omitido');
  });
});
