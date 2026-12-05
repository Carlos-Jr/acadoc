/**
 * Ferramentas de CLIENTE do chat do Assistente (executadas no navegador).
 *
 * A API só permite ao modelo chamar funções declaradas em `tools`, por isso
 * cada ferramenta de cliente também declara o JSON Schema enviado ao modelo.
 * Os argumentos são validados no servidor com um schema Zod equivalente antes
 * de irem para o navegador: um argumento inválido volta ao modelo como
 * resultado `ok: false` (ele pode corrigir), nunca como chamada quebrada.
 */
import type { AssistantChatContext, AssistantClientToolName } from '@editmytex/shared';
import { z } from 'zod';

import type { ChatTool } from '../client.js';
import { t } from '@editmytex/shared';

const MAX_CITATION_KEYS = 20;
const MAX_PAGE = 100;
const MAX_PROPOSAL_TEXT = 20_000;
const MAX_EXPLANATION = 2_000;
const MAX_ACRONYM = 40;

const citacaoModoSchema = z.enum(['parentetica', 'narrativa'], {
  message: t('O modo da citação deve ser "parentetica" ou "narrativa".'),
});

const proposalPlacementSchema = z.enum(['substituir_selecao', 'inserir_no_cursor'], {
  message: t('O campo onde deve ser "substituir_selecao" ou "inserir_no_cursor".'),
});

const insertCitationArgsSchema = z.strictObject({
  chaves: z
    .array(
      z
        .string({ message: t('As chaves da citação devem ser textos.') })
        .trim()
        .min(1, t('As chaves da citação não podem ser vazias.')),
      { message: t('Informe as chaves da bibliografia (chaves).') },
    )
    .min(1, t('Informe ao menos uma chave da bibliografia para a citação.'))
    .max(MAX_CITATION_KEYS, t('Uma citação pode ter no máximo {MAX_CITATION_KEYS} chaves.', { MAX_CITATION_KEYS })),
  modo: citacaoModoSchema.optional(),
  pagina: z
    .string({ message: t('A página da citação deve ser um texto.') })
    .trim()
    .max(MAX_PAGE, t('A página da citação deve ter no máximo {MAX_PAGE} caracteres.', { MAX_PAGE }))
    .optional(),
});

const markAcronymArgsSchema = z.strictObject({
  sigla: z
    .string({ message: t('Informe a sigla (sigla).') })
    .trim()
    .min(1, t('Informe a sigla que deve ser marcada.'))
    .max(MAX_ACRONYM, t('A sigla deve ter no máximo {MAX_ACRONYM} caracteres.', { MAX_ACRONYM })),
});

const proposeTextArgsSchema = z.strictObject({
  texto: z
    .string({ message: t('A proposta de texto deve ser um texto.') })
    .trim()
    .min(1, t('A proposta de texto não pode ser vazia.'))
    .max(
      MAX_PROPOSAL_TEXT,
      t('A proposta de texto deve ter no máximo {MAX_PROPOSAL_TEXT} caracteres.', { MAX_PROPOSAL_TEXT }),
    ),
  explicacao: z
    .string({ message: t('A explicação da proposta deve ser um texto.') })
    .trim()
    .max(MAX_EXPLANATION, t('A explicação deve ter no máximo {MAX_EXPLANATION} caracteres.', { MAX_EXPLANATION }))
    .optional(),
  onde: proposalPlacementSchema,
});

const verifyDocumentArgsSchema = z.strictObject({});

