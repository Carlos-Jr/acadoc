import type {
  AssistantMode,
  AssistantRequest,
  AssistantSuggestion,
} from '@editmytex/shared';

import { streamChatCompletion, type ChatMessage, type FetchLike } from './client.js';
import type { AssistantConfig } from './config.js';
import { AssistantError } from './errors.js';
import { visionDataUrl, type VisionImage } from './image.js';
import { isValidLatex } from './latex.js';
import { markersKnown, markersPreserved } from './markers.js';
import { MAIN_FIELDS, createFieldExtractor } from './json-stream.js';
import {
  parseModelResponse,
  SuggestionError,
  type ParsedSuggestion,
  type SuggestionProblem,
} from './json.js';
import {
  buildCorrectionMessage,
  buildMessages,
  type AssistantDocumentContext,
  type PromptImage,
} from './prompts.js';
import { t } from '@editmytex/shared';

/** Parâmetros de geração por modo (temperatura baixa evita invenções). */
export const MODE_PARAMETERS: Record<AssistantMode, { temperature: number; maxTokens: number }> = {
  edit: { temperature: 0.3, maxTokens: 2400 },
  continue: { temperature: 0.7, maxTokens: 512 },
  caption: { temperature: 0.3, maxTokens: 320 },
  equation: { temperature: 0.3, maxTokens: 800 },
};

/** Aviso incluído na explicação quando a legenda não pôde usar a imagem. */
export const TEXT_ONLY_FALLBACK_NOTE = 'Sugestão baseada apenas no texto ao redor.';

/** Status da API que indicam imagem recusada (formato, tamanho ou segurança). */
const IMAGE_REJECTION_STATUSES = new Set([400, 413, 415, 422]);

const INVALID_MESSAGES: Record<SuggestionProblem, string> = {
  markers: 'Não foi possível manter as citações e referências do trecho. Tente um trecho menor.',
  latex: 'Não foi possível gerar uma fórmula válida. Tente novamente com uma descrição mais simples.',
  json: 'O Assistente devolveu uma resposta inválida. Tente novamente.',
  field: 'O Assistente devolveu uma resposta inválida. Tente novamente.',
};

export interface AssistantServiceDeps {
  fetchImpl?: FetchLike;
}

export interface SuggestOptions {
  signal: AbortSignal;
  /** Recebe o texto do campo principal conforme chega (somente na primeira tentativa). */
  onDelta?: (delta: string) => void;
  /** Imagem já preparada para o modelo de visão (modo caption). */
  image?: VisionImage;
  /** true quando havia imagem, mas ela não pôde ser enviada (fallback só-texto). */
  imageUnavailable?: boolean;
}

function suggestionFrom(parsed: ParsedSuggestion, mode: AssistantMode): AssistantSuggestion {
  if (mode === 'caption') {
    return { kind: 'caption', caption: parsed.value, explanation: parsed.explanation };
  }
  if (mode === 'equation') {
    return { kind: 'latex', latex: parsed.value, explanation: parsed.explanation };
  }
  return { kind: 'text', text: parsed.value, explanation: parsed.explanation };
}

function validateSuggestion(
  parsed: ParsedSuggestion,
  request: AssistantRequest,
): void {
  const value = parsed.value;

  if (request.mode === 'edit') {
    // O multiconjunto de marcadores é a regra mais específica: uma resposta
    // vazia também perde todos os marcadores do trecho.
    if (!markersPreserved(request.text, value)) {
      throw new SuggestionError('markers', t('Os marcadores do trecho não foram preservados.'));
    }
    if (value.trim() === '') {
      throw new SuggestionError('field', t('O Assistente devolveu um trecho vazio.'));
    }
    return;
  }

  if (request.mode === 'continue') {
    if (value.trim() === '') {
      throw new SuggestionError('field', t('O Assistente devolveu uma continuação vazia.'));
    }
    if (!markersKnown(request.text, value)) {
      throw new SuggestionError('markers', t('A continuação criou ou renumerou marcadores.'));
    }
    return;
  }

  if (request.mode === 'caption') {
    if (value.trim() === '') {
      throw new SuggestionError('field', t('O Assistente devolveu uma legenda vazia.'));
    }
    return;
  }

  if (!isValidLatex(value)) {
    throw new SuggestionError('latex', t('A expressão LaTeX devolvida não é válida.'));
  }
}

