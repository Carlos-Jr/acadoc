import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ImageAsset } from '@acadoc/shared';
import {
  AlertCircle,
  Images,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { errorMessage, imageFileUrl } from '../api/client';
import { useDeleteImage, useUpdateImage } from '../api/hooks';
import { queryKeys } from '../api/keys';
import { uploadImageWithProgress } from '../api/uploads';
import {
  Button,
  ConfirmDialog,
  IconButton,
  Menu,
  MenuItem,
  Popover,
  useToast,
} from '../ui';
import { requestInsert } from './events';
import { filterImages, type ImageSort } from './panelFilters';
import { PanelSearch, PanelSelect } from './PanelControls';
import { ImageSettingsDialog, type ImageSettingsValue } from './ImageSettingsDialog';

export interface ImagesPanelProps {
  projectId: string;
  images: ImageAsset[];
  /** imageId → quantidade de figuras que a usam. */
  usage: Map<string, number>;
  canWrite: boolean;
}

interface UploadTask {
  id: string;
  name: string;
  progress: number;
  error: string | null;
}

/** Imagens acima deste total abrem em grade por padrão. */
const GRID_THRESHOLD = 6;

const SORT_OPTIONS: Array<{ value: ImageSort; label: string }> = [
  { value: 'name', label: 'Nome' },
  { value: 'date', label: 'Data' },
];

function usageLabel(count: number): string {
  if (count <= 0) return 'não usada';
  return count === 1 ? 'usada em 1 lugar' : `usada em ${count} lugares`;
}

/** Painel de imagens: busca, grade/lista, ordenação, uso e envio com progresso. */
export function ImagesPanel({ projectId, images, usage, canWrite }: ImagesPanelProps) {
  const queryClient = useQueryClient();
  const updateImage = useUpdateImage(projectId);
  const deleteImage = useDeleteImage(projectId);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<ImageSort>('name');
  const [view, setView] = useState<'list' | 'grid' | null>(null);
  const [draggingFile, setDraggingFile] = useState(false);
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [settingsImage, setSettingsImage] = useState<ImageAsset | null>(null);
  const [settingsFocus, setSettingsFocus] = useState<'filename' | 'metadata'>('metadata');
  const [deleteTarget, setDeleteTarget] = useState<ImageAsset | null>(null);

  const visible = useMemo(() => filterImages(images, query, sort), [images, query, sort]);
  const mode = view ?? (images.length > GRID_THRESHOLD ? 'grid' : 'list');

  const uploadFiles = async (files: File[]) => {
    const tasks: UploadTask[] = files.map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      name: file.name,
      progress: 0,
      error: null,
    }));
    setUploads((current) => [...current, ...tasks]);

    await Promise.all(
      tasks.map(async (task, index) => {
        const file = files[index];
        if (!file) return;
        try {
          await uploadImageWithProgress(projectId, file, {
            onProgress: (ratio) =>
              setUploads((current) =>
                current.map((item) =>
                  item.id === task.id ? { ...item, progress: ratio } : item,
                ),
              ),
          });
          setUploads((current) => current.filter((item) => item.id !== task.id));
        } catch (error) {
          const message = errorMessage(error, `Não foi possível enviar “${file.name}”.`);
          setUploads((current) =>
            current.map((item) => (item.id === task.id ? { ...item, error: message } : item)),
          );
          toast.push(message, 'error');
        }
      }),
    );

    await queryClient.invalidateQueries({ queryKey: queryKeys.images(projectId) });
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

  const insert = (image: ImageAsset) => {
    requestInsert({
      type: 'figure',
      attrs: {
        imageId: image.id,
        caption: image.defaultCaption,
        label: image.defaultLabel,
      },
    });
  };

  const renderActions = (image: ImageAsset) => {
    const optionsLabel = `Opções da imagem ${image.filename}`;
    return (
      <Popover
        align="end"
        ariaLabel={optionsLabel}
        trigger={(props) => (
          <IconButton label={optionsLabel} size="sm" {...props}>
            <MoreHorizontal size={17} />
          </IconButton>
        )}
      >
        {(close) => (
          <Menu label={optionsLabel}>
            <MenuItem
              icon={<Images size={16} />}
              onSelect={() => {
                close();
                insert(image);
              }}
            >
              Inserir figura
            </MenuItem>
            {canWrite ? (
              <MenuItem
                icon={<Pencil size={16} />}
                onSelect={() => {
                  close();
                  openSettings(image, 'filename');
                }}
              >
                Renomear imagem
              </MenuItem>
            ) : null}
            {canWrite ? (
              <MenuItem
                icon={<Images size={16} />}
                onSelect={() => {
                  close();
                  openSettings(image, 'metadata');
                }}
              >
                Editar rótulo e legenda padrão
              </MenuItem>
            ) : null}
            {canWrite ? (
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
            ) : null}
          </Menu>
        )}
      </Popover>
    );
  };

  return (
    <>
      <div className="panel-toolbar">
        <PanelSearch label="Buscar imagens" value={query} onChange={setQuery} />
      </div>

      <div className="panel-toolbar panel-toolbar--compact">
        <PanelSelect label="Ordenar imagens" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        <div className="panel-view-toggle" role="group" aria-label="Modo de exibição">
          <IconButton
            label="Exibir em lista"
            size="sm"
            variant={mode === 'list' ? 'soft' : 'ghost'}
            aria-pressed={mode === 'list'}
            onClick={() => setView('list')}
          >
            <List size={16} />
          </IconButton>
          <IconButton
            label="Exibir em grade"
            size="sm"
            variant={mode === 'grid' ? 'soft' : 'ghost'}
            aria-pressed={mode === 'grid'}
            onClick={() => setView('grid')}
          >
            <LayoutGrid size={16} />
          </IconButton>
        </div>
        {canWrite ? (
          <IconButton
            label="Adicionar imagem"
            size="sm"
            variant="outline"
            onClick={() => fileRef.current?.click()}
          >
            <Plus size={17} />
          </IconButton>
        ) : null}
      </div>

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

      {uploads.length > 0 ? (
        <ul className="upload-list" aria-label="Enviando imagens">
          {uploads.map((task) => (
            <li key={task.id} className="upload-item">
              <span className="upload-item__name">
                {task.error ? <AlertCircle size={14} aria-hidden="true" /> : null}
                {task.name}
              </span>
              {task.error ? (
                <span className="upload-item__error">{task.error}</span>
              ) : (
                <span
                  className="upload-item__progress"
                  role="progressbar"
                  aria-label={`Enviando ${task.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(task.progress * 100)}
                >
                  <span
                    className="upload-item__fill"
                    style={{ width: `${Math.round(task.progress * 100)}%` }}
                  />
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <div
        className={['images-scroll', draggingFile ? 'images-scroll--drop' : ''].filter(Boolean).join(' ')}
        onDragOver={(event) => {
          if (!canWrite) return;
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            setDraggingFile(true);
          }
        }}
        onDragLeave={(event) => {
          if (event.currentTarget === event.target) setDraggingFile(false);
        }}
        onDrop={(event) => {
          if (!canWrite) return;
          if (event.dataTransfer.files.length > 0) {
            event.preventDefault();
            setDraggingFile(false);
            void uploadFiles(Array.from(event.dataTransfer.files));
          }
        }}
      >
        {images.length === 0 ? (
          canWrite ? (
            <button type="button" className="sidebar-dropzone" onClick={() => fileRef.current?.click()}>
              <Upload size={20} aria-hidden="true" />
              <span>Envie ou arraste imagens aqui</span>
            </button>
          ) : (
            <p className="panel-empty">Nenhuma imagem no projeto.</p>
          )
        ) : visible.length === 0 ? (
          <p className="panel-empty">Nenhuma imagem encontrada.</p>
        ) : mode === 'grid' ? (
          <ul className="image-grid" aria-label="Imagens do projeto">
            {visible.map((image) => {
              const count = usage.get(image.id) ?? 0;
              return (
                <li key={image.id} className="image-card">
                  <button
                    type="button"
                    className="image-card__button"
                    aria-label={`Inserir figura ${image.filename}`}
                    title={image.defaultCaption || image.filename}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'copy';
                      event.dataTransfer.setData('application/x-acadoc-image', image.id);
                    }}
                    onClick={() => insert(image)}
                  >
                    <img
                      className="image-card__thumb"
                      src={imageFileUrl(projectId, image.id)}
                      alt=""
                      loading="lazy"
                      draggable={false}
                    />
                  </button>
                  <div className="image-card__info">
                    <span className="image-card__name" title={image.filename}>
                      {image.filename}
                    </span>
                    <span
                      className={[
                        'image-usage',
                        count > 0 ? 'image-usage--used' : 'image-usage--unused',
                      ].join(' ')}
                    >
                      {usageLabel(count)}
                    </span>
                  </div>
                  {renderActions(image)}
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="panel-list" aria-label="Imagens do projeto">
            {visible.map((image) => {
              const count = usage.get(image.id) ?? 0;
              return (
                <li key={image.id} className="panel-item image-item">
                  <button
                    type="button"
                    className="panel-item__main"
                    aria-label={`Inserir figura ${image.filename}`}
                    title={image.defaultCaption || image.filename}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'copy';
                      event.dataTransfer.setData('application/x-acadoc-image', image.id);
                    }}
                    onClick={() => insert(image)}
                  >
                    <img
                      className="image-thumb"
                      src={imageFileUrl(projectId, image.id)}
                      alt=""
                      loading="lazy"
                      draggable={false}
                    />
                    <span className="image-item__body">
                      <span className="panel-item__label">{image.filename}</span>
                      <span
                        className={[
                          'image-usage',
                          count > 0 ? 'image-usage--used' : 'image-usage--unused',
                        ].join(' ')}
                      >
                        {usageLabel(count)}
                      </span>
                    </span>
                  </button>
                  {renderActions(image)}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {canWrite && images.length > 0 ? (
        <Button
          variant="ghost"
          size="sm"
          block
          iconLeft={<Upload size={15} />}
          onClick={() => fileRef.current?.click()}
          className="sidebar-upload-more"
        >
          Enviar imagem
        </Button>
      ) : null}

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
