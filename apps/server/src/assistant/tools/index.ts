/**
 * Ferramentas de SERVIDOR do chat do Assistente.
 *
 * Cada ferramenta declara o JSON Schema enviado ao modelo e um schema Zod que
 * valida os argumentos antes de qualquer escrita. Argumentos inválidos viram
 * resultado `ok: false` (o modelo pode corrigir), nunca erro HTTP.
 */
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type { AssistantServerToolName } from '@editmytex/shared';

import { BIB_ENTRY_TYPES } from '../../http/schemas.js';
import type { ChatTool, FetchLike } from '../client.js';
import { isServerToolName } from '../tool-names.js';
import {
  addAcronym,
  listAcronymSummaries,
} from './acronyms.js';
import { listChapterOverviews, readChapter } from './chapters.js';
import { readLatestCompileError } from './compile.js';
import {
  addReferenceByDoi,
  addReferenceFromData,
  listReferences,
  referenceDataProblem,
  referenceLabel,
  referenceLookupMessage,
  searchReferences,
  ReferenceSearchError,
  DEFAULT_REFERENCE_LIMIT,
  MAX_REFERENCE_LIMIT,
} from './references.js';
import { t } from '@editmytex/shared';

export interface ServerToolContext {
  db: DatabaseSync;
  projectId: string;
  userId: string;
  /** Sinal do pedido HTTP; aborta buscas externas quando o navegador desconecta. */
  signal?: AbortSignal;
}

export interface ToolResult {
  ok: boolean;
  /** Resumo curto em português para exibir no chat. */
  summary: string;
  /** Dados devolvidos ao modelo (serializados em JSON). */
  data: Record<string, unknown>;
}

interface ToolDefinition {
  name: AssistantServerToolName;
  description: string;
  parameters: Record<string, unknown>;
  schema: z.ZodType<Record<string, unknown>>;
  run: (args: Record<string, unknown>, context: ServerToolContext) => Promise<ToolResult>;
}

function defineTool<S extends z.ZodType<Record<string, unknown>>>(definition: {
  name: AssistantServerToolName;
  description: string;
  parameters: Record<string, unknown>;
  schema: S;
  run: (args: z.output<S>, context: ServerToolContext) => Promise<ToolResult>;
}): ToolDefinition {
  return {
    name: definition.name,
    description: definition.description,
    parameters: definition.parameters,
    schema: definition.schema,
    run: (args, context) => definition.run(args as z.output<S>, context),
  };
}

function success(summary: string, data: Record<string, unknown> = {}): ToolResult {
  return { ok: true, summary, data };
}

