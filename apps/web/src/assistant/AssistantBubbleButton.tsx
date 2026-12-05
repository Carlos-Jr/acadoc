/**
 * Botão do Assistente no menu de seleção do editor.
 *
 * Aparece somente quando o servidor informa que o Assistente está habilitado
 * e o usuário não é revisor do projeto. Os demais modos (sugestão de legenda e
 * continuação pelo comando "/assistente") chegam pelo evento global
 * `editmytex:assistant`, tratado em `eventHost.tsx`.
 */
import { useCallback, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Sparkles } from 'lucide-react';
import { citationDisplay } from '../lib/citation';
import { useProjectData } from '../editor/projectStore';
import { AssistantPopover } from './AssistantPopover';
import { serializeSelection, type SerializedSelection } from './serialize';
import { rangeAnchor, type AssistantAnchor } from './positioning';
import { useAssistantStatus, useProjectAccess } from './status';
import type { AssistantEventDetail } from './eventHost';
import '../styles/assistant.css';
import { t } from '@editmytex/shared';

export interface AssistantBubbleButtonProps {
  editor: Editor;
  projectId: string;
  chapterId: string;
}

/** Dispara o evento que abre o Assistente em outro modo (legenda ou continuação). */
export function dispatchAssistantEvent(detail: AssistantEventDetail): void {
  window.dispatchEvent(new CustomEvent('editmytex:assistant', { detail }));
}

export interface SelectionSession {
  anchor: AssistantAnchor | null;
  serialized: SerializedSelection;
  position: number;
}

const KIND_NAMES: Record<string, string> = {
  figure: t('Figura'),
  table: t('Tabela'),
  equation: t('Equação'),
  chapter: t('Capítulo'),
  section: t('Seção'),
  appendix: t('Apêndice'),
  annex: t('Anexo'),
};

function describeNode(node: PMNode): string | null {
  const state = useProjectData.getState();

  if (node.type.name === 'citation') {
    const keys = Array.isArray(node.attrs.keys) ? (node.attrs.keys as string[]) : [];
    const mode = node.attrs.mode === 'narrative' ? 'narrative' : 'parenthetical';
    const locator = typeof node.attrs.locator === 'string' ? node.attrs.locator : null;
    const display = citationDisplay(
      keys,
      state.bibliography,
      mode,
      locator,
      state.citationStyle,
      state.citationNumbers,
    );
    return t('citação {text}', { text: display.text }).trim();
  }

  if (node.type.name === 'crossRef') {
    const target = typeof node.attrs.target === 'string' ? node.attrs.target : '';
    const item = state.numbering.byLabel.get(target);
    if (item) return t('referência à {0} {number}', { 0: KIND_NAMES[item.kind] ?? 'elemento', number: item.number });
  }

  return null;
}

export function AssistantBubbleButton({ editor, projectId, chapterId }: AssistantBubbleButtonProps) {
  const { enabled } = useAssistantStatus();
  const access = useProjectAccess(projectId);
  const available = enabled && access.role !== null && access.role !== 'reviewer';
  const [session, setSession] = useState<SelectionSession | null>(null);

  const openFromSelection = useCallback(() => {
    const { from, to, empty } = editor.state.selection;
    if (empty) return;
    let serialized: SerializedSelection;
    try {
      serialized = serializeSelection(editor.state.doc, from, to, { describe: describeNode });
    } catch {
      return;
    }
    if (!serialized.text.trim()) return;
    setSession({
      anchor: rangeAnchor(editor, from, to),
      serialized,
      position: from,
    });
  }, [editor]);

  if (!available) return null;

  return (
    <>
      <button
        type="button"
        className="assistant-bubble-button"
        aria-label={t('Assistente')}
        title={t('Assistente')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={openFromSelection}
      >
        <Sparkles size={16} aria-hidden="true" />
      </button>
      {session ? (
        <AssistantPopover
          editor={editor}
          projectId={projectId}
          chapterId={chapterId}
          mode="edit"
          anchor={session.anchor}
          serialized={session.serialized}
          position={session.position}
          language={access.language ?? 'pt-BR'}
          onClose={() => setSession(null)}
        />
      ) : null}
    </>
  );
}
