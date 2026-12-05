/**
 * Busca inteligente da paleta de comandos.
 *
 * A mesma busca serve a paleta e o menu "/" do texto. Ela ignora acentos e
 * caixa, entende sinônimos em português e inglês, tolera um erro de digitação
 * em termos longos, aceita os prefixos de escopo e devolve os trechos que
 * casaram (para destacar na lista).
 *
 * Tudo aqui é função pura, sem React e sem editor, para poder ser testado à
 * parte.
 */
import type { Command, CommandContext, CommandGroup } from './types';
import { t } from '@editmytex/shared';

/** Prefixos que restringem o escopo da busca. */
export type QueryPrefix = '' | '/' | '>' | '#';

export interface QueryParts {
  prefix: QueryPrefix;
  /** Texto digitado depois do prefixo. */
  term: string;
}

export interface HighlightRange {
  start: number;
  end: number;
}

export interface CommandMatch {
  command: Command;
  score: number;
  /**
   * O comando só casou por um trecho no meio de uma palavra (ou por iniciais e
   * subsequências): vale como resultado, mas fica de fora quando a busca já
   * tem resultados diretos.
   */
  weak: boolean;
  /** Trechos do título que casaram (índices no texto original). */
  titleRanges: HighlightRange[];
  /** Trechos da descrição que casaram (índices no texto original). */
  descriptionRanges: HighlightRange[];
}

export interface SearchOptions {
  context?: CommandContext | null;
  /** Identificadores dos comandos usados recentemente, do mais recente ao mais antigo. */
  recent?: readonly string[];
  /** Quantidade máxima de resultados (padrão: 50). */
  limit?: number;
}

export interface CommandSection {
  /** "Recentes" na paleta vazia; nos demais casos, o nome do grupo. */
  title: string;
  items: CommandMatch[];
}

/** Ordem fixa dos grupos na interface (docs/UX-PRINCIPIOS.md). */
export const COMMAND_GROUP_ORDER: CommandGroup[] = [
  'Inserir',
  'Formatar',
  'Ir para',
  'Documento',
  'Projeto',
  'Assistente',
  'Exibir',
  'Conta',
];

/** Nome do grupo exibido na paleta, no idioma da interface. */
export function commandGroupLabel(group: CommandGroup): string {
  const labels: Record<CommandGroup, string> = {
    Inserir: t('Inserir'),
    Formatar: t('Formatar'),
    'Ir para': t('Ir para'),
    Documento: t('Documento'),
    Projeto: t('Projeto'),
    Assistente: t('Assistente'),
    Exibir: t('Exibir'),
    Conta: t('Conta'),
  };
  return labels[group];
}

/** Sinônimos usados pela busca, agrupados por ideia (pt e en). */
const SYNONYM_GROUPS: string[][] = [
  ['pdf', 'exportar', 'baixar', 'download', 'export', 'imprimir'],
  ['gerar', 'criar', 'geracao', 'generate'],
  ['equacao', 'formula', 'equation', 'math', 'matematica', 'latex'],
  ['citacao', 'referencia', 'citar', 'cite', 'citation', 'bibliografia'],
  ['figura', 'imagem', 'foto', 'figure', 'image', 'grafico', 'ilustracao'],
  ['capitulo', 'secao', 'section', 'chapter'],
  ['sumario', 'indice', 'toc', 'outline'],
  ['historico', 'versao', 'voltar', 'history', 'version', 'reverter', 'restaurar'],
  ['compartilhar', 'orientador', 'revisor', 'share', 'convidar', 'colaborador', 'colaborar'],
  ['foco', 'concentracao', 'focus', 'zen'],
  ['sigla', 'abreviatura', 'acronimo', 'abbreviation', 'acronym'],
  ['tabela', 'table'],
  ['nota', 'rodape', 'footnote'],
  ['pendente', 'pending', 'marcar'],
  ['negrito', 'bold', 'forte'],
  ['italico', 'italic', 'enfase'],
  ['sublinhado', 'underline'],
  ['tachado', 'riscado', 'strikethrough'],
  ['titulo', 'heading', 'cabecalho'],
  ['lista', 'list', 'marcadores', 'bullets'],
  ['alinhamento', 'alinhar', 'align', 'centralizar', 'justificar'],
  ['limpar', 'remover', 'clear', 'formatacao', 'format'],
  ['verificar', 'revisar', 'revisao', 'review', 'checar'],
  ['salvar', 'save', 'guardar'],
  ['configuracoes', 'settings', 'ajustes', 'preferencias'],
  ['sair', 'logout', 'encerrar'],
  ['conta', 'perfil', 'usuario', 'account', 'profile'],
  ['assistente', 'assistant', 'deepseek', 'escrever', 'continuar'],
  ['comentario', 'comentar', 'comment'],
  ['duplicar', 'duplicate', 'copiar'],
  ['projetos', 'projects', 'documentos'],
  ['importar', 'import', 'enviar'],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const term of group) {
    const current = SYNONYMS.get(term) ?? [];
    for (const other of group) {
      if (other !== term && !current.includes(other)) current.push(other);
    }
    SYNONYMS.set(term, current);
  }
}