/** Definições de function calling das ferramentas de cliente. */
export const CLIENT_TOOL_DEFINITIONS: ChatTool[] = [
  {
    type: 'function',
    function: {
      name: 'inserir_citacao',
      description:
        'Insere no capítulo aberto uma citação das chaves da bibliografia do projeto, no cursor ou ao fim da seleção. Execute no navegador e só depois do aceite do usuário. Use chaves existentes (confira com listar_referencias). O modo "parentetica" gera (SILVA, 2024) e "narrativa" gera Silva (2024).',
      parameters: {
        type: 'object',
        properties: {
          chaves: {
            type: 'array',
            items: { type: 'string' },
            minItems: 1,
            maxItems: MAX_CITATION_KEYS,
            description: 'Chaves da bibliografia, na ordem em que devem aparecer na citação.',
          },
          modo: {
            type: 'string',
            enum: ['parentetica', 'narrativa'],
            description: 'Forma da citação (padrão: "parentetica").',
          },
          pagina: {
            type: 'string',
            description: 'Página ou intervalo de páginas citado, quando o usuário indicar.',
          },
        },
        required: ['chaves'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'marcar_sigla',
      description:
        'Transforma as ocorrências em texto simples de uma sigla já cadastrada no projeto em siglas do editor, no capítulo aberto. Execute no navegador. Use listar_siglas antes para conferir a sigla.',
      parameters: {
        type: 'object',
        properties: {
          sigla: {
            type: 'string',
            description: 'Sigla cadastrada no projeto, ex.: "LLM".',
          },
        },
        required: ['sigla'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propor_texto',
      description:
        'Mostra ao usuário uma proposta de texto para o capítulo aberto, com as diferenças em relação ao trecho atual; o texto só é aplicado se o usuário aceitar. Use onde "substituir_selecao" para reescrever a seleção ou "inserir_no_cursor" para texto novo no cursor. Preserve os marcadores ⟦n⟧. Fórmulas em linha vão entre cifrões ($\\mathrm{min}^{-1}$) e viram fórmula do editor; não escreva comandos LaTeX nem Markdown fora delas.',
      parameters: {
        type: 'object',
        properties: {
          texto: {
            type: 'string',
            description: 'Texto proposto, no idioma do documento. Fórmulas em linha entre $…$ (LaTeX).',
          },
          explicacao: {
            type: 'string',
            description: 'Explicação curta da proposta, para o usuário.',
          },
          onde: {
            type: 'string',
            enum: ['substituir_selecao', 'inserir_no_cursor'],
            description:
              'Onde aplicar: "substituir_selecao" troca a seleção atual; "inserir_no_cursor" insere no cursor.',
          },
        },
        required: ['texto', 'onde'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'verificar_documento',
      description:
        'Roda as verificações do documento (referências e citações, siglas, figuras, estrutura e demais problemas) e devolve o resumo dos problemas encontrados. Não recebe argumentos.',
      parameters: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
    },
  },
];

const NO_CHAPTER_MESSAGE =
  'Nenhum capítulo está aberto no editor. Abra um capítulo para usar esta ferramenta.';

function firstIssueMessage(error: z.ZodError, fallback: string): string {
  const issue = error.issues[0];
  if (!issue) return fallback;
  if (issue.code === 'unrecognized_keys') {
    return 'A ferramenta recebeu um argumento que não existe. Confira os nomes dos argumentos.';
  }
  return issue.message;
}

export type ClientToolValidation =
  | { ok: true; args: Record<string, unknown> }
  | { ok: false; message: string };

function invalid(name: AssistantClientToolName, message: string): ClientToolValidation {
  return { ok: false, message: t('Argumentos inválidos para {name}: {message}', { name, message }) };
}

function requireChapter(context: AssistantChatContext): ClientToolValidation | null {
  return context.chapterId === null ? { ok: false, message: NO_CHAPTER_MESSAGE } : null;
}

/**
 * Valida os argumentos de uma ferramenta de cliente contra o mesmo contrato do
 * JSON Schema e contra o contexto do editor (capítulo aberto e seleção).
 */
export function validateClientToolCall(
  name: AssistantClientToolName,
  args: Record<string, unknown>,
  context: AssistantChatContext,
): ClientToolValidation {
  switch (name) {
    case 'inserir_citacao': {
      const parsed = insertCitationArgsSchema.safeParse(args);
      if (!parsed.success) {
        return invalid(name, firstIssueMessage(parsed.error, 'Confira as chaves da citação.'));
      }
      return requireChapter(context) ?? { ok: true, args: { ...parsed.data } };
    }

    case 'marcar_sigla': {
      const parsed = markAcronymArgsSchema.safeParse(args);
      if (!parsed.success) {
        return invalid(name, firstIssueMessage(parsed.error, 'Informe a sigla.'));
      }
      return requireChapter(context) ?? { ok: true, args: { ...parsed.data } };
    }

    case 'propor_texto': {
      const parsed = proposeTextArgsSchema.safeParse(args);
      if (!parsed.success) {
        return invalid(name, firstIssueMessage(parsed.error, 'Confira o texto e o campo onde.'));
      }
      const missingChapter = requireChapter(context);
      if (missingChapter) return missingChapter;
      if (parsed.data.onde === 'substituir_selecao' && context.selection.trim() === '') {
        return {
          ok: false,
          message:
            t('Não há seleção no editor para substituir. Peça ao usuário para selecionar o trecho ou use onde "inserir_no_cursor".'),
        };
      }
      return { ok: true, args: { ...parsed.data } };
    }

    case 'verificar_documento': {
      const parsed = verifyDocumentArgsSchema.safeParse(args);
      if (!parsed.success) {
        return invalid(name, firstIssueMessage(parsed.error, 'Esta ferramenta não recebe argumentos.'));
      }
      return { ok: true, args: {} };
    }
  }
}
