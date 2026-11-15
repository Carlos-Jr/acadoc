/**
 * Comandos do menu "/" (estilo Notion).
 *
 * A lista é agrupada em Texto, Inserir e Acadêmico e cada comando traz uma
 * descrição curta do que faz — o usuário escolhe pelo efeito, não pelo nome.
 * O destaque das letras que casam com a busca é calculado aqui, sem depender de
 * React, para poder ser testado à parte.
 */

export type SlashGroup = 'Texto' | 'Inserir' | 'Acadêmico';

export type SlashCommandId =
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bulletList'
  | 'orderedList'
  | 'blockquote'
  | 'table'
  | 'figure'
  | 'equation'
  | 'inlineEquation'
  | 'citation'
  | 'crossref'
  | 'footnote'
  | 'separator'
  | 'acronym'
  | 'assistant'
  | 'focus';

export interface SlashCommand {
  id: SlashCommandId;
  label: string;
  description: string;
  group: SlashGroup;
  /** Atalho já implementado pelo editor (mostrado à direita do item). */
  shortcut?: string;
  /** Termos extras que também encontram o comando na busca. */
  keywords?: string[];
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'heading1',
    label: 'Título 1',
    description: 'Título de capítulo ou de seção principal',
    group: 'Texto',
    shortcut: 'Ctrl+Alt+1',
    keywords: ['h1', 'capitulo', 'secao'],
  },
  {
    id: 'heading2',
    label: 'Título 2',
    description: 'Subseção do texto',
    group: 'Texto',
    shortcut: 'Ctrl+Alt+2',
    keywords: ['h2', 'subsecao'],
  },
  {
    id: 'heading3',
    label: 'Título 3',
    description: 'Subdivisão da subseção',
    group: 'Texto',
    shortcut: 'Ctrl+Alt+3',
    keywords: ['h3', 'subsecao'],
  },
  {
    id: 'bulletList',
    label: 'Lista',
    description: 'Lista com marcadores',
    group: 'Texto',
    shortcut: 'Ctrl+Shift+8',
    keywords: ['marcadores', 'bullets'],
  },
  {
    id: 'orderedList',
    label: 'Lista numerada',
    description: 'Lista em ordem numérica',
    group: 'Texto',
    shortcut: 'Ctrl+Shift+7',
    keywords: ['numeros', 'ordenada'],
  },
  {
    id: 'blockquote',
    label: 'Citação em bloco',
    description: 'Trecho longo destacado, com recuo e itálico',
    group: 'Texto',
    keywords: ['citacao longa', 'quote'],
  },
  {
    id: 'separator',
    label: 'Separador',
    description: 'Linha horizontal entre partes do texto',
    group: 'Texto',
    keywords: ['linha', 'divisor', 'hr'],
  },
  {
    id: 'table',
    label: 'Tabela',
    description: 'Tabela com legenda, numeração e fonte',
    group: 'Inserir',
    keywords: ['dados', 'grade'],
  },
  {
    id: 'figure',
    label: 'Figura',
    description: 'Imagem do projeto com legenda e numeração',
    group: 'Inserir',
    keywords: ['imagem', 'foto', 'grafico'],
  },
  {
    id: 'equation',
    label: 'Equação',
    description: 'fórmula numerada em destaque',
    group: 'Inserir',
    keywords: ['formula', 'latex', 'matematica'],
  },
  {
    id: 'inlineEquation',
    label: 'Equação em linha',
    description: 'Fórmula curta dentro do parágrafo',
    group: 'Inserir',
    keywords: ['formula', 'latex', 'inline'],
  },
  {
    id: 'citation',
    label: 'Citação bibliográfica',
    description: 'Referência da bibliografia com autor e ano',
    group: 'Acadêmico',
    shortcut: '@',
    keywords: ['referencia', 'autor', 'bib'],
  },
  {
    id: 'crossref',
    label: 'Referência cruzada',
    description: 'cita uma seção, figura, tabela ou equação com número automático',
    group: 'Acadêmico',
    keywords: ['ref', 'secao', 'figura', 'tabela', 'equacao'],
  },
  {
    id: 'footnote',
    label: 'Nota de rodapé',
    description: 'observação no pé da página',
    group: 'Acadêmico',
    shortcut: 'Ctrl+Enter',
    keywords: ['nota', 'rodape', 'footnote'],
  },
  {
    id: 'acronym',
    label: 'Sigla',
    description: 'Sigla cadastrada no projeto, com a forma longa na primeira vez',
    group: 'Acadêmico',
    keywords: ['abreviacao', 'acronym'],
  },
  {
    id: 'assistant',
    label: 'Assistente',
    description: 'escreve ou continua o texto a partir do cursor',
    group: 'Acadêmico',
    keywords: ['ia', 'deepseek', 'continuar', 'ajuda'],
  },
  {
    id: 'focus',
    label: 'Modo foco',
    description: 'mostra só o texto, sem distrações',
    group: 'Texto',
    keywords: ['concentrar', 'zen', 'typewriter'],
  },
];

/** Remove acentos e normaliza para a busca. */
export function normalizeTerm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Índices (no texto original) das letras que casam em sequência. */
export function matchIndices(label: string, query: string): number[] | null {
  const term = normalizeTerm(query.trim());
  if (!term) return [];
  const indices: number[] = [];
  let position = 0;

  for (const char of term) {
    if (char === ' ') continue;
    let found = -1;
    while (position < label.length) {
      if (normalizeTerm(label[position]!) === char) {
        found = position;
        position += 1;
        break;
      }
      position += 1;
    }
    if (found === -1) return null;
    indices.push(found);
  }
  return indices;
}

export interface SlashMatch {
  command: SlashCommand;
  /** Letras do rótulo que devem aparecer destacadas. */
  indices: number[];
}

function haystack(command: SlashCommand): string {
  return normalizeTerm(
    [command.label, command.description, ...(command.keywords ?? [])].join(' '),
  );
}

/**
 * Filtra os comandos pelo texto digitado depois de "/".
 *
 * A busca considera o rótulo (com destaque das letras que casam), a descrição e
 * as palavras-chave. Comandos com o rótulo casando vêm antes.
 */
export function filterCommands(
  query: string,
  commands: SlashCommand[] = SLASH_COMMANDS,
): SlashMatch[] {
  const term = normalizeTerm(query.trim());
  if (!term) return commands.map((command) => ({ command, indices: [] }));

  const labelMatches: SlashMatch[] = [];
  const otherMatches: SlashMatch[] = [];

  for (const command of commands) {
    const indices = matchIndices(command.label, term);
    if (indices) {
      labelMatches.push({ command, indices });
      continue;
    }
    if (haystack(command).includes(term)) {
      otherMatches.push({ command, indices: [] });
    }
  }

  return [...labelMatches, ...otherMatches];
}

export interface CommandGroup {
  group: SlashGroup;
  items: SlashMatch[];
}

const GROUP_ORDER: SlashGroup[] = ['Texto', 'Inserir', 'Acadêmico'];

/** Agrupa mantendo a ordem fixa das categorias. */
export function groupSlashMatches(matches: SlashMatch[]): CommandGroup[] {
  return GROUP_ORDER.map((group) => ({
    group,
    items: matches.filter((match) => match.command.group === group),
  })).filter((entry) => entry.items.length > 0);
}
