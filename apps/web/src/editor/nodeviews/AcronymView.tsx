import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { t, acronymDefinedInContext } from '@editmytex/shared';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { findAcronym } from '../hooks/useAcronyms';
import { isFirstAcronymOccurrence } from '../numbering';
import { useProjectData } from '../projectStore';

/** Texto simples de um trecho do parágrafo (siglas entram como a própria chave). */
function paragraphText(parent: ProseMirrorNode, from: number, to: number): string {
  return parent.textBetween(from, to, ' ', (leaf) =>
    leaf.type.name === 'acronym' ? String(leaf.attrs.key ?? '') : ' ',
  );
}

/**
 * Chip da sigla. Na primeira ocorrência do documento mostra a forma por extenso
 * em cinza claro antes da sigla, exatamente como sairá no PDF.
 */
export function AcronymView({ node, getPos, editor }: NodeViewProps) {
  const key = typeof node.attrs.key === 'string' ? node.attrs.key : '';
  const acronyms = useProjectData((state) => state.acronyms);
  const acronym = findAcronym(acronyms, key);

  const first = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      isFirstAcronymOccurrence(current.state.doc, getPos() ?? 0, key),
  });

  // O autor já escreveu a forma longa em volta ("rotações por minuto (RPM)"):
  // como no PDF, a sigla não é expandida de novo.
  const long = acronym?.long ?? '';
  const definedInText = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!long) return false;
      const position = getPos();
      if (typeof position !== 'number') return false;
      const resolved = current.state.doc.resolve(position);
      const parent = resolved.parent;
      const offset = resolved.parentOffset;
      const before = paragraphText(parent, 0, offset);
      const after = paragraphText(parent, Math.min(parent.content.size, offset + 1), parent.content.size);
      return acronymDefinedInContext(before, after, long);
    },
  });
  const expand = first && acronym && !definedInText;

  const title = acronym
    ? `${acronym.long} (${acronym.key})`
    : t('Sigla não cadastrada: {0}', { 0: key || '—' });

  return (
    <NodeViewWrapper as="span" className="acronym-node" contentEditable={false}>
      {expand ? (
        <span className="acronym-node__expansion" aria-hidden="true">
          {acronym.long} (
        </span>
      ) : null}
      <span
        className={[
          'acronym-chip',
          'acronym-chip--inline',
          acronym ? '' : 'acronym-chip--warning',
        ]
          .filter(Boolean)
          .join(' ')}
        title={title}
        role="text"
        aria-label={title}
      >
        {key || t('sigla')}
      </span>
      {expand ? (
        <span className="acronym-node__expansion" aria-hidden="true">
          )
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}
