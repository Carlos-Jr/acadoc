// Assistente de escrita. O editor monta AssistantBubbleButton no menu de seleção e
// dispara window CustomEvent 'acadoc:assistant' para os demais modos (legenda, equação, continuar).
import type { ComponentType } from 'react';
import type { Editor } from '@tiptap/core';

export interface AssistantBubbleButtonProps { editor: Editor; projectId: string; chapterId: string }

/** Botão do menu de seleção; null enquanto o módulo não estiver disponível. */
export const AssistantBubbleButton: ComponentType<AssistantBubbleButtonProps> | null = null;
