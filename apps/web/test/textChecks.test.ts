import { describe, expect, it } from 'vitest';
import type { Chapter, DocNode } from '@editmytex/shared';
import {
  MISSING_SPACE_CODE,
  SENTENCE_START_CODE,
  checkTextStyle,
  checkTextStyleForChapters,
  textIssueLocation,
} from '../src/review/textChecks';

function text(value: string): DocNode {
  return { type: 'text', text: value };
}

function paragraph(...content: DocNode[]): DocNode {
  return { type: 'paragraph', content };
}

function heading(level: number, title: string, label?: string): DocNode {
  return {
    type: 'heading',
    attrs: label ? { level, label } : { level },
    content: [text(title)],
  };
}

function chapter(...content: DocNode[]): Chapter {
  return {
    id: 'c1',
    projectId: 'p1',
    title: 'Introdução',
    kind: 'chapter',
    position: 0,
    included: true,
    wordGoal: null,
    notes: '',
    content: { type: 'doc', content },
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function codesFor(...content: DocNode[]): string[] {
  return checkTextStyle(chapter(...content)).map((issue) => issue.code);
}

function sentenceStarts(...paragraphs: DocNode[]): number {
  return codesFor(...paragraphs).filter((code) => code === SENTENCE_START_CODE).length;
}

function missingSpaces(...paragraphs: DocNode[]): number {
  return codesFor(...paragraphs).filter((code) => code === MISSING_SPACE_CODE).length;
}

describe('maiúscula no início da frase', () => {
  it('aponta parágrafo começando com minúscula', () => {
    expect(sentenceStarts(paragraph(text('este é o começo.')))).toBe(1);
  });

  it('aponta minúscula depois de ponto, interrogação e exclamação', () => {
    expect(sentenceStarts(paragraph(text('Fim. começo de outra frase.')))).toBe(1);
    expect(sentenceStarts(paragraph(text('Você concorda? sim, claro.')))).toBe(1);
    expect(sentenceStarts(paragraph(text('Cuidado! veja o exemplo.')))).toBe(1);
    expect(sentenceStarts(paragraph(text('Um. dois? três! quatro.')))).toBe(3);
  });

  it('aponta também em inglês', () => {
    expect(sentenceStarts(paragraph(text('This is a test. another sentence.')))).toBe(1);
    expect(sentenceStarts(paragraph(text('This is fine. Another sentence.')))).toBe(0);
  });

  it('aceita frases com maiúscula', () => {
    expect(sentenceStarts(paragraph(text('Este é o começo. Outro parágrafo.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('Pergunta? Sim! Fim.')))).toBe(0);
  });

  it('ignora abreviações comuns seguidas de minúscula', () => {
    expect(
      sentenceStarts(
        paragraph(
          text(
            'Vimos em Silva et al. o método. Também p. ex. isto. Ver fig. 3 e cap. 2. Use i.e. esta regra, e.g. aquela; etc. isto.',
          ),
        ),
      ),
    ).toBe(0);
  });

  it('ignora números, decimais, siglas e iniciais', () => {
    expect(sentenceStarts(paragraph(text('A média foi 3.5 no teste.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('A NASA. continua o programa.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('O U.S.A. cresce no setor.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('J. Silva escreveu o artigo.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('O Ph.D. aluno apresentou o trabalho.')))).toBe(0);
  });

  it('ignora reticências, URLs e e-mails', () => {
    expect(sentenceStarts(paragraph(text('Espera... talvez dê certo.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('Acesse https://example.com. depois continue.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('Escreva para a@b.com. obrigado.')))).toBe(0);
  });

  it('ignora texto que começa depois de citação, equação ou referência cruzada', () => {
    const citation = { type: 'citation', attrs: { keys: ['silva'], mode: 'parenthetical', locator: null } };
    const equation = { type: 'mathInline', attrs: { latex: 'x = 1' } };
    const crossRef = { type: 'crossRef', attrs: { target: 'fig-1', format: 'number' } };
    expect(sentenceStarts(paragraph(citation as DocNode, text(' continuação qualquer.')))).toBe(0);
    expect(sentenceStarts(paragraph(text('Fim.'), citation as DocNode, text(' outra frase.')))).toBe(0);
    expect(sentenceStarts(paragraph(equation as DocNode, text(' por definição.')))).toBe(0);
    expect(sentenceStarts(paragraph(crossRef as DocNode, text(' mostra o resultado.')))).toBe(0);
    expect(
      sentenceStarts(paragraph(text('Como mostra '), citation as DocNode, text('. continuação.'))),
    ).toBe(0);
  });

  it('não verifica títulos', () => {
    expect(
      sentenceStarts(
        heading(1, 'título em minúscula. outra frase'),
        paragraph(text('Texto normal.')),
      ),
    ).toBe(0);
  });

  it('aponta o trecho e a seção para ir até o problema', () => {
    const issues = checkTextStyle(
      chapter(
        heading(1, 'Introdução', 'sec-introducao'),
        paragraph(text('Texto correto. outro começo.')),
      ),
    );
    const issue = issues.find((item) => item.code === SENTENCE_START_CODE);
    expect(issue?.severity).toBe('info');
    expect(issue?.chapterId).toBe('c1');
    expect(issue?.target).toBe('sec-introducao');
    expect(issue?.message).toContain('outro começo');
    expect(textIssueLocation(issue!)).toMatchObject({ quote: expect.stringContaining('outro começo') });
  });

  it('confere capítulos incluídos e ignora os que ficam fora', () => {
    const included = chapter(paragraph(text('Texto correto.')));
    const excluded: Chapter = {
      ...chapter(paragraph(text('texto errado.'))),
      id: 'c2',
      included: false,
    };
    expect(checkTextStyleForChapters([included, excluded]).map((issue) => issue.chapterId)).toEqual([]);
  });
});

describe('espaço depois da pontuação', () => {
  it('aponta falta de espaço em ponto, vírgula, ponto e vírgula, dois-pontos e sinais', () => {
    expect(missingSpaces(paragraph(text('Primeiro fim.Início')))).toBe(1);
    expect(missingSpaces(paragraph(text('Lista a,b e depois c,d')))).toBe(2);
    expect(missingSpaces(paragraph(text('Um;dois')))).toBe(1);
    expect(missingSpaces(paragraph(text('Pergunta:resposta')))).toBe(1);
    expect(missingSpaces(paragraph(text('Sério!mesmo')))).toBe(1);
    expect(missingSpaces(paragraph(text('E?agora')))).toBe(1);
  });

  it('aceita a pontuação com espaço', () => {
    expect(missingSpaces(paragraph(text('Fim. Início, meio; fim: sim! claro? certo.')))).toBe(0);
  });

  it('ignora decimais, horas e ordinais', () => {
    expect(missingSpaces(paragraph(text('O valor é 3.5 e o outro é 3,5.')))).toBe(0);
    expect(missingSpaces(paragraph(text('A reunião é às 12:30.')))).toBe(0);
    expect(missingSpaces(paragraph(text('Ficou em 1.º lugar.')))).toBe(0);
  });

  it('ignora abreviações, siglas e reticências', () => {
    expect(missingSpaces(paragraph(text('Use i.e. esta regra e, e.g. aquela.')))).toBe(0);
    expect(missingSpaces(paragraph(text('O U.S.A. e o Brasil.')))).toBe(0);
    expect(missingSpaces(paragraph(text('Espera...talvez.')))).toBe(0);
    expect(missingSpaces(paragraph(text('O Ph.D. nesta área.')))).toBe(0);
  });

  it('não esconde a falta de espaço depois da vírgula da abreviação', () => {
    expect(missingSpaces(paragraph(text('Use i.e.,isto.')))).toBe(1);
    expect(missingSpaces(paragraph(text('Silva et al.,isto.')))).toBe(1);
  });

  it('ignora URLs, e-mails e nomes de arquivo', () => {
    expect(missingSpaces(paragraph(text('Veja https://example.com/a.b?x=1 e a@b.com.')))).toBe(0);
    expect(missingSpaces(paragraph(text('Abra o arquivo resultado.pdf.')))).toBe(0);
  });

  it('não confunde pontuação dentro de nó protegido', () => {
    const citation = { type: 'citation', attrs: { keys: ['silva'], mode: 'parenthetical', locator: null } };
    expect(missingSpaces(paragraph(text('Segundo '), citation as DocNode, text(' este é o dado.')))).toBe(0);
  });

  it('aponta o trecho e a seção da ocorrência', () => {
    const issues = checkTextStyle(
      chapter(
        heading(2, 'Método', 'sec-metodo'),
        paragraph(text('O resultado foi bom.Mas o teste falhou.')),
      ),
    );
    const issue = issues.find((item) => item.code === MISSING_SPACE_CODE);
    expect(issue?.target).toBe('sec-metodo');
    expect(issue?.message).toContain('bom.Mas');
    expect(textIssueLocation(issue!)).toMatchObject({ quote: expect.stringContaining('bom.Mas') });
  });

  it('não duplica o mesmo problema', () => {
    const issues = checkTextStyle(chapter(paragraph(text('fim.Início'))));
    expect(issues.filter((issue) => issue.code === MISSING_SPACE_CODE)).toHaveLength(1);
  });
});
