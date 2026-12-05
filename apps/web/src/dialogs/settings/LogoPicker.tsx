import { useRef, useState } from 'react';
import './settings-extra.css';
import { ImageOff, ImagePlus, Trash2, Upload } from 'lucide-react';
import { errorMessage, imagePreviewUrl } from '../../api/client';
import { useImages, useUploadImage } from '../../api/hooks';
import { Button, useToast } from '../../ui';
import { t } from '@editmytex/shared';

export interface LogoPickerProps {
  projectId: string;
  /** Imagem do projeto usada como logotipo (null = sem logotipo). */
  value: string | null;
  onChange: (imageId: string | null) => void;
}

const ACCEPT = 'image/png,image/jpeg,image/svg+xml,application/pdf';

/**
 * Logotipo da instituição, impresso no topo da capa. Usa as imagens do projeto
 * (as mesmas do painel Recursos) e permite enviar uma nova sem sair do diálogo.
 */
export function LogoPicker({ projectId, value, onChange }: LogoPickerProps) {
  const toast = useToast();
  const images = useImages(projectId);
  const upload = useUploadImage(projectId);
  const [choosing, setChoosing] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  const list = images.data ?? [];
  const selected = value ? list.find((image) => image.id === value) ?? null : null;
  const missing = Boolean(value) && images.isSuccess && !selected;

  const choose = (imageId: string) => {
    onChange(imageId);
    setChoosing(false);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const image = await upload.mutateAsync(file);
      choose(image.id);
    } catch (error) {
      toast.push(errorMessage(error, t('Não foi possível enviar a imagem.')), 'error');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <section className="logo-picker" aria-labelledby="logo-picker-title">
      <div className="logo-picker__header">
        <div>
          <p className="field__label" id="logo-picker-title">
            {t('Logotipo da instituição')}
          </p>
          <p className="field__hint">{t('Aparece no topo da capa.')}</p>
        </div>
      </div>

      <div className="logo-picker__current">
        <div className="logo-picker__preview" aria-live="polite">
          {selected ? (
            <img src={imagePreviewUrl(projectId, selected.id)} alt={t('Logotipo: {filename}', { filename: selected.filename })} />
          ) : missing ? (
            <span className="logo-picker__empty">
              <ImageOff size={18} aria-hidden="true" /> {t('Imagem não encontrada')}
            </span>
          ) : (
            <span className="logo-picker__empty">{t('Sem logotipo')}</span>
          )}
        </div>
        <div className="logo-picker__actions">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={choosing}
            onClick={() => setChoosing((current) => !current)}
          >
            <ImagePlus size={15} aria-hidden="true" />
            {t('Escolher imagem')}
          </Button>
          {value ? (
            <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
              <Trash2 size={15} aria-hidden="true" />
              {t('Remover logotipo')}
            </Button>
          ) : null}
        </div>
      </div>

      {choosing ? (
        <div className="logo-picker__chooser">
          {list.length > 0 ? (
            <div className="logo-picker__grid" role="listbox" aria-label={t('Imagens do projeto para o logotipo')}>
              {list.map((image) => (
                <button
                  key={image.id}
                  type="button"
                  role="option"
                  aria-selected={image.id === value}
                  className={['logo-picker__option', image.id === value ? 'logo-picker__option--selected' : '']
                    .filter(Boolean)
                    .join(' ')}
                  title={image.filename}
                  onClick={() => choose(image.id)}
                >
                  <img src={imagePreviewUrl(projectId, image.id)} alt="" />
                  <span>{image.filename}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="field__hint">{t('O projeto ainda não tem imagens. Envie o logotipo abaixo.')}</p>
          )}
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT}
            hidden
            aria-label={t('Arquivo do logotipo')}
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button
            variant="ghost"
            size="sm"
            loading={upload.isPending}
            onClick={() => fileInput.current?.click()}
          >
            <Upload size={15} aria-hidden="true" />
            {t('Enviar imagem')}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
