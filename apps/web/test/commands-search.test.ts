import { describe, expect, it } from 'vitest';
import type { Command, CommandContext } from '../src/commands/types';
import {
  hasSingleTypo,
  normalize,
  parseQuery,
  scoreField,
  searchCommandSections,
  searchCommands,
} from '../src/commands/search';
import { EDITOR_COMMANDS } from '../src/commands/editorCommands';

function command(partial: Partial<Command> & Pick<Command, 'id' | 'title'>): Command {
  return {
    group: 'Inserir',
    run: () => undefined,
    ...partial,
  };
}

function ids(matches: Array<{ command: Command }>): string[] {
  return matches.map((match) => match.command.id);
}

describe('normalização da busca', () => {
  it('ignora acentos, caixa e pontuação', () => {
    expect(normalize('Equação (Fórmula)')).toBe('equacao formula');
    expect(normalize('  SUMÁRIO  ')).toBe('sumario');
  });

  it('separa o prefixo de escopo do termo', () => {
    expect(parseQuery('/figura')).toEqual({ prefix: '/', term: 'figura' });
    expect(parseQuery('#  capítulo 2')).toEqual({ prefix: '#', term: 'capítulo 2' });
    expect(parseQuery('> pdf')).toEqual({ prefix: '>', term: 'pdf' });
    expect(parseQuery('  baixar ')).toEqual({ prefix: '', term: 'baixar' });
  });

  it('reconhece um erro de digitação (troca, falta ou inversão de letras)', () => {
    expect(hasSingleTypo('figura', 'figrua')).toBe(true);
    expect(hasSingleTypo('equacao', 'equaco')).toBe(true);
    expect(hasSingleTypo('tabela', 'tebela')).toBe(true);
    expect(hasSingleTypo('figura', 'fotografia')).toBe(false);
  });
});

describe('pontuação dos campos', () => {
  it('prefere palavra exata a prefixo e a subsequência', () => {
    const exact = scoreField('Gerar PDF', 'pdf');
    const prefix = scoreField('Gerar PDF', 'ger');
    const fuzzy = scoreField('Gerar PDF', 'gp');
    expect(exact!.score).toBeGreaterThan(prefix!.score);
    expect(prefix!.score).toBeGreaterThan(fuzzy!.score);
  });

  it('devolve os trechos que casaram no texto original, com acentos', () => {
    const match = scoreField('Equação em linha', 'equacao');
    expect(match).not.toBeNull();
    expect(match!.ranges).toEqual([{ start: 0, end: 7 }]);
  });

  it('não casa por subsequência solta no meio de frases diferentes', () => {
    // "nota" não deve encontrar "Sigla cadastrada no projeto…" por subsequência.
    expect(scoreField('Sigla cadastrada no projeto, com a forma longa', 'nota')).toBeNull();
  });
});

describe('busca de comandos', () => {
  const commands: Command[] = [
    command({
      id: 'doc.pdf',
      title: 'Gerar PDF',
      description: 'Gera o PDF do projeto com a formatação final',
      group: 'Documento',
      keywords: ['pdf'],
    }),
    command({
      id: 'doc.export',
      title: 'Exportar documento',
      description: 'Baixa o documento em outro formato',
      group: 'Documento',
      keywords: ['exportar', 'word'],
    }),
    command({ id: 'equation', title: 'Equação', group: 'Inserir', keywords: ['formula'] }),
    command({ id: 'figure', title: 'Figura', group: 'Inserir', keywords: ['imagem', 'foto'] }),
    command({ id: 'share', title: 'Compartilhar', group: 'Projeto', keywords: ['convidar'] }),
    command({ id: 'goto-1', title: '1.1 Problema de pesquisa', group: 'Ir para' }),
    command({ id: 'focus', title: 'Modo foco', group: 'Exibir' }),
  ];

  it('encontra sem acento e com caixa diferente', () => {
    expect(ids(searchCommands(commands, 'FIGURA'))).toEqual(['figure']);
    expect(ids(searchCommands(commands, 'equacao'))).toEqual(['equation']);
  });

  it('entende sinônimos em português e inglês', () => {
    expect(ids(searchCommands(commands, 'baixar'))).toContain('doc.pdf');
    expect(ids(searchCommands(commands, 'orientador'))).toContain('share');
    expect(ids(searchCommands(commands, 'formula'))).toContain('equation');
    expect(ids(searchCommands(commands, 'foto'))).toContain('figure');
  });

  it('tolera um erro de digitação em termos longos', () => {
    expect(ids(searchCommands(commands, 'figrua'))).toEqual(['figure']);
  });

  it('não perde a digitação rápida: busca é local e síncrona', () => {
    expect(ids(searchCommands(commands, 'modo foc'))).toEqual(['focus']);
  });

  it('aplica os prefixos: "/" insere, "#" navega e ">" só ações', () => {
    const insert = commands.map((item) => ({ ...item, slash: item.group === 'Inserir' }));
    expect(ids(searchCommands(insert, '/'))).toEqual(['equation', 'figure']);
    expect(ids(searchCommands(commands, '#'))).toEqual(['goto-1']);
    expect(ids(searchCommands(insert, '>'))).not.toContain('goto-1');
    expect(ids(searchCommands(insert, '>'))).not.toContain('figure');
    expect(ids(searchCommands(insert, '> pdf'))[0]).toBe('doc.pdf');
  });

  it('sobe os comandos usados recentemente', () => {
    const withoutRecent = searchCommands(commands, 'pdf');
    const withRecent = searchCommands(commands, 'pdf', { recent: ['doc.export'] });
    expect(ids(withoutRecent)[0]).toBe('doc.pdf');
    expect(ids(withRecent)[0]).toBe('doc.export');
  });

  it('sobe Formatar e Assistente quando há seleção no texto', () => {
    const context: CommandContext = {
      projectId: 'p',
      chapterId: 'c',
      editor: null,
      role: 'editor',
      language: 'pt-BR',
      hasSelection: true,
      navigate: () => undefined,
    };
    const withSelection: Command[] = [
      command({ id: 'insert.figure', title: 'Figura', group: 'Inserir', slash: true }),
      command({ id: 'format.bold', title: 'Negrito', group: 'Formatar' }),
      command({ id: 'assistant', title: 'Assistente', group: 'Assistente' }),
    ];
    const results = searchCommands(withSelection, '', { context });
    expect(ids(results).slice(0, 2)).toEqual(['format.bold', 'assistant']);
  });

  it('esconde comandos indisponíveis no contexto', () => {
    const context: CommandContext = {
      projectId: null,
      chapterId: null,
      editor: null,
      role: null,
      language: 'pt-BR',
      hasSelection: false,
      navigate: () => undefined,
    };
    const withAvailability: Command[] = [
      command({ id: 'needs-editor', title: 'Negrito', isAvailable: () => false }),
      command({ id: 'always', title: 'Negrito normal' }),
    ];
    expect(ids(searchCommands(withAvailability, '', { context }))).toEqual(['always']);
  });

  it('destaca o título e a descrição', () => {
    const [match] = searchCommands(
      [command({
        id: 'doc.pdf',
        title: 'Gerar PDF',
        description: 'Gera o PDF do projeto',
        group: 'Documento',
      })],
      'pdf',
    );
    expect(match?.titleRanges).toEqual([{ start: 6, end: 9 }]);
    expect(match?.descriptionRanges).toEqual([{ start: 7, end: 10 }]);
  });
});

