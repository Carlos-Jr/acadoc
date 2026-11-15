import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { createEditorExtensions } from '../src/editor/extensions';
import { filterSlashCommands } from '../src/editor/menus/slashCommands';
import { parseTabularData, tabularDataToTable } from '../src/editor/paste';
import { smartQuote } from '../src/editor/typography';
import { computeAnchor, locateAnchor } from '../src/editor/comments/anchors';
import { findTextMatches } from '../src/editor/textMap';
import { detectAcronymSuggestion } from '../src/editor/acronymSuggest';

const schema = getSchema(createEditorExtensions());

function docWithParagraph(text: string) {
  return schema.nodeFromJSON({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
}

describe('filtro do menu "/"', () => {
  it('encontra pelo rótulo e destaca o trecho que casou', () => {
    const matches = filterSlashCommands('eq');
    expect(matches[0]?.command.id).toBe('equation');
    expect(matches[1]?.command.id).toBe('inlineEquation');
    expect(matches[0]?.ranges).toEqual([{ start: 0, end: 2 }]);
  });

  it('encontra pela descrição', () => {
    const matches = filterSlashCommands('rodapé');
    expect(matches.map((match) => match.command.id)).toContain('footnote');
  });

  it('devolve todos os comandos quando a busca está vazia', () => {
    expect(filterSlashCommands('').length).toBeGreaterThan(6);
  });
});

describe('colagem de dados tabulares', () => {
  it('interpreta TSV com a primeira linha como cabeçalho', () => {
    const data = parseTabularData('Nome\tNota\nAna\t10\nBruno\t9');
    expect(data?.rows).toEqual([
      ['Nome', 'Nota'],
      ['Ana', '10'],
      ['Bruno', '9'],
    ]);
    const table = tabularDataToTable(data!);
    expect(table.type).toBe('table');
    expect(table.content?.[0]?.content?.[0]?.type).toBe('tableHeader');
    expect(table.content?.[1]?.content?.[0]?.type).toBe('tableCell');
  });

  it('interpreta CSV com aspas', () => {
    const data = parseTabularData('Nome,Observação\nAna,"gosta, muito"\nBruno,ok');
    expect(data?.rows[1]).toEqual(['Ana', 'gosta, muito']);
  });

  it('não transforma texto corrido em tabela', () => {
    expect(parseTabularData('Primeira linha do texto, com vírgula.\nOutra linha, com outra ideia.')).toBeNull();
    expect(parseTabularData('Só uma linha')).toBeNull();
  });
});

describe('substituições tipográficas', () => {
  it('usa aspas curvas conforme o contexto', () => {
    expect(smartQuote('"', '')).toBe('“');
    expect(smartQuote('"', 'a')).toBe('”');
    expect(smartQuote('"', ' ')).toBe('“');
    expect(smartQuote("'", 'd')).toBe('’');
  });
});

describe('âncoras de comentário', () => {
  const text = 'O sistema usa transformadores para processar texto.';
  const start = 1 + text.indexOf('transformadores');
  const end = start + 'transformadores'.length;

  it('guarda o trecho e o contexto', () => {
    const doc = docWithParagraph(text);
    const anchor = computeAnchor(doc, start, end);
    expect(anchor.quote).toBe('transformadores');
    expect(anchor.prefix.endsWith('usa')).toBe(true);
    expect(anchor.suffix.startsWith('para')).toBe(true);
  });

  it('localiza depois de uma edição antes do trecho', () => {
    const anchor = computeAnchor(docWithParagraph(text), start, end);
    const edited = docWithParagraph(`Hoje, ${text}`);
    const range = locateAnchor(edited, anchor);
    expect(range).not.toBeNull();
    expect(edited.textBetween(range!.from, range!.to)).toBe('transformadores');
  });

  it('tolera uma pequena mudança dentro do trecho', () => {
    const anchor = computeAnchor(docWithParagraph(text), start, end);
    const edited = docWithParagraph(text.replace('transformadores', 'transformador'));
    const range = locateAnchor(edited, anchor);
    expect(range).not.toBeNull();
    expect(edited.textBetween(range!.from, range!.to).startsWith('transformador')).toBe(true);
  });

  it('prefere a ocorrência com o contexto certo', () => {
    const anchor = computeAnchor(docWithParagraph(text), start, end);
    const edited = docWithParagraph(
      'Um transformadores isolado no começo. ' + text,
    );
    const range = locateAnchor(edited, anchor);
    expect(range).not.toBeNull();
    expect(edited.textBetween(range!.from, range!.to)).toBe('transformadores');
    expect(range!.from).toBeGreaterThan(10);
  });
});

describe('mapa de texto', () => {
  it('encontra trechos divididos por formatação', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'modelos de ' },
            { type: 'text', text: 'linguagem', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' natural' },
          ],
        },
      ],
    });

    const matches = findTextMatches(doc, 'de linguagem natural');
    expect(matches).toHaveLength(1);
    expect(doc.textBetween(matches[0]!.from, matches[0]!.to)).toBe('de linguagem natural');
  });
});

describe('sugestão de sigla', () => {
  const acronyms = [
    { id: 'a1', projectId: 'p', key: 'LLM', long: 'Large Language Model', createdAt: '' },
  ];

  it('sugere ao digitar a forma por extenso', () => {
    const suggestion = detectAcronymSuggestion('Usamos Large Language Model', acronyms, 28);
    expect(suggestion).toMatchObject({ from: 8, to: 28, acronym: { key: 'LLM' } });
  });

  it('sugere ao digitar a sigla como palavra isolada', () => {
    const suggestion = detectAcronymSuggestion('o modelo LLM', acronyms, 13);
    expect(suggestion).toMatchObject({ acronym: { key: 'LLM' } });
    expect(suggestion?.from).toBe(10);
  });

  it('não sugere no meio de outra palavra', () => {
    expect(detectAcronymSuggestion('modeloXLLM', acronyms, 12)).toBeNull();
  });
});
