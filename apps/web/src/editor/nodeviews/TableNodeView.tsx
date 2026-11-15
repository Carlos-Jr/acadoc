import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewContent, NodeViewWrapper, useEditorState } from '@tiptap/react';
import {
  Columns3,
  MoreHorizontal,
  Pencil,
  Rows3,
  Table2,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
} from 'lucide-react';
import { DOCUMENT_TERMS } from '@acadoc/shared';
import { TableCaptionDialog, type TableCaptionValue } from '../../dialogs/TableCaptionDialog';
import { IconButton, Menu, MenuItem, Popover } from '../../ui';
import { AutoResizeTextArea } from '../components/AutoResizeTextArea';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';

export function TableNodeView({ node, updateAttributes, deleteNode, editor, getPos }: NodeViewProps) {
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

  /**
   * Executa um comando de linha/coluna nesta tabela. Se o cursor não estiver
   * dentro dela, usa a última célula (ex.: "adicionar linha" acrescenta ao fim).
   */
  const runInTable = (run: (chain: ReturnType<typeof editor.chain>) => ReturnType<typeof editor.chain>) => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    const { from } = editor.state.selection;
    const inside = from > pos && from < pos + node.nodeSize;
    let chain = editor.chain().focus();
    // posição dentro do parágrafo da última célula: fim da tabela − (célula, linha, parágrafo)
    if (!inside) chain = chain.setTextSelection(pos + node.nodeSize - 4);
    run(chain).run();
  };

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
        <div className="table-node__actions">
          <IconButton label="Editar tabela" size="sm" onClick={() => setDialogOpen(true)}>
            <Pencil size={15} />
          </IconButton>
          {editor.isEditable ? (
            <Popover
              align="end"
              ariaLabel="Opções da tabela"
              trigger={(props) => (
                <IconButton label="Opções da tabela" size="sm" {...props}>
                  <MoreHorizontal size={17} />
                </IconButton>
              )}
            >
              {(close) => {
                const act = (fn: () => void) => () => {
                  close();
                  fn();
                };
                return (
                  <Menu label="Opções da tabela">
                    <MenuItem icon={<Pencil size={16} />} onSelect={act(() => setDialogOpen(true))}>
                      Editar legenda e rótulo
                    </MenuItem>
                    <MenuItem icon={<Rows3 size={16} />} onSelect={act(() => runInTable((c) => c.addRowAfter()))}>
                      Adicionar linha abaixo
                    </MenuItem>
                    <MenuItem icon={<Columns3 size={16} />} onSelect={act(() => runInTable((c) => c.addColumnAfter()))}>
                      Adicionar coluna à direita
                    </MenuItem>
                    <MenuItem icon={<TableRowsSplit size={16} />} onSelect={act(() => runInTable((c) => c.deleteRow()))}>
                      Remover linha
                    </MenuItem>
                    <MenuItem
                      icon={<TableColumnsSplit size={16} />}
                      onSelect={act(() => runInTable((c) => c.deleteColumn()))}
                    >
                      Remover coluna
                    </MenuItem>
                    <MenuItem onSelect={act(() => runInTable((c) => c.toggleHeaderRow()))}>
                      Ligar/desligar linha de cabeçalho
                    </MenuItem>
                    <MenuItem icon={<Trash2 size={16} />} danger onSelect={act(() => deleteNode())}>
                      Remover tabela
                    </MenuItem>
                  </Menu>
                );
              }}
            </Popover>
          ) : null}
        </div>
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