/** Termos equivalentes ao digitado (inclui o próprio termo). */
export function synonymsFor(term: string): string[] {
  const normalized = normalize(term);
  if (!normalized) return [];
  return [normalized, ...(SYNONYMS.get(normalized) ?? [])];
}

/** Minúsculas, sem acentos e com pontuação reduzida a espaço. */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Separa o prefixo de escopo ("/", ">" ou "#") do texto buscado. */
export function parseQuery(raw: string): QueryParts {
  const text = raw.trimStart();
  const first = text[0];
  if (first === '/' || first === '>' || first === '#') {
    return { prefix: first, term: text.slice(1).trim() };
  }
  return { prefix: '', term: text.trim() };
}

interface NormalizedText {
  text: string;
  /** Cada posição do texto normalizado aponta para o índice no original. */
  map: number[];
}

function normalizeWithMap(value: string): NormalizedText {
  const chars: string[] = [];
  const map: number[] = [];

  for (let index = 0; index < value.length; index += 1) {
    const base = value[index]!.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    for (const char of base) {
      const normalized = /[a-z0-9]/.test(char) ? char : ' ';
      chars.push(normalized);
      map.push(index);
    }
  }

  // Espaços repetidos e das pontas não ajudam na busca.
  const text: string[] = [];
  const trimmedMap: number[] = [];
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]!;
    if (char === ' ' && (text.length === 0 || text[text.length - 1] === ' ')) continue;
    text.push(char);
    trimmedMap.push(map[index]!);
  }
  while (text.length > 0 && text[text.length - 1] === ' ') {
    text.pop();
    trimmedMap.pop();
  }

  return { text: text.join(''), map: trimmedMap };
}

interface Word {
  text: string;
  /** Início e fim no texto normalizado. */
  start: number;
  end: number;
  /** Início e fim no texto original. */
  originalStart: number;
  originalEnd: number;
}

function splitWords(normalized: NormalizedText): Word[] {
  const words: Word[] = [];
  let start = 0;
  for (let index = 0; index <= normalized.text.length; index += 1) {
    const isBoundary = index === normalized.text.length || normalized.text[index] === ' ';
    if (!isBoundary) continue;
    if (index > start) {
      words.push({
        text: normalized.text.slice(start, index),
        start,
        end: index,
        originalStart: normalized.map[start]!,
        originalEnd: normalized.map[index - 1]! + 1,
      });
    }
    start = index + 1;
  }
  return words;
}

function wordRange(word: Word): HighlightRange {
  return { start: word.originalStart, end: word.originalEnd };
}

function rangeFromIndices(map: number[], from: number, to: number): HighlightRange {
  return { start: map[from]!, end: map[to - 1]! + 1 };
}

/** Junta índices consecutivos em trechos contínuos. */
function rangesFromIndices(map: number[], indices: readonly number[]): HighlightRange[] {
  const ranges: HighlightRange[] = [];
  let start = -1;
  let previous = -2;
  for (const index of indices) {
    if (index !== previous + 1) {
      if (start >= 0) ranges.push(rangeFromIndices(map, start, previous + 1));
      start = index;
    }
    previous = index;
  }
  if (start >= 0) ranges.push(rangeFromIndices(map, start, previous + 1));
  return ranges;
}

/**
 * Um erro de digitação: uma letra trocada, faltando, sobrando ou duas letras
 * vizinhas invertidas ("figrua" para "figura").
 */
