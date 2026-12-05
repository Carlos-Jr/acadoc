/**
 * Contexto do editor enviado em cada pedido do chat.
 *
 * A seleção atual vira o mesmo formato do Assistente de escrita: nós
 * protegidos (citação, referência, fórmula, sigla, nota) viram marcadores
 * `⟦n⟧` e o mapa `placeholders` guarda a descrição legível. O texto ao redor
 * do cursor entra limitado, para o modelo entender o tom do capítulo sem
 * receber o documento inteiro.
 */
import type { Editor } from '@tiptap/core';
import type { AssistantChatContext } from '@editmytex/shared';

import { textAfter, textBefore } from '../request';
import {
  serializeSelection,
  type SerializeOptions,
  type SerializedSelection,
} from '../serialize';

export interface CapturedChatContext {
  context: AssistantChatContext;
  /**
   * Trecho serializado que corresponde ao contexto. `null` quando não há
   * editor (tela sem capítulo).
   */
  serialized: SerializedSelection | null;
}

const EMPTY_CONTEXT: AssistantChatContext = {
  chapterId: null,
  selection: '',
  placeholders: {},
  before: '',
  after: '',
};

/** Monta o contexto a partir da seleção atual (ou do cursor). */
export function captureChatContext(
  editor: Editor | null,
  chapterId: string | null,
  options: SerializeOptions = {},
): CapturedChatContext {
  if (!editor || editor.isDestroyed) {
    return { context: { ...EMPTY_CONTEXT, chapterId }, serialized: null };
  }

  const { state } = editor;
  const { from, to } = state.selection;
  const serialized = serializeSelection(state.doc, from, to, options);

  return {
    context: {
      chapterId,
      selection: serialized.text,
      placeholders: serialized.placeholders,
      before: textBefore(state.doc, serialized.from),
      after: textAfter(state.doc, serialized.to),
    },
    serialized,
  };
}
