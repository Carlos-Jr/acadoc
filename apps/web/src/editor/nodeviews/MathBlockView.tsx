import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Pencil, Trash2 } from 'lucide-react';
import { EquationDialog, type EquationValue } from '../../dialogs/EquationDialog';
import { IconButton } from '../../ui';
import { Katex } from '../katex';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';
import { t } from '@editmytex/shared';

export function MathBlockView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';
  const label = typeof node.attrs.label === 'string' && node.attrs.label ? node.attrs.label : null;
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);

  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, 'mathBlock'),
  });
  const number = globalNumber(offsets, chapterId, 'equation', localNumber);

  const handleSave = (value: EquationValue) => {
    updateAttributes({ latex: value.latex, label: value.label });
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper className="math-block" contentEditable={false} data-label={label ?? undefined}>
      <div className="math-block__row">
        <button
          type="button"
          className="math-block__content"
          aria-label={t('Editar equação')}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={() => setDialogOpen(true)}
        >
          <Katex latex={latex} display />
        </button>
        {number ? <span className="math-block__number">({number})</span> : null}
      </div>
      <div
        className="math-block__actions"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <IconButton label={t('Editar equação')} size="sm" onClick={() => setDialogOpen(true)}>
          <Pencil size={15} />
        </IconButton>
        <IconButton label={t('Excluir equação')} size="sm" onClick={() => deleteNode()}>
          <Trash2 size={15} />
        </IconButton>
      </div>
      {label ? (
        <span className="math-block__label" aria-hidden="true">
          {label}
        </span>
      ) : null}

      <EquationDialog
        open={dialogOpen}
        mode="edit"
        initialLatex={latex}
        initialLabel={label}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
      />
    </NodeViewWrapper>
  );
}