export function hasSingleTypo(left: string, right: string): boolean {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1) return false;

  if (left.length === right.length) {
    const mismatches: number[] = [];
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) mismatches.push(index);
    }
    if (mismatches.length === 1) return true;
    if (mismatches.length === 2) {
      const first = mismatches[0]!;
      const second = mismatches[1]!;
      return (
        second === first + 1 && left[first] === right[second] && left[second] === right[first]
      );
    }
    return false;
  }

  const longer = left.length > right.length ? left : right;
  const shorter = left.length > right.length ? right : left;
  let longIndex = 0;
  let shortIndex = 0;
  let skipped = false;
  while (longIndex < longer.length && shortIndex < shorter.length) {
    if (longer[longIndex] === shorter[shortIndex]) {
      longIndex += 1;
      shortIndex += 1;
      continue;
    }
    if (skipped) return false;
    skipped = true;
    longIndex += 1;
  }
  return true;
}

/** Índices da subsequência, tolerando até `maxSkips` letras puladas. */
function subsequenceIndices(
  term: string,
  word: string,
  maxSkips: number,
): number[] | null {
  const indices: number[] = [];
  let position = 0;
  let skips = 0;

  for (const char of term) {
    while (position < word.length && word[position] !== char) {
      position += 1;
      skips += 1;
    }
    if (position >= word.length) return null;
    indices.push(position);
    position += 1;
  }
  return skips <= maxSkips ? indices : null;
}

/** Letras iniciais de palavras seguidas ("gp" encontra "Gerar PDF"). */
function initialsIndices(term: string, words: Word[]): number[] | null {
  if (term.length < 2) return null;
  const indices: number[] = [];
  let wordIndex = 0;
  for (const char of term) {
    let found = -1;
    for (let index = wordIndex; index < words.length; index += 1) {
      if (words[index]!.text.startsWith(char)) {
        found = index;
        break;
      }
    }
    if (found === -1) return null;
    indices.push(words[found]!.start);
    wordIndex = found + 1;
  }
  return indices;
}

/** Como o termo casou com o texto do comando. */
export type MatchQuality = 'exact' | 'prefix' | 'inside' | 'typo' | 'loose';

export interface FieldMatch {
  /** Similaridade de 0 a 1. */
  score: number;
  quality: MatchQuality;
  ranges: HighlightRange[];
}

const TYPO_MIN_LENGTH = 4;

/** Palavras de ligação que não ajudam a escolher um comando. */
const STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'ao', 'aos', 'de', 'da', 'do', 'das', 'dos',
  'e', 'em', 'na', 'no', 'nas', 'nos', 'para', 'por', 'com', 'um', 'uma', 'que',
]);

/**
 * Compara um termo (sem espaços) com um texto do comando.
 *
 * A pontuação desce por qualidade do casamento: texto inteiro ou palavra
 * exata, começo do texto, começo de palavra, trecho no meio da palavra, erro
 * de digitação, iniciais de palavras e, por fim, subsequência dentro da palavra.
 */
