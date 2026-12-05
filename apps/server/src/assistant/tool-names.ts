/**
 * Nomes das ferramentas do chat do Assistente.
 *
 * A lista vem do contrato (`packages/shared/src/api.ts`) e separa o que roda no
 * servidor (dados do projeto e busca externa) do que roda no navegador (ações
 * no capítulo aberto).
 */
import type {
  AssistantClientToolName,
  AssistantServerToolName,
  AssistantToolName,
} from '@editmytex/shared';

export const ASSISTANT_SERVER_TOOL_NAMES = [
  'buscar_referencias',
  'listar_referencias',
  'adicionar_referencia',
  'listar_siglas',
  'adicionar_sigla',
  'listar_capitulos',
  'ler_capitulo',
  'ver_erro_compilacao',
] as const satisfies readonly AssistantServerToolName[];

export const ASSISTANT_CLIENT_TOOL_NAMES = [
  'inserir_citacao',
  'marcar_sigla',
  'propor_texto',
  'verificar_documento',
] as const satisfies readonly AssistantClientToolName[];

export const ASSISTANT_TOOL_NAMES = [
  ...ASSISTANT_SERVER_TOOL_NAMES,
  ...ASSISTANT_CLIENT_TOOL_NAMES,
] as const;

const SERVER_TOOLS = new Set<string>(ASSISTANT_SERVER_TOOL_NAMES);
const CLIENT_TOOLS = new Set<string>(ASSISTANT_CLIENT_TOOL_NAMES);

export function isServerToolName(name: string): name is AssistantServerToolName {
  return SERVER_TOOLS.has(name);
}

export function isClientToolName(name: string): name is AssistantClientToolName {
  return CLIENT_TOOLS.has(name);
}

export function isAssistantToolName(name: string): name is AssistantToolName {
  return SERVER_TOOLS.has(name) || CLIENT_TOOLS.has(name);
}
