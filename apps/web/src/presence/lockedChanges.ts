/**
 * Alterações locais de um capítulo recusadas com 423 (outra pessoa detém o
 * bloqueio de escrita). Ficam no navegador até o usuário copiá-las ou
 * dispensá-las — nada é perdido ao entrar em modo de leitura.
 */
import type { ChapterContent } from '@editmytex/shared';

export interface LockedChanges {
  projectId: string;
  chapterId: string;
  title: string;
  content: ChapterContent;
  message: string;
  savedAt: string;
}

const PREFIX = 'editmytex:bloqueado';

export function lockedChangesKey(projectId: string, chapterId: string): string {
  return `${PREFIX}:${projectId}:${chapterId}`;
}

export function storeLockedChanges(changes: LockedChanges): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      lockedChangesKey(changes.projectId, changes.chapterId),
      JSON.stringify(changes),
    );
  } catch {
    // Sem armazenamento: o aviso aberto ainda oferece a cópia.
  }
}

export function loadLockedChanges(
  projectId: string,
  chapterId: string,
): LockedChanges | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(lockedChangesKey(projectId, chapterId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LockedChanges>;
    if (
      parsed.chapterId !== chapterId ||
      !parsed.content ||
      parsed.content.type !== 'doc' ||
      typeof parsed.title !== 'string' ||
      typeof parsed.message !== 'string'
    ) {
      return null;
    }
    return {
      projectId,
      chapterId,
      title: parsed.title,
      content: parsed.content,
      message: parsed.message,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function clearLockedChanges(projectId: string, chapterId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(lockedChangesKey(projectId, chapterId));
  } catch {
    // Nada a limpar.
  }
}
