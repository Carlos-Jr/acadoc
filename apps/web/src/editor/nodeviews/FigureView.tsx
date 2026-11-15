import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import { ImageOff, Images, MoreHorizontal, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { DOCUMENT_TERMS } from '@acadoc/shared';
import { imageFileUrl } from '../../api/client';
import { FigureDialog, type FigureValue } from '../../dialogs/FigureDialog';
import { IconButton, Menu, MenuItem, Popover } from '../../ui';
import { AutoResizeTextArea } from '../components/AutoResizeTextArea';
import { globalNumber, nodeNumberAtPosition } from '../numbering';
import { useProjectData } from '../projectStore';
import { useEditorMenu } from '../menus/editorMenuStore';

/** Texto de apoio da legenda vazia (não existe no PDF, só no editor). */
const CAPTION_PLACEHOLDER = {
  'pt-BR': 'Adicione uma legenda',
  en: 'Add a caption',
} as const;

function readAttrs(attrs: Record<string, unknown>) {
  return {
    imageId: typeof attrs.imageId === 'string' ? attrs.imageId : '',
    caption: typeof attrs.caption === 'string' ? attrs.caption : '',
    label: typeof attrs.label === 'string' ? attrs.label : '',
    width: typeof attrs.width === 'number' ? attrs.width : 80,
    source: typeof attrs.source === 'string' ? attrs.source : '',
  };
}

export function FigureView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const projectId = useProjectData((state) => state.projectId);
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const language = useProjectData((state) => state.language);
  const images = useProjectData((state) => state.images);
  const assistantEnabled = useEditorMenu((state) => state.assistantEnabled);
  const terms = DOCUMENT_TERMS[language];
  const attrs = readAttrs(node.attrs);

  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, 'figure'),
  });
  const number = globalNumber(offsets, chapterId, 'figure', localNumber);

  const source = projectId && attrs.imageId ? imageFileUrl(projectId, attrs.imageId) : '';
  const alt = attrs.caption || 'Figura sem legenda';
  const image = images.find((candidate) => candidate.id === attrs.imageId) ?? null;

  const handleSave = (value: FigureValue) => {
    updateAttributes(value);
    setDialogOpen(false);
  };

  const suggestCaption = () => {
    window.dispatchEvent(
      new CustomEvent('acadoc:assistant', {
        detail: {
          mode: 'caption',
          editor,
          pos: getPos() ?? 0,
          figure: {
            imageId: attrs.imageId,
            filename: image?.filename ?? '',
            label: attrs.label,
          },
          caption: attrs.caption,
        },
      }),
    );
  };

  return (
    <NodeViewWrapper className="figure-node" contentEditable={false}>
      <div className="figure-node__toolbar" onMouseDown={(event) => event.stopPropagation()}>
        <span className="chip chip--label">
          <Images size={14} aria-hidden="true" />
          {attrs.label || 'figura'}
        </span>
        <div className="figure-node__actions">
          {assistantEnabled ? (
            <IconButton
              label="Sugerir legenda"
              title="Sugerir legenda com o assistente"
              size="sm"
              onClick={suggestCaption}
            >
              <Sparkles size={16} />
            </IconButton>
          ) : null}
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

      <div
        className="figure-node__caption"
        style={{ width: `${Math.min(100, Math.max(10, attrs.width))}%` }}
      >
        <span className="figure-node__caption-prefix">
          {terms.figure} {number ?? '—'}.
        </span>
        <AutoResizeTextArea
          className="figure-node__caption-input"
          aria-label="Legenda da figura"
          value={attrs.caption}
          placeholder={CAPTION_PLACEHOLDER[language]}
          onChange={(event) => updateAttributes({ caption: event.target.value })}
          onMouseDown={(event) => event.stopPropagation()}
        />
      </div>

      <div className="figure-node__source" onMouseDown={(event) => event.stopPropagation()}>
        <span className="figure-node__source-label">{terms.source}:</span>
        <input
          className="figure-node__source-input"
          aria-label={`${terms.source} da figura`}
          value={attrs.source}
          placeholder={terms.defaultSource}
          onChange={(event) => updateAttributes({ source: event.target.value })}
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
