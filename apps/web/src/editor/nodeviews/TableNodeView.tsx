import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewContent, NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Pencil, Table2 } from 'lucide-react';
import { TableCaptionDialog, type TableCaptionValue } from '../../dialogs/TableCaptionDialog';
import { IconButton } from '../../ui';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';

export function TableNodeView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const caption = typeof node.attrs.caption === 'string' ? node.attrs.caption : '';
  const label = typeof node.attrs.label === 'string' && node.attrs.label ? node.attrs.label : null;
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);

  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, 'table'),
  });
  const number = globalNumber(offsets, chapterId, 'table', localNumber);

  const handleSave = (value: TableCaptionValue) => {
    updateAttributes(value);
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper className="table-node">
      <div
        className="table-node__toolbar"
        contentEditable={false}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="chip chip--label">
          <Table2 size={14} aria-hidden="true" />
          {label || `Tabela ${number ?? '—'}`}
        </span>
        <IconButton label="Editar tabela" size="sm" onClick={() => setDialogOpen(true)}>
          <Pencil size={15} />
        </IconButton>
      </div>

      <NodeViewContent<'table'> as="table" className="table-node__table" />

      <div
        className="table-node__caption"
        contentEditable={false}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {caption || label ? (
          <>
            <span className="table-node__caption-prefix">Tabela {number ?? '—'}.</span>
            <span>{caption}</span>
          </>
        ) : (
          <button
            type="button"
            className="table-node__add-caption"
            onClick={() => setDialogOpen(true)}
          >
            Adicionar legenda e rótulo
          </button>
        )}
      </div>

      <TableCaptionDialog
        open={dialogOpen}
        initialLabel={label}
        initialCaption={caption}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
      />
    </NodeViewWrapper>
  );
}
