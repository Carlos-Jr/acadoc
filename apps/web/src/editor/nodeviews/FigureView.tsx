import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { ImageOff, Images, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { imageFileUrl } from '../../api/client';
import { FigureDialog, type FigureValue } from '../../dialogs/FigureDialog';
import { IconButton, Menu, MenuItem, Popover } from '../../ui';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';

function readAttrs(attrs: Record<string, unknown>) {
  return {
    imageId: typeof attrs.imageId === 'string' ? attrs.imageId : '',
    caption: typeof attrs.caption === 'string' ? attrs.caption : '',
    label: typeof attrs.label === 'string' ? attrs.label : '',
    width: typeof attrs.width === 'number' ? attrs.width : 80,
  };
}

export function FigureView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const projectId = useProjectData((state) => state.projectId);
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const attrs = readAttrs(node.attrs);
  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, 'figure'),
  });
  const number = globalNumber(offsets, chapterId, 'figure', localNumber);

  const source = projectId && attrs.imageId ? imageFileUrl(projectId, attrs.imageId) : '';
  const alt = attrs.caption || 'Figura sem legenda';

  const handleSave = (value: FigureValue) => {
    updateAttributes(value);
    setDialogOpen(false);
  };

  return (
    <NodeViewWrapper className="figure-node" contentEditable={false}>
      <div
        className="figure-node__toolbar"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <span className="chip chip--label">
          <Images size={14} aria-hidden="true" />
          {attrs.label || 'figura'}
        </span>
        <div className="figure-node__actions">
          <IconButton label="Editar figura" size="sm" onClick={() => setDialogOpen(true)}>
            <Pencil size={16} />
          </IconButton>
          <Popover
            align="end"
            ariaLabel="Opções da figura"
            trigger={(props) => (
              <IconButton label="Opções da figura" size="sm" {...props}>
                <MoreHorizontal size={17} />
              </IconButton>
            )}
          >
            {(close) => (
              <Menu label="Opções da figura">
                <MenuItem
                  icon={<Pencil size={16} />}
                  onSelect={() => {
                    close();
                    setDialogOpen(true);
                  }}
                >
                  Editar legenda e rótulo
                </MenuItem>
                <MenuItem
                  onSelect={() => {
                    updateAttributes({ width: attrs.width === 50 ? 100 : 50 });
                    close();
                  }}
                >
                  {attrs.width === 50 ? 'Usar largura total' : 'Usar meia largura'}
                </MenuItem>
                <MenuItem
                  icon={<Trash2 size={16} />}
                  danger
                  onSelect={() => {
                    close();
                    deleteNode();
                  }}
                >
                  Remover figura
                </MenuItem>
              </Menu>
            )}
          </Popover>
        </div>
      </div>

      <div className="figure-node__media">
        {source ? (
          <img
            src={source}
            alt={alt}
            draggable={false}
            style={{ width: `${Math.min(100, Math.max(10, attrs.width))}%` }}
          />
        ) : (
          <div className="figure-node__missing" role="img" aria-label="Imagem não encontrada">
            <ImageOff size={26} aria-hidden="true" />
            <span>Imagem não encontrada</span>
          </div>
        )}
      </div>

      <div className="figure-node__caption">
        <span className="figure-node__caption-prefix">Figura {number ?? '—'}.</span>
        <input
          className="figure-node__caption-input"
          aria-label="Legenda da figura"
          value={attrs.caption}
          placeholder="Adicione uma legenda"
          style={{ width: `${Math.max(attrs.caption.length + 2, 12)}ch` }}
          onChange={(event) => updateAttributes({ caption: event.target.value })}
          onMouseDown={(event) => event.stopPropagation()}
        />
      </div>

      <FigureDialog
        open={dialogOpen}
        initialLabel={attrs.label}
        initialCaption={attrs.caption}
        initialWidth={attrs.width}
        onClose={() => setDialogOpen(false)}
        onSubmit={handleSave}
      />
    </NodeViewWrapper>
  );
}
