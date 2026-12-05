/**
 * Marcadores de presença na margem do texto.
 *
 * Cada bloco de topo em que outra pessoa está recebe uma decoração do
 * ProseMirror com a barra vertical na cor dela e um avatar circular com as
 * iniciais no topo da barra. O nome completo fica no tooltip do avatar. O
 * plugin é registrado pelo `ChapterEditor` e atualizado a cada heartbeat.
 */
import type { Editor } from '@tiptap/core';
import type { PresenceUser } from '@editmytex/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { presenceInitials } from './avatar';

export interface PresenceBlockMark {
  /** Índice do bloco de topo (filho de doc). */
  blockIndex: number;
  /** Nomes de quem está no bloco, já unidos para o tooltip. */
  names: string;
  /** Iniciais da primeira pessoa no bloco (as do avatar). */
  initials: string;
  /** Cor da barra e do avatar (a da primeira pessoa no bloco). */
  color: string;
}

/**
 * Agrupa as outras pessoas por bloco do capítulo aberto. Quem está sem cursor
 * (`blockIndex` nulo) ou em outro capítulo não gera marcador.
 */
export function presenceBlockMarks(
  others: PresenceUser[],
  chapterId: string | null,
): PresenceBlockMark[] {
  if (!chapterId) return [];
  const grouped = new Map<number, { names: string[]; initials: string; color: string }>();

  for (const user of others) {
    if (user.chapterId !== chapterId) continue;
    if (user.blockIndex === null) continue;
    const index = user.blockIndex;
    const current = grouped.get(index);
    if (current) {
      current.names.push(user.displayName);
    } else {
      grouped.set(index, {
        names: [user.displayName],
        initials: presenceInitials(user.displayName),
        color: user.color,
      });
    }
  }

  return [...grouped.entries()]
    .sort(([left], [right]) => left - right)
    .map(([blockIndex, entry]) => ({
      blockIndex,
      names: entry.names.join(' · '),
      initials: entry.initials,
      color: entry.color,
    }));
}

interface PresencePluginState {
  marks: PresenceBlockMark[];
}

export const presenceDecorationsKey = new PluginKey<PresencePluginState>('editmytexPresence');

/**
 * Avatar circular com as iniciais, no topo da barra. O nome completo fica no
 * `title` (tooltip) e no `aria-label`, nunca escrito na vertical.
 */
function createMarker(mark: PresenceBlockMark): HTMLElement {
  const marker = document.createElement('span');
  marker.className = 'presence-marker';
  marker.setAttribute('contenteditable', 'false');
  marker.setAttribute('title', mark.names);
  marker.setAttribute('aria-label', `Presença: ${mark.names}`);
  marker.setAttribute('data-presence-name', mark.names);
  marker.style.setProperty('--presence-color', mark.color);

  const avatar = document.createElement('span');
  avatar.className = 'presence-marker__avatar';
  avatar.setAttribute('aria-hidden', 'true');
  avatar.textContent = mark.initials;
  marker.appendChild(avatar);

  return marker;
}

function buildDecorations(
  doc: ProseMirrorNode,
  marks: PresenceBlockMark[],
): DecorationSet | null {
  if (marks.length === 0) return null;
  const byBlock = new Map(marks.map((mark) => [mark.blockIndex, mark]));
  const decorations: Decoration[] = [];
  let position = 0;

  for (let index = 0; index < doc.childCount; index += 1) {
    const child = doc.child(index);
    const mark = byBlock.get(index);
    if (mark) {
      // O avatar fica dentro do bloco (início do conteúdo) para que o
      // posicionamento absoluto use o próprio bloco como referência. Blocos
      // atômicos (sem conteúdo) recebem o avatar na borda.
      const markerPosition = child.isTextblock ? position + 1 : position;
      decorations.push(
        Decoration.node(position, position + child.nodeSize, {
          class: 'presence-block',
          'data-presence-name': mark.names,
          style: `--presence-color: ${mark.color}`,
        }),
        Decoration.widget(markerPosition, () => createMarker(mark), {
          side: -1,
          key: `presence-${index}-${mark.names}-${mark.initials}-${mark.color}`,
        }),
      );
    }
    position += child.nodeSize;
  }

  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : null;
}

export function createPresencePlugin(): Plugin<PresencePluginState> {
  return new Plugin<PresencePluginState>({
    key: presenceDecorationsKey,
    state: {
      init: () => ({ marks: [] }),
      apply(transaction, previous) {
        const meta = transaction.getMeta(presenceDecorationsKey) as
          | { marks?: PresenceBlockMark[] }
          | undefined;
        if (!meta?.marks) return previous;
        return { marks: meta.marks };
      },
    },
    props: {
      decorations(state) {
        const plugin = presenceDecorationsKey.getState(state);
        if (!plugin || plugin.marks.length === 0) return null;
        return buildDecorations(state.doc, plugin.marks);
      },
    },
  });
}

/** Atualiza os marcadores sem alterar o documento. */
export function setPresenceBlockMarks(editor: Editor, marks: PresenceBlockMark[]): void {
  if (editor.isDestroyed) return;
  const current = presenceDecorationsKey.getState(editor.state);
  const same =
    current &&
    current.marks.length === marks.length &&
    current.marks.every(
      (mark, index) =>
        mark.blockIndex === marks[index]?.blockIndex &&
        mark.names === marks[index]?.names &&
        mark.initials === marks[index]?.initials &&
        mark.color === marks[index]?.color,
    );
  if (same) return;
  editor.view.dispatch(editor.state.tr.setMeta(presenceDecorationsKey, { marks }));
}
