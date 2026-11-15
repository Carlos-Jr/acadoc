import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper } from '@tiptap/react';
import { CrossRefDialog, type CrossRefValue } from '../../dialogs/CrossRefDialog';
import { findReference, referenceText } from '../numbering';
import { useProjectData } from '../projectStore';

export function CrossRefView({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const numbering = useProjectData((state) => state.numbering);
  const target = typeof node.attrs.target === 'string' ? node.attrs.target : '';
  const entry = findReference(numbering, target);
  const text = entry ? referenceText(entry) : null;

  const handleSave = (value: CrossRefValue) => {
    updateAttributes({ target: value.target });
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper as="span" className="cross-ref-node" contentEditable={false}>
      <button
        type="button"
        className={text ? 'cross-ref' : 'cross-ref cross-ref--broken'}
        aria-label={text ? `Abrir referência: ${text}` : 'Referência quebrada'}
        title={text ?? `Rótulo não encontrado: ${target}`}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={() => setDialogOpen(true)}
      >
        {text ?? 'referência quebrada'}
      </button>
      <CrossRefDialog
        open={dialogOpen}
        mode="edit"
        numbering={numbering}
        initialTarget={target}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
        onDelete={() => deleteNode()}
      />
    </NodeViewWrapper>
  );
}
