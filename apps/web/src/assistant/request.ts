/**
 * Montagem das solicitações do Assistente a partir do editor.
 *
 * O contexto enviado é texto simples (sem marcadores) limitado a alguns
 * parágrafos de cada lado, para o modelo entender o tom do documento sem
 * receber o capítulo inteiro.
 */
import type { Editor } from '@tiptap/core';
import type { AssistantRequest } from '@editmytex/shared';
import type { SerializedSelection } from './serialize';

export const CONTEXT_LIMIT = 1500;
export const CONTINUE_CONTEXT_LIMIT = 2000;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** Texto simples antes da posição, até `limit` caracteres. */
export function textBefore(doc: Editor['state']['doc'], pos: number, limit = CONTEXT_LIMIT): string {
  const end = clamp(pos, 0, doc.content.size);
  const start = Math.max(0, end - limit);
  try {
    return doc.textBetween(start, end, '\n');
  } catch {
    return '';
  }
}

/** Texto simples depois da posição, até `limit` caracteres. */
export function textAfter(doc: Editor['state']['doc'], pos: number, limit = CONTEXT_LIMIT): string {
  const start = clamp(pos, 0, doc.content.size);
  const end = Math.min(doc.content.size, start + limit);
  try {
    return doc.textBetween(start, end, '\n');
  } catch {
    return '';
  }
}

export function buildEditRequest(
  editor: Editor,
  serialized: SerializedSelection,
  instruction: string,
  chapterId: string,
): AssistantRequest {
  return {
    mode: 'edit',
    instruction,
    chapterId,
    text: serialized.text,
    before: textBefore(editor.state.doc, serialized.from),
    after: textAfter(editor.state.doc, serialized.to),
    placeholders: serialized.placeholders,
  };
}

export function buildContinueRequest(
  editor: Editor,
  pos: number,
  instruction: string,
  chapterId: string,
): AssistantRequest {
  const { doc } = editor.state;
  const position = clamp(pos, 0, doc.content.size);
  const start = Math.max(0, position - CONTINUE_CONTEXT_LIMIT);
  let text = '';
  try {
    text = doc.textBetween(start, position, '\n');
  } catch {
    text = '';
  }
  return {
    mode: 'continue',
    instruction,
    chapterId,
    text,
    before: '',
    after: textAfter(doc, position),
    placeholders: {},
  };
}

export function buildCaptionRequest(options: {
  caption: string;
  figure: { imageId: string; filename: string; label: string };
  instruction: string;
  chapterId: string;
}): AssistantRequest {
  return {
    mode: 'caption',
    instruction: options.instruction,
    chapterId: options.chapterId,
    text: options.caption,
    before: '',
    after: '',
    placeholders: {},
    figure: options.figure,
  };
}

export function buildEquationRequest(options: {
  latex: string;
  instruction: string;
  chapterId: string;
}): AssistantRequest {
  return {
    mode: 'equation',
    instruction: options.instruction,
    chapterId: options.chapterId,
    text: options.latex,
    before: '',
    after: '',
    placeholders: {},
  };
}
