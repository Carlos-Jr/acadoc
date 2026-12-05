/**
 * Versão local de um capítulo que não pôde ser gravada por conflito (409).
 *
 * O texto nunca é descartado: fica guardado no navegador até o usuário copiar
 * ou reaplicar a versão local. O painel de conflito lê daqui, inclusive depois
 * de recarregar a página.
 */
import type { ChapterContent, DocNode } from '@editmytex/shared';

export interface StoredConflict {
  projectId: string;
  chapterId: string;
  title: string;
  content: ChapterContent;
  savedAt: string;
}

const PREFIX = 'editmytex:conflito';

export function conflictStorageKey(projectId: string, chapterId: string): string {
  return `${PREFIX}:${projectId}:${chapterId}`;
}

/** Texto simples do capítulo, para copiar/colar e para o painel de comparação. */
export function chapterPlainText(content: ChapterContent | DocNode): string {
  const blocks: string[] = [];
  const visit = (node: DocNode) => {
    if (node.type === 'hint') return;
    if (node.type === 'text') return;
    if (node.type === 'paragraph' || node.type === 'heading') {
      const text = collectText(node).trim();
      if (text) blocks.push(text);
      return;
    }
    node.content?.forEach(visit);
  };
  visit(content as DocNode);
  return blocks.join('\n\n');
}

function collectText(node: DocNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(collectText).join('');
}

export function storeConflict(conflict: StoredConflict): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      conflictStorageKey(conflict.projectId, conflict.chapterId),
      JSON.stringify(conflict),
    );
  } catch {
    // Navegador sem armazenamento: o painel aberto ainda mantém a versão local.
  }
}

export function loadConflict(
  projectId: string,
  chapterId: string,
): StoredConflict | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(conflictStorageKey(projectId, chapterId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConflict>;
    if (
      typeof parsed.chapterId !== 'string' ||
      parsed.chapterId !== chapterId ||
      typeof parsed.title !== 'string' ||
      !parsed.content ||
      parsed.content.type !== 'doc'
    ) {
      return null;
    }
    return {
      projectId,
      chapterId,
      title: parsed.title,
      content: parsed.content,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearConflict(projectId: string, chapterId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(conflictStorageKey(projectId, chapterId));
  } catch {
    // Sem armazenamento não havia o que limpar.
  }
}
