/**
 * Menu "/" do texto (estilo Notion).
 *
 * O menu não tem lista própria: lê os comandos de inserção do registro único
 * (`apps/web/src/commands/`), os mesmos que a paleta de comandos mostra em
 * "Inserir". Cada item traz uma descrição curta do que faz — o usuário escolhe
 * pelo efeito, não pelo nome.
 */
import type { Command, CommandGroup } from '../../commands/types';
import {
  COMMAND_GROUP_ORDER,
  searchCommands,
  type HighlightRange,
} from '../../commands/search';
import { getCommandContext, resolveCommands } from '../../commands/registry';

export type SlashMatch = {
  command: Command;
  /** Trechos do título que casaram com a busca (para destacar). */
  ranges: HighlightRange[];
};

/** Comandos que aparecem no menu "/" (os que inserem algo no texto). */
export function slashCommands(context = getCommandContext()): Command[] {
  return resolveCommands(context).filter((command) => command.slash === true);
}

/** Remove acentos e normaliza para comparações simples em outros seletores. */
export function normalizeTerm(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Filtra os comandos de inserção pelo texto digitado depois de "/".
 *
 * A busca é a mesma da paleta: acentos, sinônimos, prefixo de palavra e um
 * erro de digitação em termos longos.
 */
export function filterSlashCommands(
  query: string,
  commands: Command[] = slashCommands(),
): SlashMatch[] {
  return searchCommands(commands, query, { limit: 50 }).map((match) => ({
    command: match.command,
    ranges: match.titleRanges,
  }));
}

export interface SlashGroup {
  group: CommandGroup;
  items: SlashMatch[];
}

/** Agrupa mantendo a ordem fixa dos grupos. */
export function groupSlashMatches(matches: SlashMatch[]): SlashGroup[] {
  return COMMAND_GROUP_ORDER.map((group) => ({
    group,
    items: matches.filter((match) => match.command.group === group),
  })).filter((entry) => entry.items.length > 0);
}
