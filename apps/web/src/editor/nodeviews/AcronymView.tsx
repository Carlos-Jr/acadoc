import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { findAcronym } from '../hooks/useAcronyms';
import { isFirstAcronymOccurrence } from '../numbering';
import { useProjectData } from '../projectStore';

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

  const title = acronym
    ? `${acronym.long} (${acronym.key})`
    : `Sigla não cadastrada: ${key || '—'}`;

  return (
    <NodeViewWrapper as="span" className="acronym-node" contentEditable={false}>
      {first && acronym ? (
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
        {key || 'sigla'}
      </span>
      {first && acronym ? (
        <span className="acronym-node__expansion" aria-hidden="true">
          )
        </span>
      ) : null}
    </NodeViewWrapper>
  );
}
