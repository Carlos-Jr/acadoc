import { PluginKey } from '@tiptap/pm/state';

/**
 * Chaves dos plugins de sugestão do editor.
 *
 * Ficam aqui para que o menu (que precisa encerrar a sugestão ao clicar fora)
 * use exatamente a mesma chave registrada pela extensão.
 */
export const slashSuggestionKey = new PluginKey('editmytexSlashCommands');
export const citationSuggestionKey = new PluginKey('editmytexCitationSuggestions');