function failure(summary: string, data: Record<string, unknown> = {}): ToolResult {
  return { ok: false, summary, data };
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const emptyArgsSchema = z.object({});

const searchArgsSchema = z.object({
  consulta: z
    .string({ message: t('Informe o que deve ser buscado (consulta).') })
    .trim()
    .min(1, t('Informe o que deve ser buscado (consulta).'))
    .max(500, t('A consulta deve ter no máximo 500 caracteres.')),
  limite: z
    .number({ message: t('O limite deve ser um número entre 1 e 10.') })
    .int(t('O limite deve ser um número inteiro entre 1 e 10.'))
    .min(1, t('O limite deve ser um número inteiro entre 1 e 10.'))
    .max(MAX_REFERENCE_LIMIT, t('O limite deve ser um número inteiro entre 1 e 10.'))
    .optional(),
});

const listReferencesArgsSchema = z.object({
  busca: z.string().trim().max(300, t('A busca deve ter no máximo 300 caracteres.')).optional(),
});

const referenceDataSchema = z.object(
  {
    key: z.string().trim().max(200, t('A chave deve ter no máximo 200 caracteres.')).optional(),
    type: z.enum(BIB_ENTRY_TYPES, {
      message: t('Informe o tipo da referência (type): article, book, inproceedings…'),
    }),
    fields: z.record(z.string(), z.string({ message: t('Os campos devem ser textos.') }), {
      message: t('Informe os campos da referência (fields).'),
    }),
  },
  { message: t('Os dados da referência (dados) devem ser um objeto.') },
);

const addReferenceArgsSchema = z.object({
  doi: z.string().trim().max(500, t('O DOI é longo demais.')).optional(),
  dados: referenceDataSchema.optional(),
});

const addAcronymArgsSchema = z.object({
  sigla: z
    .string({ message: t('Informe a sigla (sigla).') })
    .trim()
    .min(1, t('Informe a sigla (sigla).'))
    .max(40, t('A sigla deve ter no máximo 40 caracteres.')),
  significado: z
    .string({ message: t('Informe a forma por extenso (significado).') })
    .trim()
    .min(1, t('Informe a forma por extenso (significado).'))
    .max(300, t('A forma por extenso deve ter no máximo 300 caracteres.')),
});

const readChapterArgsSchema = z.object({
  capituloId: z
    .string({ message: t('Informe o identificador do capítulo (capituloId).') })
    .trim()
    .min(1, t('Informe o identificador do capítulo (capituloId).'))
    .max(200, t('O identificador do capítulo é inválido.')),
});

export interface ServerToolExecutorOptions {
  /** Injetável nos testes; padrão: `fetch` global. */
  fetchImpl?: FetchLike;
  /** Timeout da busca no Crossref (padrão ~10 s). */
  searchTimeoutMs?: number;
}

export interface ServerToolExecutor {
  /** Definições enviadas à API no campo `tools`. */
  definitions: ChatTool[];
  execute(name: string, rawArguments: string, context: ServerToolContext): Promise<ToolResult>;
}

export function createServerToolExecutor(
  options: ServerToolExecutorOptions = {},
): ServerToolExecutor {
  const definitions: ToolDefinition[] = [
    defineTool({
      name: 'buscar_referencias',
      description:
        'Busca referências bibliográficas no Crossref pelo tema, título ou descrição. NÃO salva nada: devolve candidatos (DOI, título, autores, ano, veículo, tipo) para você escolher. Use antes de adicionar uma referência que o usuário descreveu sem dar o DOI.',
      parameters: {
        type: 'object',
        properties: {
          consulta: {
            type: 'string',
            description: 'Tema, título ou descrição da referência procurada.',
          },
          limite: {
            type: 'integer',
            minimum: 1,
            maximum: MAX_REFERENCE_LIMIT,
            description: `Quantidade de candidatos (padrão ${DEFAULT_REFERENCE_LIMIT}).`,
          },
        },
        required: ['consulta'],
        additionalProperties: false,
      },
      schema: searchArgsSchema,
      run: async (args, context) => {
        try {
          const candidates = await searchReferences(args.consulta, args.limite ?? DEFAULT_REFERENCE_LIMIT, {
            fetchImpl: options.fetchImpl,
            timeoutMs: options.searchTimeoutMs,
            signal: context.signal,
          });
          const summary =
            candidates.length === 0
              ? `Nenhuma referência encontrada para "${args.consulta}".`
              : `${plural(candidates.length, 'referência encontrada', 'referências encontradas')} para "${args.consulta}".`;
          return success(summary, { consulta: args.consulta, resultados: candidates });
        } catch (error) {
          if (error instanceof ReferenceSearchError) return failure(error.message);
          return failure('Não foi possível consultar o Crossref agora. Tente novamente em instantes.');
        }
      },
    }),

    defineTool({
      name: 'listar_referencias',
      description:
        'Lista as referências que já estão na bibliografia do projeto (chave, autores, ano, título, DOI). Use para conferir o que existe antes de adicionar ou citar.',
      parameters: {
        type: 'object',
        properties: {
          busca: {
            type: 'string',
            description: 'Filtro opcional por autor, título, chave, ano ou DOI.',
          },
        },
        additionalProperties: false,
      },
      schema: listReferencesArgsSchema,
      run: async (args, context) => {
        const references = listReferences(context.db, context.projectId, args.busca);
        return success(
          `${plural(references.length, 'referência', 'referências')} na bibliografia do projeto.`,
          { referencias: references },
        );
      },
    }),

    defineTool({
      name: 'adicionar_referencia',
      description:
        'Adiciona uma referência à bibliografia do projeto. Informe "doi" (consulta e preenche pelo Crossref/doi.org) OU "dados" (type, fields.title, author/instituição e year). Se a referência já existir (mesmo DOI), devolve a entrada existente sem duplicar. Nunca invente dados: use o que veio de buscar_referencias ou do usuário.',
      parameters: {
        type: 'object',
        properties: {
          doi: { type: 'string', description: 'DOI da referência, ex.: 10.1038/nature14539.' },
          dados: {
            type: 'object',
            description: 'Dados da referência quando não há DOI.',
            properties: {
              key: { type: 'string', description: 'Chave de citação (opcional).' },
              type: { type: 'string', enum: [...BIB_ENTRY_TYPES] },
              fields: {
                type: 'object',
                description:
                  'Campos BibTeX, ex.: { "title", "author", "year", "journal", "publisher", "doi", "url" }.',
                additionalProperties: { type: 'string' },
              },
            },
            required: ['type', 'fields'],
            additionalProperties: false,
          },
        },
        additionalProperties: false,
      },
      schema: addReferenceArgsSchema,
      run: async (args, context) => {
        const doi = args.doi?.trim() ?? '';
        if (doi && args.dados) {
          return failure('Informe o DOI ou os dados da referência, não os dois.');
        }
        if (!doi && !args.dados) {
          return failure('Informe o DOI (doi) ou os dados da referência (dados).');
        }

        if (doi) {
          try {
            const { entry, created } = await addReferenceByDoi(
              context.db,
              context.projectId,
              doi,
              { fetchImpl: options.fetchImpl },
            );
            const label = referenceLabel(entry);
            return success(
              created
                ? `Referência adicionada: ${label}`
                : `A referência já estava na bibliografia: ${label}`,
              { criada: created, referencia: { chave: entry.key, tipo: entry.type, campos: entry.fields } },
            );
          } catch (error) {
            return failure(referenceLookupMessage(error));
          }
        }

        const data = args.dados!;
        const problem = referenceDataProblem(data);
        if (problem) return failure(problem);

        const { entry, created } = addReferenceFromData(context.db, context.projectId, data);
        const label = referenceLabel(entry);
        return success(
          created
            ? `Referência adicionada: ${label}`
            : `A referência já estava na bibliografia: ${label}`,
          { criada: created, referencia: { chave: entry.key, tipo: entry.type, campos: entry.fields } },
        );
      },
    }),

    defineTool({
      name: 'listar_siglas',
      description:
        'Lista as siglas do projeto com a forma por extenso. Use para conferir o que já existe antes de adicionar ou marcar uma sigla.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      schema: emptyArgsSchema,
      run: async (_args, context) => {
        const acronyms = listAcronymSummaries(context.db, context.projectId);
        return success(
          `${plural(acronyms.length, 'sigla', 'siglas')} no projeto.`,
          { siglas: acronyms },
        );
      },
    }),

    defineTool({
      name: 'adicionar_sigla',
      description:
        'Adiciona uma sigla e a forma por extenso ao projeto. Se a sigla já existir (sem diferenciar maiúsculas), devolve a existente sem duplicar. Use listar_siglas antes.',
      parameters: {
        type: 'object',
        properties: {
          sigla: { type: 'string', description: 'Sigla, ex.: "LLM".' },
          significado: {
            type: 'string',
            description: 'Forma por extenso, ex.: "Large Language Model".',
          },
        },
        required: ['sigla', 'significado'],
        additionalProperties: false,
      },
      schema: addAcronymArgsSchema,
      run: async (args, context) => {
        try {
          const { acronym, created } = addAcronym(
            context.db,
            context.projectId,
            args.sigla,
            args.significado,
          );
          return success(
            created
              ? `Sigla adicionada: ${acronym.key} — ${acronym.long}`
              : `A sigla ${acronym.key} já existia: ${acronym.long}`,
            {
              criada: created,
              sigla: { sigla: acronym.key, significado: acronym.long },
            },
          );
        } catch (error) {
          if (error instanceof z.ZodError) {
            return failure(error.issues[0]?.message ?? 'Dados da sigla inválidos.');
          }
          return failure('Não foi possível adicionar a sigla agora.');
        }
      },
    }),

    defineTool({
      name: 'listar_capitulos',
      description:
        'Lista os capítulos do projeto com identificador, título, tipo (chapter, appendix, annex), se entra no PDF e o número de palavras. Use para descobrir o capítuloId antes de ler_capitulo.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      schema: emptyArgsSchema,
      run: async (_args, context) => {
        const chapters = listChapterOverviews(context.db, context.projectId);
        return success(
          `${plural(chapters.length, 'capítulo', 'capítulos')} no projeto.`,
          { capitulos: chapters },
        );
      },
    }),

    defineTool({
      name: 'ler_capitulo',
      description:
        'Devolve o texto simples de um capítulo do projeto (títulos de seção incluídos, no máximo 20 000 caracteres). Use listar_capitulos para obter o capituloId. Capítulo de outro projeto não é encontrado.',
      parameters: {
        type: 'object',
        properties: {
          capituloId: { type: 'string', description: 'Identificador do capítulo (id).' },
        },
        required: ['capituloId'],
        additionalProperties: false,
      },
      schema: readChapterArgsSchema,
      run: async (args, context) => {
        const reading = readChapter(context.db, context.projectId, args.capituloId);
        if (!reading) return failure('Capítulo não encontrado neste projeto.');

        const summary = `Capítulo lido: "${reading.chapter.title}" (${reading.text.length} caracteres${reading.truncated ? ', texto truncado' : ''}).`;
        return success(summary, {
          capitulo: {
            id: reading.chapter.id,
            titulo: reading.chapter.title,
            tipo: reading.chapter.kind,
            incluido: reading.chapter.included,
          },
          texto: reading.text,
          truncado: reading.truncated,
        });
      },
    }),

    defineTool({
      name: 'ver_erro_compilacao',
      description:
        'Mostra a última geração do PDF do projeto. Se falhou, devolve a mensagem, o capítulo (capituloId), a seção, o trecho do texto onde o LaTeX parou, o caractere problemático (com todas as ocorrências), o erro como o LaTeX relatou e o final do registro da compilação. Use quando o usuário disser que o PDF não é gerado ou pedir ajuda com um erro de compilação; depois leia o capítulo com ler_capitulo e proponha a correção.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      schema: emptyArgsSchema,
      run: async (_args, context) => {
        const reading = await readLatestCompileError(context.db, context.projectId);
        const summary =
          reading.situacao === 'erro'
            ? `Última geração do PDF falhou${reading.local && typeof reading.local.capitulo === 'string' ? ` no capítulo "${reading.local.capitulo}"` : ''}.`
            : reading.situacao === 'sucesso'
              ? 'A última geração do PDF deu certo.'
              : reading.situacao === 'em_andamento'
                ? 'Há uma geração do PDF em andamento.'
                : 'O PDF ainda não foi gerado neste projeto.';
        return success(summary, { ...reading });
      },
    }),
  ];

  const byName = new Map(definitions.map((definition) => [definition.name, definition]));

  return {
    definitions: definitions.map((definition) => ({
      type: 'function' as const,
      function: {
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters,
      },
    })),

    async execute(name, rawArguments, context) {
      if (!isServerToolName(name)) {
        return failure('Ferramenta desconhecida.');
      }
      const definition = byName.get(name);
      if (!definition) return failure('Ferramenta desconhecida.');

      let parsedArgs: unknown = {};
      const raw = rawArguments.trim();
      if (raw !== '') {
        try {
          parsedArgs = JSON.parse(raw);
        } catch {
          return failure('Os argumentos da ferramenta não são um JSON válido. Envie um objeto JSON.');
        }
      }

      const parsed = definition.schema.safeParse(parsedArgs);
      if (!parsed.success) {
        return failure(parsed.error.issues[0]?.message ?? 'Argumentos da ferramenta inválidos.');
      }

      try {
        return await definition.run(parsed.data, context);
      } catch {
        return failure(
          'Não foi possível executar a ferramenta agora. Tente novamente ou use outra ferramenta.',
        );
      }
    },
  };
}
