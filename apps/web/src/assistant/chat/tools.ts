/**
 * Nomes e rótulos das ferramentas do chat do Assistente.
 *
 * A lista repete o contrato de `packages/shared/src/api.ts` porque os tipos não
 * chegam ao navegador em tempo de execução. Além de validar os eventos do
 * stream, o mapa de rótulos dá o texto de "em andamento" de cada cartão.
 */
import type {
  AssistantClientToolName,
  AssistantServerToolName,
  AssistantToolName,
} from '@editmytex/shared';

export const SERVER_TOOL_NAMES = [
  'buscar_referencias',
  'listar_referencias',
  'adicionar_referencia',
  'listar_siglas',
  'adicionar_sigla',
  'listar_capitulos',
  'ler_capitulo',
  'ver_erro_compilacao',
] as const satisfies readonly AssistantServerToolName[];

export const CLIENT_TOOL_NAMES = [
  'inserir_citacao',
  'marcar_sigla',
  'propor_texto',
  'verificar_documento',
] as const satisfies readonly AssistantClientToolName[];

const ALL_TOOL_NAMES = new Set<string>([...SERVER_TOOL_NAMES, ...CLIENT_TOOL_NAMES]);
const CLIENT_TOOL_NAME_SET = new Set<string>(CLIENT_TOOL_NAMES);

export function isAssistantToolName(value: string): value is AssistantToolName {
  return ALL_TOOL_NAMES.has(value);
}

export function isClientToolName(value: string): value is AssistantClientToolName {
  return CLIENT_TOOL_NAME_SET.has(value);
}

/** Rótulo do cartão enquanto a ferramenta roda (antes do resumo final). */
export const TOOL_RUNNING_LABEL: Record<AssistantToolName, string> = {
  buscar_referencias: 'Buscando referências…',
  listar_referencias: 'Consultando a bibliografia…',
  adicionar_referencia: 'Adicionando referência…',
  listar_siglas: 'Consultando as siglas…',
  adicionar_sigla: 'Adicionando sigla…',
  listar_capitulos: 'Listando os capítulos…',
  ler_capitulo: 'Lendo o capítulo…',
  ver_erro_compilacao: 'Consultando o erro da geração do PDF…',
  inserir_citacao: 'Inserindo citação…',
  marcar_sigla: 'Marcando a sigla no capítulo…',
  propor_texto: 'Preparando uma proposta de texto…',
  verificar_documento: 'Verificando o documento…',
};

/** Nome curto da ferramenta, usado como título do cartão. */
export const TOOL_LABEL: Record<AssistantToolName, string> = {
  buscar_referencias: 'Buscar referências',
  listar_referencias: 'Listar referências',
  adicionar_referencia: 'Adicionar referência',
  listar_siglas: 'Listar siglas',
  adicionar_sigla: 'Adicionar sigla',
  listar_capitulos: 'Listar capítulos',
  ler_capitulo: 'Ler capítulo',
  ver_erro_compilacao: 'Erro do PDF',
  inserir_citacao: 'Inserir citação',
  marcar_sigla: 'Marcar sigla',
  propor_texto: 'Proposta de texto',
  verificar_documento: 'Verificar documento',
};
