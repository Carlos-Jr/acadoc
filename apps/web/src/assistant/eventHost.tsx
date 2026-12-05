/**
 * Hospedeiro global dos eventos `editmytex:assistant`.
 *
 * O botão do menu de seleção só existe enquanto há texto selecionado. Os
 * eventos de legenda (figura) e de continuação (comando "/assistente") podem
 * acontecer sem seleção, então o popover é montado em uma raiz própria ligada
 * à janela. O host usa o editor informado no evento e o projeto/capítulo
 * abertos na store do editor.
 */
import { createRoot, type Root } from 'react-dom/client';
import type { Editor } from '@tiptap/core';
import { useProjectData } from '../editor/projectStore';
import { AssistantPopover } from './AssistantPopover';
import { positionAnchor } from './positioning';
import { useAssistantStatus, useProjectAccess } from './status';

export interface AssistantEventDetail {
  mode: 'caption' | 'continue';
  editor?: Editor;
  pos: number;
  figure?: { imageId: string; filename: string; label: string };
  caption?: string;
}

interface ActiveHost {
  root: Root;
  container: HTMLElement;
}

let active: ActiveHost | null = null;
let installed = false;

function AssistantEventOverlay({
  detail,
  onClose,
}: {
  detail: AssistantEventDetail;
  onClose: () => void;
}) {
  const { enabled } = useAssistantStatus();
  const projectId = useProjectData((state) => state.projectId);
  const chapterId = useProjectData((state) => state.chapterId);
  const access = useProjectAccess(projectId ?? undefined);
  const editor = detail.editor;

  if (
    !enabled ||
    !projectId ||
    !chapterId ||
    !editor ||
    access.role === null ||
    access.role === 'reviewer'
  ) {
    return null;
  }

  const language = access.language ?? 'pt-BR';

  if (detail.mode === 'continue') {
    return (
      <AssistantPopover
        editor={editor}
        projectId={projectId}
        chapterId={chapterId}
        mode="continue"
        anchor={positionAnchor(editor, detail.pos)}
        position={detail.pos}
        language={language}
        onClose={onClose}
      />
    );
  }

  const node = editor.state.doc.nodeAt(detail.pos);
  const attrs = node?.type.name === 'figure' ? node.attrs : null;
  const figure =
    detail.figure ??
    (attrs
      ? {
          imageId: String(attrs.imageId ?? ''),
          filename: '',
          label: String(attrs.label ?? ''),
        }
      : null);
  if (!figure) return null;

  return (
    <AssistantPopover
      editor={editor}
      projectId={projectId}
      chapterId={chapterId}
      mode="caption"
      anchor={positionAnchor(editor, detail.pos)}
      position={detail.pos}
      caption={detail.caption ?? String(attrs?.caption ?? '')}
      figure={figure}
      language={language}
      onClose={onClose}
    />
  );
}

function handleAssistantEvent(event: Event): void {
  const detail = (event as CustomEvent<AssistantEventDetail>).detail;
  if (!detail || (detail.mode !== 'caption' && detail.mode !== 'continue')) return;
  if (typeof detail.pos !== 'number' || !Number.isFinite(detail.pos)) return;
  if (!detail.editor) return;

  closeAssistantEventHost();
  const container = document.createElement('div');
  container.dataset.editmytexAssistant = 'event';
  document.body.appendChild(container);
  const root = createRoot(container);
  active = { root, container };
  root.render(<AssistantEventOverlay detail={detail} onClose={closeAssistantEventHost} />);
}

/** Passa a escutar os eventos do editor. Chamado uma única vez ao carregar o módulo. */
export function mountAssistantEventHost(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('editmytex:assistant', handleAssistantEvent);
}

export function closeAssistantEventHost(): void {
  if (!active) return;
  const current = active;
  active = null;
  current.root.unmount();
  current.container.remove();
}

/** Remove o host (usado pelos testes). */
export function resetAssistantEventHost(): void {
  closeAssistantEventHost();
  if (installed && typeof window !== 'undefined') {
    window.removeEventListener('editmytex:assistant', handleAssistantEvent);
    installed = false;
  }
}
