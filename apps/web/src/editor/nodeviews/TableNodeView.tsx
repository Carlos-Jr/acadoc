import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewContent, NodeViewWrapper, useEditorState } from '@tiptap/react';
import {
  Columns3,
  LayoutList,
  MoreHorizontal,
  Pencil,
  Rows3,
  Table2,
  TableColumnsSplit,
  TableRowsSplit,
  Trash2,
} from 'lucide-react';
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import { TableCaptionDialog, type TableCaptionValue } from '../../dialogs/TableCaptionDialog';
import { IconButton, Menu, MenuItem, Popover } from '../../ui';
import { AutoResizeTextArea } from '../components/AutoResizeTextArea';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { swapTablePrefix } from '../../lib/labels';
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
  // Quadro (ABNT): mesma edição de tabela, mas numeração, nome e lista próprios.
  const isChart = node.attrs.variant === 'chart';
  const kind = isChart ? 'chart' : 'table';
  const kindName = isChart ? terms.chart : terms.table;

  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, kind),
  });
  const number = globalNumber(offsets, chapterId, kind, localNumber);

  /**
   * Converte entre tabela e quadro: troca o prefixo do rótulo (tab- ↔ qua-) e
   * atualiza as referências cruzadas do capítulo que apontavam para o antigo.
   */
  const convert = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    const nextVariant = isChart ? 'table' : 'chart';
    const nextLabel = label ? swapTablePrefix(label, nextVariant === 'chart' ? 'qua' : 'tab') : null;
    const { tr } = editor.state;
    tr.setNodeMarkup(pos, undefined, { ...node.attrs, variant: nextVariant, label: nextLabel });
    if (label && nextLabel && nextLabel !== label) {
      tr.doc.descendants((child, childPos) => {
        if (child.type.name === 'crossRef' && child.attrs.target === label) {
          tr.setNodeMarkup(childPos, undefined, { ...child.attrs, target: nextLabel });
        }
        return true;
      });
    }
    editor.view.dispatch(tr);
  };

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
    // O diálogo gera rótulos "tab-"; em quadros o prefixo é "qua-".
    const nextLabel = value.label && isChart ? swapTablePrefix(value.label, 'qua') : value.label;
    updateAttributes({ ...value, label: nextLabel });
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper className={isChart ? "table-node table-node--chart" : "table-node"}>
      <div
        className="table-node__toolbar"
        contentEditable={false}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="chip chip--label">
          {isChart ? <LayoutList size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
          {label || `${kindName} ${number ?? '—'}`}
        </span>
        <div className="table-node__actions">
          <IconButton label={t('Editar tabela')} size="sm" onClick={() => setDialogOpen(true)}>
            <Pencil size={15} />
          </IconButton>
          {editor.isEditable ? (
            <Popover
              align="end"
              ariaLabel={t('Opções da tabela')}
              trigger={(props) => (
                <IconButton label={t('Opções da tabela')} size="sm" {...props}>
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
                  <Menu label={t('Opções da tabela')}>
                    <MenuItem icon={<Pencil size={16} />} onSelect={act(() => setDialogOpen(true))}>
                      {t('Editar legenda e rótulo')}
                    </MenuItem>
                    <MenuItem icon={<Rows3 size={16} />} onSelect={act(() => runInTable((c) => c.addRowAfter()))}>
                      {t('Adicionar linha abaixo')}
                    </MenuItem>
                    <MenuItem icon={<Columns3 size={16} />} onSelect={act(() => runInTable((c) => c.addColumnAfter()))}>
                      {t('Adicionar coluna à direita')}
                    </MenuItem>
                    <MenuItem icon={<TableRowsSplit size={16} />} onSelect={act(() => runInTable((c) => c.deleteRow()))}>
                      {t('Remover linha')}
                    </MenuItem>
                    <MenuItem
                      icon={<TableColumnsSplit size={16} />}
                      onSelect={act(() => runInTable((c) => c.deleteColumn()))}
                    >
                      {t('Remover coluna')}
                    </MenuItem>
                    <MenuItem onSelect={act(() => runInTable((c) => c.toggleHeaderRow()))}>
                      {t('Ligar/desligar linha de cabeçalho')}
                    </MenuItem>
                    <MenuItem
                      icon={isChart ? <Table2 size={16} /> : <LayoutList size={16} />}
                      onSelect={act(convert)}
                    >
                      {isChart ? t('Converter em tabela') : t('Converter em quadro')}
                    </MenuItem>
                    <MenuItem icon={<Trash2 size={16} />} danger onSelect={act(() => deleteNode())}>
                      {isChart ? t('Remover quadro') : t('Remover tabela')}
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
          {kindName} {number ?? '—'}.
        </span>
        <AutoResizeTextArea
          className="table-node__caption-input"
          aria-label={t('Legenda da tabela')}
          value={caption}
          placeholder={language === 'en' ? t('Add a caption') : t('Adicione uma legenda')}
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
          aria-label={t('{source} da tabela', { source: terms.source })}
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