export function scoreField(field: string, term: string, allowTypo = true): FieldMatch | null {
  const normalizedTerm = normalize(term).replace(/ /g, '');
  if (!normalizedTerm || !field) return null;

  const normalized = normalizeWithMap(field);
  if (!normalized.text) return null;
  const words = splitWords(normalized);

  if (normalized.text === normalizedTerm) {
    return {
      score: 1,
      quality: 'exact',
      ranges: [rangeFromIndices(normalized.map, 0, normalized.text.length)],
    };
  }

  let best: FieldMatch | null = null;
  const keep = (candidate: FieldMatch) => {
    if (!best || candidate.score > best.score) best = candidate;
  };

  const firstWord = words[0];
  if (firstWord && firstWord.text.startsWith(normalizedTerm)) {
    keep({
      score: 0.95,
      quality: 'prefix',
      ranges: [rangeFromIndices(normalized.map, 0, normalizedTerm.length)],
    });
  }

  for (const word of words) {
    if (word.text === normalizedTerm) {
      return { score: 1, quality: 'exact', ranges: [wordRange(word)] };
    }
    if (word.text.startsWith(normalizedTerm)) {
      keep({
        score: 0.85,
        quality: 'prefix',
        ranges: [rangeFromIndices(normalized.map, word.start, word.start + normalizedTerm.length)],
      });
      continue;
    }
    // Termos curtos casando no meio da palavra trazem ruído ("fig" em
    // "configurações"); só valem a pena a partir de quatro letras — e, mesmo
    // assim, com peso mínimo: o comando só aparece quando não há resultado
    // direto para o que foi digitado.
    const inside = normalizedTerm.length >= 4 ? word.text.indexOf(normalizedTerm) : -1;
    if (inside >= 0) {
      keep({
        score: 0.3,
        quality: 'inside',
        ranges: [
          rangeFromIndices(
            normalized.map,
            word.start + inside,
            word.start + inside + normalizedTerm.length,
          ),
        ],
      });
      continue;
    }
    if (allowTypo && normalizedTerm.length >= TYPO_MIN_LENGTH) {
      if (
        Math.abs(word.text.length - normalizedTerm.length) <= 1 &&
        hasSingleTypo(word.text, normalizedTerm)
      ) {
        keep({ score: 0.7, quality: 'typo', ranges: [wordRange(word)] });
        continue;
      }
      if (word.text.length > normalizedTerm.length) {
        const prefix = word.text.slice(0, normalizedTerm.length);
        if (hasSingleTypo(prefix, normalizedTerm)) {
          keep({
            score: 0.65,
            quality: 'typo',
            ranges: [
              rangeFromIndices(
                normalized.map,
                word.start,
                word.start + normalizedTerm.length,
              ),
            ],
          });
          continue;
        }
      }
    }
  }

  if (best) return best;

  const initials = initialsIndices(normalizedTerm, words);
  if (initials) {
    keep({ score: 0.5, quality: 'loose', ranges: rangesFromIndices(normalized.map, initials) });
  }

  if (normalizedTerm.length >= 2) {
    for (const word of words) {
      const indices = subsequenceIndices(normalizedTerm, word.text, 1);
      if (!indices) continue;
      keep({
        score: 0.35,
        quality: 'loose',
        ranges: rangesFromIndices(
          normalized.map,
          indices.map((index) => word.start + index),
        ),
      });
      break;
    }
  }

  return best;
}

const FIELD_WEIGHT = {
  title: 1,
  keywords: 0.75,
  description: 0.5,
  group: 0.4,
} as const;

function inPrefix(command: Command, prefix: QueryPrefix): boolean {
  switch (prefix) {
    case '/':
      return command.slash === true || command.group === 'Inserir';
    case '#':
      return command.group === 'Ir para';
    case '>':
      return command.group !== 'Ir para' && command.slash !== true;
    default:
      return true;
  }
}

/** Bônus por grupo relevante ao contexto atual (com seleção, Formatar sobe). */
function contextBoost(command: Command, context: CommandContext | null | undefined): number {
  if (!context) return 0;
  let boost = 0;
  if (context.hasSelection) {
    if (command.group === 'Formatar') boost += 0.1;
    if (command.group === 'Assistente') boost += 0.06;
  }
  if (context.editor?.isEditable) {
    if (command.group === 'Inserir') boost += 0.03;
    if (command.group === 'Formatar') boost += 0.02;
  }
  if (context.projectId && (command.group === 'Documento' || command.group === 'Projeto')) {
    boost += 0.03;
  }
  return boost;
}

/** Bônus por uso recente (o último comando usado vem primeiro). */
function recentBoost(command: Command, recent: readonly string[] | undefined): number {
  if (!recent || recent.length === 0) return 0;
  const index = recent.indexOf(command.id);
  if (index < 0) return 0;
  return Math.max(0.04, 0.18 - index * 0.03);
}

function mergeRanges(ranges: HighlightRange[]): HighlightRange[] {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort(
    (left, right) => left.start - right.start || left.end - right.end,
  );
  const merged: HighlightRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
      continue;
    }
    merged.push({ ...range });
  }
  return merged;
}

type MatchSource = 'title' | 'keywords' | 'description' | 'group';

interface ScoredField {
  score: number;
  quality: MatchQuality;
  ranges: HighlightRange[];
  source: MatchSource;
}

/**
 * O casamento é direto quando o termo abre (ou é) uma palavra do título, ou
 * quando é uma palavra inteira nos demais campos. O que só aparece no meio de
 * uma palavra fica como resultado secundário.
 */
