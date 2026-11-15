import type { ChapterContent, TemplateId } from '../types.js';

/**
 * Conteúdo inicial de um capítulo criado a partir de um modelo: título, seções sugeridas
 * (Título 2) e nós `hint` com orientações de escrita que não vão para o PDF.
 * Implementação completa em andamento; por ora devolve apenas o título.
 */
export function chapterOutline(_template: TemplateId, title: string): ChapterContent {
  return {
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
      { type: 'paragraph' },
    ],
  };
}