describe('seções da paleta', () => {
  const commands: Command[] = [
    command({ id: 'a', title: 'Figura', group: 'Inserir', slash: true }),
    command({ id: 'b', title: 'Tabela', group: 'Inserir', slash: true }),
    command({ id: 'c', title: 'Gerar PDF', group: 'Documento' }),
    command({ id: 'd', title: 'Modo foco', group: 'Exibir' }),
  ];

  it('com a busca vazia, começa pelos recentes', () => {
    const sections = searchCommandSections(commands, '', { recent: ['d', 'a'] });
    expect(sections[0]?.title).toBe('Recentes');
    expect(sections[0]?.items.map((item) => item.command.id)).toEqual(['d', 'a']);
    const titles = sections.slice(1).map((section) => section.title);
    expect(titles).toContain('Inserir');
    expect(titles).toContain('Documento');
  });

  it('agrupa os resultados por grupo, do mais relevante ao menos', () => {
    const sections = searchCommandSections(commands, 'figura');
    expect(sections[0]?.title).toBe('Inserir');
    expect(sections[0]?.items[0]?.command.id).toBe('a');
  });

  it('respeita o limite de resultados da busca', () => {
    const many = Array.from({ length: 70 }, (_, index) =>
      command({ id: `cmd-${index}`, title: `Comando ${index}`, group: 'Documento' }),
    );
    const sections = searchCommandSections(many, 'comando', { limit: 50 });
    expect(sections.reduce((total, section) => total + section.items.length, 0)).toBe(50);
  });

  it('com prefixo, mostra o escopo inteiro na ordem do registro', () => {
    const inserir = Array.from({ length: 10 }, (_, index) =>
      command({
        id: `inserir-${index}`,
        title: `Elemento ${index}`,
        group: 'Inserir',
        slash: true,
      }),
    );
    const sections = searchCommandSections(inserir, '/');
    expect(sections).toHaveLength(1);
    expect(sections[0]?.items.map((item) => item.command.id)).toEqual(
      inserir.map((item) => item.id),
    );
  });

  it('com a busca vazia, resume cada grupo para caber na tela', () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      command({ id: `cmd-${index}`, title: `Comando ${index}`, group: 'Documento' }),
    );
    const sections = searchCommandSections(many, '');
    expect(sections).toHaveLength(1);
    expect(sections[0]?.items).toHaveLength(8);
  });

  it('o registro do editor traz os comandos de inserir e de formatar', () => {
    const insert = EDITOR_COMMANDS.filter((item) => item.slash);
    expect(insert.map((item) => item.id)).toEqual([
      'figure',
      'table',
      'equation',
      'inlineEquation',
      'citation',
      'crossref',
      'footnote',
      'acronym',
      'separator',
    ]);
    expect(EDITOR_COMMANDS.filter((item) => item.group === 'Formatar').length).toBeGreaterThan(10);
  });
});