function isDirectMatch(field: ScoredField): boolean {
  if (field.source === 'group') return false;
  if (field.source === 'title') {
    return field.quality === 'exact' || field.quality === 'prefix';
  }
  return field.quality === 'exact';
}

/**
 * Pontua um comando para o texto digitado.
 *
 * Devolve `null` quando o comando não casa com algum dos termos (a busca é do
 * tipo "todos os termos") ou quando está fora do escopo pedido pelo prefixo.
 */
export function scoreCommand(
  command: Command,
  query: string,
  options: SearchOptions = {},
): CommandMatch | null {
  const { prefix, term } = parseQuery(query);
  if (!inPrefix(command, prefix)) return null;

  const context = options.context ?? null;
  if (context && command.isAvailable && !command.isAvailable(context)) return null;

  const keywords = (command.keywords ?? []).join(' ');
  const fields = [
    { text: command.title, weight: FIELD_WEIGHT.title },
    { text: keywords, weight: FIELD_WEIGHT.keywords },
    { text: command.description ?? '', weight: FIELD_WEIGHT.description },
    { text: command.group, weight: FIELD_WEIGHT.group },
  ];

  const tokens = normalize(term).split(' ').filter(Boolean);
  const meaningful = tokens.filter((token) => !STOPWORDS.has(token));
  const searched = meaningful.length > 0 ? meaningful : tokens;
  let base = 0;
  let weak = false;
  const titleRanges: HighlightRange[] = [];
  const descriptionRanges: HighlightRange[] = [];

  if (searched.length === 0) {
    base = 1;
  } else {
    for (const token of searched) {
      const normalizedToken = normalize(token);
      let best: ScoredField | null = null;
      for (const variant of synonymsFor(token)) {
        // O sinônimo já é uma aproximação; a tolerância a erro fica só no termo digitado.
        const allowTypo = variant === normalizedToken;
        for (const [source, field] of [
          ['title', fields[0]!],
          ['keywords', fields[1]!],
          ['description', fields[2]!],
          ['group', fields[3]!],
        ] as const) {
          if (!field.text) continue;
          const match = scoreField(field.text, variant, allowTypo);
          if (!match) continue;
          const value = match.score * field.weight;
          if (!best || value > best.score) {
            best = {
              score: value,
              quality: match.quality,
              ranges: match.ranges,
              source,
            };
          }
          if (value >= 0.25) {
            if (source === 'title') titleRanges.push(...match.ranges);
            if (source === 'description') descriptionRanges.push(...match.ranges);
          }
        }
      }
      if (!best) return null;
      if (!isDirectMatch(best)) weak = true;
      base += best.score;
    }
    base /= searched.length;
  }

  return {
    command,
    score: base + recentBoost(command, options.recent) + contextBoost(command, context),
    weak,
    titleRanges: mergeRanges(titleRanges),
    descriptionRanges: mergeRanges(descriptionRanges),
  };
}

function compareByScore(left: CommandMatch, right: CommandMatch): number {
  return right.score - left.score;
}

/**
 * Quando a busca encontra resultados diretos, os casamentos só no meio de
 * palavras (como "figura" em "configurações") deixam de aparecer: eles só
 * valem quando não há nada melhor.
 */
function preferDirect(matches: CommandMatch[]): CommandMatch[] {
  const direct = matches.filter((match) => !match.weak);
  return direct.length > 0 ? direct : matches;
}

function compareMatches(left: CommandMatch, right: CommandMatch): number {
  if (right.score !== left.score) return right.score - left.score;
  // Entre empates, o comando de nome mais curto costuma ser o mais direto.
  const lengthDiff = left.command.title.length - right.command.title.length;
  if (lengthDiff !== 0) return lengthDiff;
  return left.command.title.localeCompare(right.command.title, 'pt-BR');
}

/** Resultados em ordem de relevância (sem agrupar). */
export function searchCommands(
  commands: readonly Command[],
  query: string,
  options: SearchOptions = {},
): CommandMatch[] {
  const limit = options.limit ?? 50;
  const matches: CommandMatch[] = [];
  for (const command of commands) {
    const match = scoreCommand(command, query, options);
    if (match) matches.push(match);
  }
  return preferDirect(matches).sort(compareByScore).slice(0, limit);
}

