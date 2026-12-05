import { useEffect, useId, useRef, useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewWrapper, useEditorState } from '@tiptap/react';
import {
  ImageOff,
  Images,
  MoreHorizontal,
  Pencil,
  Scaling,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import { errorMessage, imagePreviewUrl } from '../../api/client';
import { useUploadImage } from '../../api/hooks';
import { FigureDialog, type FigureValue } from '../../dialogs/FigureDialog';
import { labelFromFilename } from '../../lib/labels';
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

const UPLOAD_ACCEPT = 'image/png,image/jpeg,image/svg+xml,application/pdf';

function isImageFile(file: File): boolean {
  return /^image\//.test(file.type) || file.type === 'application/pdf';
}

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
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const widthId = useId();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dropZoneRef = useRef<HTMLDivElement | null>(null);
  const projectId = useProjectData((state) => state.projectId);
  const chapterId = useProjectData((state) => state.chapterId);
  const offsets = useProjectData((state) => state.chapterOffsets);
  const language = useProjectData((state) => state.language);
  const images = useProjectData((state) => state.images);
  const assistantEnabled = useEditorMenu((state) => state.assistantEnabled);
  const terms = DOCUMENT_TERMS[language];
  const attrs = readAttrs(node.attrs);
  const upload = useUploadImage(projectId ?? '');

  const localNumber = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      nodeNumberAtPosition(current.state.doc, getPos() ?? 0, 'figure'),
  });
  const number = globalNumber(offsets, chapterId, 'figure', localNumber);
  const editable = useEditorState({
    editor,
    selector: ({ editor: current }) => current.isEditable,
  });

  // Largura em % da largura do texto (10–100), como o LaTeX recebe.
  const width = Math.min(100, Math.max(10, attrs.width));
  const source = projectId && attrs.imageId ? imagePreviewUrl(projectId, attrs.imageId) : '';
  const alt = attrs.caption || t('Figura sem legenda');
  const image = images.find((candidate) => candidate.id === attrs.imageId) ?? null;
  const showImage = Boolean(source) && !imageFailed;

  // Trocar de imagem (inclusive depois do envio) volta a tentar exibir o arquivo.
  useEffect(() => {
    setImageFailed(false);
  }, [attrs.imageId]);

  const handleSave = (value: FigureValue) => {
    updateAttributes(value);
    setDialogOpen(false);
  };

  /**
   * Envia o arquivo pelo mesmo endpoint do painel Imagens e preenche o `imageId`
   * do nó numa transação (o Ctrl+Z desfaz a associação).
   */
  const uploadImage = async (file: File) => {
    if (!projectId) {
      setUploadError(t('Não foi possível enviar a imagem.'));
      return;
    }
    if (!editor.isEditable) return;
    setUploadError(null);
    try {
      const uploaded = await upload.mutateAsync(file);
      const next: Record<string, unknown> = { imageId: uploaded.id };
      if (!attrs.caption) {
        next.caption = uploaded.defaultCaption || uploaded.filename.replace(/\.[^.]+$/, '');
      }
      if (!attrs.label) {
        next.label = uploaded.defaultLabel || labelFromFilename(uploaded.filename);
      }
      updateAttributes(next);
      setImageFailed(false);
    } catch (error) {
      setUploadError(errorMessage(error, t('Não foi possível enviar a imagem.')));
    }
  };

  const uploadRef = useRef(uploadImage);
  useEffect(() => {
    uploadRef.current = uploadImage;
  });

  // O arrastar é tratado na fase de captura: assim o arquivo solto na área da
  // figura vai para esta figura, e não vira uma figura nova no ponto solto.
  useEffect(() => {
    const element = dropZoneRef.current;
    if (!element || !editable) return;

    const findFile = (event: DragEvent): File | null =>
      Array.from(event.dataTransfer?.files ?? []).find(isImageFile) ?? null;

    const handleDragOver = (event: DragEvent) => {
      if (!findFile(event)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };

    const handleDrop = (event: DragEvent) => {
      const file = findFile(event);
      if (!file) return;
      event.preventDefault();
      event.stopPropagation();
      void uploadRef.current(file);
    };

    element.addEventListener('dragover', handleDragOver, true);
    element.addEventListener('drop', handleDrop, true);
    return () => {
      element.removeEventListener('dragover', handleDragOver, true);
      element.removeEventListener('drop', handleDrop, true);
    };
  }, [showImage, editable]);

  const suggestCaption = () => {
    window.dispatchEvent(
      new CustomEvent('editmytex:assistant', {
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
              label={t('Sugerir legenda')}
              title={t('Sugerir legenda com o assistente')}
              size="sm"
              onClick={suggestCaption}
            >
              <Sparkles size={16} />
            </IconButton>
          ) : null}
          <IconButton label={t('Editar figura')} size="sm" onClick={() => setDialogOpen(true)}>
            <Pencil size={16} />
          </IconButton>
          <Popover
            align="end"
            ariaLabel={t('Tamanho da figura')}
            trigger={(props) => (
              <IconButton
                label={t('Tamanho da figura ({width}% da largura do texto)', { width })}
                size="sm"
                {...props}
              >
                <Scaling size={16} />
              </IconButton>
            )}
          >
            {() => (
              <div className="figure-size" role="group" aria-label={t('Tamanho da figura')}>
                <label className="figure-size__value" htmlFor={widthId}>
                  {width}{t('% da largura do texto')}
                </label>
                <input
                  id={widthId}
                  className="range-input"
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={width}
                  aria-label={t('Largura da figura')}
                  onChange={(event) => updateAttributes({ width: Number(event.target.value) })}
                />
                <div className="figure-size__scale" aria-hidden="true">
                  <span>10%</span>
                  <span>100%</span>
                </div>
              </div>
            )}
          </Popover>
          <Popover
            align="end"
            ariaLabel={t('Opções da figura')}
            trigger={(props) => (
              <IconButton label={t('Opções da figura')} size="sm" {...props}>
                <MoreHorizontal size={17} />
              </IconButton>
            )}
          >
            {(close) => (
              <Menu label={t('Opções da figura')}>
                <MenuItem
                  icon={<Pencil size={16} />}
                  onSelect={() => {
                    close();
                    setDialogOpen(true);
                  }}
                >
                  {t('Editar legenda e rótulo')}
                </MenuItem>
                <MenuItem
                  icon={<Trash2 size={16} />}
                  danger
                  onSelect={() => {
                    close();
                    deleteNode();
                  }}
                >
                  {t('Remover figura')}
                </MenuItem>
              </Menu>
            )}
          </Popover>
        </div>
      </div>

      <div className="figure-node__media">
        {showImage ? (
          <img
            src={source}
            alt={alt}
            draggable={false}
            style={{ width: `${width}%` }}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="figure-node__pending" ref={dropZoneRef}>
            <span className="figure-node__pending-icon" aria-hidden="true">
              {attrs.imageId ? <ImageOff size={22} /> : <Upload size={22} />}
            </span>
            <p className="figure-node__pending-title">
              {attrs.imageId ? t('Imagem não encontrada') : t('Esta figura ainda não tem imagem')}
            </p>
            {attrs.caption ? (
              <p className="figure-node__pending-hint">{attrs.caption}</p>
            ) : null}
            {editable ? (
              <>
                <button
                  type="button"
                  className="btn btn--sm figure-node__pending-action"
                  onClick={() => fileRef.current?.click()}
                  disabled={upload.isPending || !projectId}
                  onMouseDown={(event) => event.stopPropagation()}
                >
                  <Upload size={14} aria-hidden="true" />
                  {upload.isPending ? t('Enviando…') : t('Enviar imagem')}
                </button>
                <span className="figure-node__pending-hint">
                  {t('Arraste o arquivo para esta área ou envie uma imagem do computador.')}
                </span>
                <input
                  ref={fileRef}
                  type="file"
                  accept={UPLOAD_ACCEPT}
                  className="visually-hidden"
                  aria-label={t('Arquivo da figura')}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadImage(file);
                    event.target.value = '';
                  }}
                />
              </>
            ) : null}
            {uploadError ? (
              <p className="figure-node__pending-error" role="alert">
                {uploadError}
              </p>
            ) : null}
          </div>
        )}
      </div>

      <div
        className="figure-node__caption"
        style={{ width: `${width}%` }}
      >
        <span className="figure-node__caption-prefix">
          {terms.figure} {number ?? '—'}.
        </span>
        <AutoResizeTextArea
          className="figure-node__caption-input"
          aria-label={t('Legenda da figura')}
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
          aria-label={t('{source} da figura', { source: terms.source })}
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
