import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewContent, NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Pencil, Table2 } from 'lucide-react';
import { DOCUMENT_TERMS } from '@acadoc/shared';
import { TableCaptionDialog, type TableCaptionValue } from '../../dialogs/TableCaptionDialog';
import { IconButton } from '../../ui';
import { AutoResizeTextArea } from '../components/AutoResizeTextArea';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';

export function TableNodeView({ node, updateAttributes, editor, getPos }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const caption = typeof node.attrs.caption === 'string' ? node.attrs.caption : '';
  const label = typeof node.attrs.label === 'string' && node.attrs.label ? node.attrs.label : null;
  const source = typeof node.attrs.source === 'string' ? node.attrs.source : '';
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const language = useProjectData((state) => state.language);
  const terms = DOCUMENT_TERMS[language];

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
          {label || `${terms.table} ${number ?? '—'}`}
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
        <span className="table-node__caption-prefix">
          {terms.table} {number ?? '—'}.
        </span>
        <AutoResizeTextArea
          className="table-node__caption-input"
          aria-label="Legenda da tabela"
          value={caption}
          placeholder={language === 'en' ? 'Add a caption' : 'Adicione uma legenda'}
          onChange={(event) => updateAttributes({ caption: event.target.value })}
        />
      </div>

      <div
        className="table-node__source"
        contentEditable={false}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="table-node__source-label">{terms.source}:</span>
        <input
          className="table-node__source-input"
          aria-label={`${terms.source} da tabela`}
          value={source}
          placeholder={terms.defaultSource}
          onChange={(event) => updateAttributes({ source: event.target.value })}
        />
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