function groupOrderIndex(group: CommandGroup): number {
  const index = COMMAND_GROUP_ORDER.indexOf(group);
  return index < 0 ? COMMAND_GROUP_ORDER.length : index;
}

function trimSections(sections: CommandSection[], limit: number): CommandSection[] {
  const result: CommandSection[] = [];
  let count = 0;
  for (const section of sections) {
    if (count >= limit) break;
    const items = section.items.slice(0, limit - count);
    if (items.length === 0) continue;
    result.push({ title: section.title, items });
    count += items.length;
  }
  return result;
}

/** Quantos comandos de cada grupo a paleta mostra antes de o usuário digitar. */
const EMPTY_QUERY_GROUP_LIMIT = 8;

function sectionsFromMatches(
  matches: CommandMatch[],
  options: SearchOptions,
  emptyQuery: boolean,
  summarized = false,
): CommandSection[] {
  const limit = options.limit ?? 50;
  const recentIds = options.recent ?? [];

  if (emptyQuery) {
    const recentItems: CommandMatch[] = [];
    if (recentIds.length > 0) {
      for (const id of recentIds) {
        const match = matches.find((item) => item.command.id === id);
        if (match && !recentItems.includes(match)) recentItems.push(match);
        if (recentItems.length >= 6) break;
      }
    }
    const recentSet = new Set(recentItems.map((item) => item.command.id));
    const sections: CommandSection[] = [];
    if (recentItems.length > 0) sections.push({ title: t('Recentes'), items: recentItems });

    const byGroup = new Map<CommandGroup, CommandMatch[]>();
    for (const match of matches) {
      if (recentSet.has(match.command.id)) continue;
      const list = byGroup.get(match.command.group) ?? [];
      list.push(match);
      byGroup.set(match.command.group, list);
    }
    const groups = [...byGroup.entries()]
      .map(([group, items]) => ({
        group,
        items: summarized ? items.slice(0, EMPTY_QUERY_GROUP_LIMIT) : items,
        best: Math.max(...items.map((item) => item.score)),
      }))
      .sort((left, right) => {
        const relevance = right.best - left.best;
        if (Math.abs(relevance) > 0.0001) return relevance;
        return groupOrderIndex(left.group) - groupOrderIndex(right.group);
      })
      .map((entry) => ({ title: commandGroupLabel(entry.group), items: entry.items }));
    return trimSections([...sections, ...groups], limit);
  }

  const byGroup = new Map<CommandGroup, CommandMatch[]>();
  for (const match of matches) {
    const list = byGroup.get(match.command.group) ?? [];
    list.push(match);
    byGroup.set(match.command.group, list);
  }
  const sections = [...byGroup.entries()]
    .map(([group, items]) => ({
      title: commandGroupLabel(group),
      items: items.sort(compareMatches),
      best: items[0]?.score ?? 0,
    }))
    .sort((left, right) => {
      if (right.best !== left.best) return right.best - left.best;
      return (
        groupOrderIndex(left.title as CommandGroup) -
        groupOrderIndex(right.title as CommandGroup)
      );
    })
    .map(({ title, items }) => ({ title, items }));

  return trimSections(sections, limit);
}

/**
 * Resultados agrupados para a paleta.
 *
 * Com a busca vazia, a primeira seção é "Recentes" e as demais mostram os
 * comandos do contexto. Com prefixo, o escopo do prefixo vale para tudo.
 */
export function searchCommandSections(
  commands: readonly Command[],
  query: string,
  options: SearchOptions = {},
): CommandSection[] {
  const { prefix, term } = parseQuery(query);
  const emptyQuery = normalize(term).length === 0;
  const matches: CommandMatch[] = [];
  for (const command of commands) {
    const match = scoreCommand(command, query, options);
    if (match) matches.push(match);
  }
  const preferred = preferDirect(matches);

  if (emptyQuery && prefix === '') {
    // Paleta vazia: recentes e um resumo de cada grupo.
    return sectionsFromMatches(preferred, options, true, true);
  }
  if (emptyQuery) {
    // Com prefixo, o escopo é estreito: a lista inteira, na ordem do registro.
    return sectionsFromMatches(preferred, { ...options, recent: [] }, true).filter(
      (section) => section.title !== 'Recentes',
    );
  }
  return sectionsFromMatches(preferred.sort(compareMatches), options, false);
}
