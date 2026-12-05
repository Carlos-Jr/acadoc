import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { EquationDialog, type EquationValue } from '../../dialogs/EquationDialog';
import { Katex } from '../katex';
import { t } from '@editmytex/shared';

export function MathInlineView({ node, updateAttributes }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const latex = typeof node.attrs.latex === 'string' ? node.attrs.latex : '';

  const handleSave = (value: EquationValue) => {
    updateAttributes({ latex: value.latex });
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper as="span" className="math-inline" contentEditable={false}>
      <button
        type="button"
        className="math-inline__content"
        aria-label={t('Editar equação no texto')}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={() => setDialogOpen(true)}
      >
        <Katex latex={latex} />
      </button>
      <EquationDialog
        open={dialogOpen}
        mode="edit"
        allowLabel={false}
        initialLatex={latex}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
      />
    </NodeViewWrapper>
  );
}
