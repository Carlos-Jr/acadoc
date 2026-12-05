import { useEffect, useMemo, useRef, useState } from 'react';
import type { ImageAsset } from '@editmytex/shared';
import { ImageOff, Search, Upload } from 'lucide-react';
import { imagePreviewUrl } from '../../api/client';
import { normalizeTerm } from './slashCommands';
import { useActiveOptionIntoView } from './useActiveOptionIntoView';
import { t } from '@editmytex/shared';

export interface ImagePickerProps {
  projectId: string;
  images: ImageAsset[];
  uploading?: boolean;
  onSelect: (image: ImageAsset) => void;
  onUpload: (file: File) => void;
  onClose?: () => void;
}

/** Escolha de uma imagem do projeto para inserir como figura. */
export function ImagePicker({
  projectId,
  images,
  uploading = false,
  onSelect,
  onUpload,
  onClose,
}: ImagePickerProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  useActiveOptionIntoView(listRef, selected);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const filtered = useMemo(() => {
    const term = normalizeTerm(query.trim());
    if (!term) return images;
    return images.filter((image) => normalizeTerm(image.filename).includes(term));
  }, [images, query]);

  useEffect(() => {
    if (selected > filtered.length - 1) setSelected(0);
  }, [filtered.length, selected]);

  const choose = (index: number) => {
    const image = filtered[index];
    if (image) onSelect(image);
  };

  return (
    <div className="selector">
      <div className="selector__header">
        <span>{t('Figura')}</span>
        <button
          type="button"
          className="selector__action"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
        >
          <Upload size={14} aria-hidden="true" />
          {uploading ? t('Enviando…') : t('Enviar imagem')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,application/pdf"
          className="visually-hidden"
          aria-label={t('Arquivo de imagem')}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) onUpload(file);
            event.target.value = '';
          }}
        />
      </div>

      <label className="selector__search">
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label={t('Buscar imagem do projeto')}
          placeholder={t('Buscar imagem do projeto')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelected(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setSelected((current) =>
                filtered.length === 0 ? 0 : (current + 1) % filtered.length,
              );
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setSelected((current) =>
                filtered.length === 0 ? 0 : (current - 1 + filtered.length) % filtered.length,
              );
            } else if (event.key === 'Enter') {
              event.preventDefault();
              choose(selected);
            } else if (event.key === 'Escape') {
              onClose?.();
            }
          }}
        />
      </label>

      {filtered.length === 0 ? (
        <p className="selector__empty">
          {images.length === 0
            ? t('Nenhuma imagem no projeto. Envie uma imagem do computador.')
            : t('Nenhuma imagem encontrada para “{query}”.', { query })}
        </p>
      ) : (
        <div className="selector__list selector__list--images" ref={listRef} role="listbox" aria-label={t('Imagens do projeto')}>
          {filtered.map((image, index) => (
            <button
              key={image.id}
              type="button"
              role="option"
              aria-selected={index === selected}
              className={[
                'selector__item',
                index === selected ? 'selector__item--active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onMouseEnter={() => setSelected(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              <span className="selector__thumb">
                <img src={imagePreviewUrl(projectId, image.id)} alt="" loading="lazy" />
              </span>
              <span className="selector__item-main">{image.filename}</span>
            </button>
          ))}
        </div>
      )}

      {images.length === 0 ? (
        <p className="selector__empty selector__empty--icon">
          <ImageOff size={16} aria-hidden="true" /> {t('Arraste uma imagem para dentro do texto para adicioná-la.')}
        </p>
      ) : null}

      <div className="selector__hint">
        <kbd>Enter</kbd> {t('inserir')} <span aria-hidden="true">·</span> <kbd>{t('Esc')}</kbd> {t('fechar')}
      </div>
    </div>
  );
}
