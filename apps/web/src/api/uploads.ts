/**
 * Envio de imagens com progresso.
 *
 * O cliente HTTP padrão usa `fetch`, que não informa progresso de upload; aqui
 * uma requisição XMLHttpRequest reporta os bytes enviados para a barra do
 * painel de imagens.
 */
import type { ImageAsset } from '@editmytex/shared';
import { ApiError } from './client';
import { t } from '@editmytex/shared';

const encode = encodeURIComponent;

export interface UploadHandlers {
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}

/** Envia uma imagem e devolve o recurso criado. */
export function uploadImageWithProgress(
  projectId: string,
  file: File,
  handlers: UploadHandlers = {},
): Promise<ImageAsset> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api/projects/${encode(projectId)}/images`);
    request.withCredentials = true;
    request.responseType = 'json';

    if (handlers.signal) {
      if (handlers.signal.aborted) {
        reject(new ApiError(0, 'aborted', t('Envio cancelado.')));
        return;
      }
      handlers.signal.addEventListener('abort', () => request.abort(), { once: true });
    }

    request.upload.addEventListener('progress', (event) => {
      if (!event.lengthComputable || event.total === 0) return;
      handlers.onProgress?.(event.loaded / event.total);
    });

    request.addEventListener('load', () => {
      const body = request.response as
        | { image?: ImageAsset; message?: string; error?: string }
        | null;
      if (request.status >= 200 && request.status < 300 && body?.image) {
        handlers.onProgress?.(1);
        resolve(body.image);
        return;
      }
      reject(
        new ApiError(
          request.status,
          body?.error ?? 'upload_failed',
          body?.message?.trim() || t('Não foi possível enviar a imagem.'),
        ),
      );
    });

    request.addEventListener('error', () => {
      reject(
        new ApiError(
          0,
          'network_error',
          t('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'),
        ),
      );
    });

    request.addEventListener('abort', () => {
      reject(new ApiError(0, 'aborted', t('Envio cancelado.')));
    });

    const form = new FormData();
    form.append('file', file);
    request.send(form);
  });
}
