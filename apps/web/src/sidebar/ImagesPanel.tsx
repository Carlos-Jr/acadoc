import { useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { ImageAsset } from '@acadoc/shared';
import { Images, MoreHorizontal, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { errorMessage, imageFileUrl } from '../api/client';
import { useDeleteImage, useUpdateImage, useUploadImage } from '../api/hooks';
import { insertFigure } from '../editor/insert';
import {
  Button,
  ConfirmDialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  useToast,
} from '../ui';
import { ImageSettingsDialog, type ImageSettingsValue } from './ImageSettingsDialog';
import { SidebarSection } from './SidebarSection';

export interface ImagesPanelProps {
  projectId: string;
  images: ImageAsset[];
  editor: Editor | null;
}

export function ImagesPanel({ projectId, images, editor }: ImagesPanelProps) {
  const upload = useUploadImage(projectId);
  const updateImage = useUpdateImage(projectId);
  const deleteImage = useDeleteImage(projectId);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [draggingFile, setDraggingFile] = useState(false);
  const [settingsImage, setSettingsImage] = useState<ImageAsset | null>(null);
  const [settingsFocus, setSettingsFocus] = useState<'filename' | 'metadata'>('metadata');
  const [deleteTarget, setDeleteTarget] = useState<ImageAsset | null>(null);

  const uploadFiles = async (files: File[]) => {
    for (const file of files) {
      try {
        await upload.mutateAsync(file);
        toast.push(`Imagem “${file.name}” adicionada.`);
      } catch (error) {
        toast.push(errorMessage(error, `Não foi possível enviar “${file.name}”.`), 'error');
      }
    }
  };

  const saveSettings = async (value: ImageSettingsValue) => {
    if (!settingsImage) return;
    await updateImage.mutateAsync({ imageId: settingsImage.id, body: value });
    toast.push('Imagem atualizada.');
    setSettingsImage(null);
  };

  const openSettings = (image: ImageAsset, focus: 'filename' | 'metadata') => {
    setSettingsImage(image);
    setSettingsFocus(focus);
  };

  return (
    <>
      <SidebarSection
        title="Imagens"
        icon={<Images size={20} />}
        className={draggingFile ? 'sidebar-section--drop' : undefined}
        action={
          <IconButton
            label="Adicionar imagem"
            size="sm"
            variant="outline"
            onClick={() => fileRef.current?.click()}
            disabled={upload.isPending}
          >
            <Plus size={17} />
          </IconButton>
        }
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            setDraggingFile(true);
          }
        }}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDraggingFile(false);
        }}
        onDrop={(event) => {
          if (event.dataTransfer.files.length > 0) {
            event.preventDefault();
            setDraggingFile(false);
            void uploadFiles(Array.from(event.dataTransfer.files));
          }
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,application/pdf"
          multiple
          className="visually-hidden"
          aria-label="Arquivos de imagem"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            if (files.length > 0) void uploadFiles(files);
            event.target.value = '';
          }}
        />

        {images.length === 0 ? (
          <button
            type="button"
            className="sidebar-dropzone"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={20} aria-hidden="true" />
            <span>Envie ou arraste imagens aqui</span>
          </button>
        ) : (
          <>
            <ul className="sidebar-list" aria-label="Imagens do projeto">
              {images.map((image, index) => (
                <li
                  key={image.id}
                  className="sidebar-item image-item"
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'copy';
                    event.dataTransfer.setData('application/x-acadoc-image', image.id);
                  }}
                >
                  <button
                    type="button"
                    className="sidebar-item__main"
                    aria-label={`Inserir figura ${image.filename}`}
                    title={image.defaultCaption || image.filename}
                    disabled={!editor}
                    onClick={() => {
                      if (editor) insertFigure(editor, image);
                    }}
                  >
                    <img
                      className="image-thumb"
                      src={imageFileUrl(projectId, image.id)}
                      alt=""
                      draggable={false}
                    />
                    <span className="sidebar-item__label">{image.filename}</span>
                  </button>
                  <Popover
                    align="end"
                    ariaLabel={`Opções da imagem ${index + 1}`}
                    trigger={(props) => (
                      <IconButton label={`Opções da imagem ${index + 1}`} size="sm" {...props}>
                        <MoreHorizontal size={17} />
                      </IconButton>
                    )}
                  >
                    {(close) => (
                      <Menu label={`Opções da imagem ${index + 1}`}>
                        <MenuItem
                          icon={<Pencil size={16} />}
                          onSelect={() => {
                            close();
                            openSettings(image, 'filename');
                          }}
                        >
                          Renomear imagem
                        </MenuItem>
                        <MenuItem
                          icon={<Images size={16} />}
                          onSelect={() => {
                            close();
                            openSettings(image, 'metadata');
                          }}
                        >
                          Editar rótulo e legenda padrão
                        </MenuItem>
                        <MenuItem
                          icon={<Trash2 size={16} />}
                          danger
                          onSelect={() => {
                            close();
                            setDeleteTarget(image);
                          }}
                        >
                          Excluir imagem
                        </MenuItem>
                      </Menu>
                    )}
                  </Popover>
                </li>
              ))}
            </ul>
            <Button
              variant="ghost"
              size="sm"
              block
              iconLeft={<Upload size={15} />}
              onClick={() => fileRef.current?.click()}
              disabled={upload.isPending}
              className="sidebar-upload-more"
            >
              Enviar outra imagem
            </Button>
          </>
        )}
      </SidebarSection>

      <ImageSettingsDialog
        open={settingsImage !== null}
        image={settingsImage}
        focus={settingsFocus}
        onClose={() => setSettingsImage(null)}
        onSubmit={saveSettings}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Excluir imagem"
        message={`A imagem “${deleteTarget?.filename ?? ''}” será excluída do projeto. As figuras que já usam a imagem ficarão sem arquivo.`}
        confirmLabel="Excluir imagem"
        danger
        loading={deleteImage.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteImage.mutate(deleteTarget.id, {
            onSuccess: () => {
              toast.push('Imagem excluída.');
              setDeleteTarget(null);
            },
            onError: (error) => toast.push(errorMessage(error), 'error'),
          });
        }}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