function isImageRejection(error: unknown): boolean {
  return (
    error instanceof AssistantError &&
    error.kind === 'api' &&
    error.upstreamStatus !== null &&
    IMAGE_REJECTION_STATUSES.has(error.upstreamStatus)
  );
}

function withFallbackNote(suggestion: AssistantSuggestion): AssistantSuggestion {
  const explanation = suggestion.explanation
    ? `${suggestion.explanation} ${TEXT_ONLY_FALLBACK_NOTE}`
    : TEXT_ONLY_FALLBACK_NOTE;
  return { ...suggestion, explanation };
}

interface GenerationPlan {
  image: PromptImage | null;
  /** Envia ao modelo de visão quando há imagem. */
  useVisionModel: boolean;
}

export class AssistantService {
  private readonly fetchImpl: FetchLike | undefined;

  constructor(deps: AssistantServiceDeps = {}) {
    this.fetchImpl = deps.fetchImpl;
  }

  async suggest(
    request: AssistantRequest,
    context: AssistantDocumentContext,
    config: AssistantConfig,
    options: SuggestOptions,
  ): Promise<AssistantSuggestion> {
    if (request.mode === 'caption' && (options.image || options.imageUnavailable)) {
      return this.suggestCaption(request, context, config, options);
    }

    return this.generate(request, context, config, options, {
      image: null,
      useVisionModel: false,
    });
  }

  /**
   * Legenda de figura: tenta primeiro a imagem no modelo de visão. Recusa da
   * API (400 de formato/conteúdo ou segurança) rebaixa para só-texto com aviso.
   */
  private async suggestCaption(
    request: AssistantRequest,
    context: AssistantDocumentContext,
    config: AssistantConfig,
    options: SuggestOptions,
  ): Promise<AssistantSuggestion> {
    if (options.image) {
      try {
        return await this.generate(request, context, config, options, {
          image: { dataUrl: visionDataUrl(options.image) },
          useVisionModel: true,
        });
      } catch (error) {
        if (!isImageRejection(error)) throw error;
      }
    }

    const suggestion = await this.generate(request, context, config, options, {
      image: { fallback: true },
      useVisionModel: false,
    });
    return withFallbackNote(suggestion);
  }

  private async generate(
    request: AssistantRequest,
    context: AssistantDocumentContext,
    config: AssistantConfig,
    options: SuggestOptions,
    plan: GenerationPlan,
  ): Promise<AssistantSuggestion> {
    const baseMessages = buildMessages(request, context, plan.image ?? undefined);
    const parameters = MODE_PARAMETERS[request.mode];
    const messages: ChatMessage[] = [...baseMessages];
    let lastProblem: SuggestionProblem = 'json';

    for (let attempt = 0; attempt < 2; attempt += 1) {
      // A segunda tentativa não reenvia deltas: o texto anterior pode ter sido
      // descartado e o navegador só deve aplicar a sugestão validada no `done`.
      const raw = await this.collect(
        messages,
        request.mode,
        config,
        parameters,
        options,
        attempt === 0,
        plan.useVisionModel ? config.visionModel : config.model,
      );

      try {
        const parsed = parseModelResponse(raw, request.mode);
        validateSuggestion(parsed, request);
        return suggestionFrom(parsed, request.mode);
      } catch (error) {
        if (!(error instanceof SuggestionError)) throw error;
        lastProblem = error.problem;
        if (attempt === 1) break;

        messages.push(
          { role: 'assistant', content: raw },
          { role: 'user', content: buildCorrectionMessage(error.problem, context.language) },
        );
      }
    }

    throw new AssistantError('invalid_suggestion', INVALID_MESSAGES[lastProblem], {
      problem: lastProblem,
    });
  }

  private async collect(
    messages: ChatMessage[],
    mode: AssistantMode,
    config: AssistantConfig,
    parameters: { temperature: number; maxTokens: number },
    options: SuggestOptions,
    emitDeltas: boolean,
    model: string,
  ): Promise<string> {
    const extractor = createFieldExtractor(MAIN_FIELDS[mode]);
    let raw = '';

    for await (const chunk of streamChatCompletion({
      config,
      messages,
      temperature: parameters.temperature,
      maxTokens: parameters.maxTokens,
      model,
      signal: options.signal,
      fetchImpl: this.fetchImpl,
    })) {
      raw += chunk;
      if (emitDeltas && options.onDelta) {
        const delta = extractor.feed(chunk);
        if (delta !== '') options.onDelta(delta);
      }
    }

    return raw;
  }
}
