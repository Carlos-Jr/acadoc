import { execFile } from 'node:child_process';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { t, safeImageFilename, type ImageAsset } from '@editmytex/shared';
import type { CompileInput } from './types.js';

const execFileAsync = promisify(execFile);

export type PrepareImagesResult =
  | { ok: true; images: ImageAsset[] }
  | { ok: false; message: string };

const MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'application/pdf': 'pdf',
};

/**
 * Copia as imagens para `workDir/images` com nomes seguros e sem colisão.
 * SVGs são convertidos para PNG quando `rsvg-convert` está disponível.
 */
export async function prepareImages(
  images: CompileInput['images'],
  workDir: string,
): Promise<PrepareImagesResult> {
  const imagesDir = path.join(workDir, 'images');
  await mkdir(imagesDir, { recursive: true });

  const usedNames = new Set<string>();
  const prepared: ImageAsset[] = [];

  for (const image of images) {
    if (!(await isReadableFile(image.path))) {
      return {
        ok: false,
        message: t('Imagem não encontrada: "{filename}". Verifique se o arquivo ainda está disponível.', { filename: image.filename }),
      };
    }

    const svg = isSvg(image);
    const filename = uniqueFilename(targetFilename(image, svg), usedNames);
    const destination = path.resolve(imagesDir, filename);

    if (!isInside(imagesDir, destination)) {
      return {
        ok: false,
        message: t('O nome da imagem "{filename}" não é válido. Renomeie o arquivo e tente novamente.', { filename: image.filename }),
      };
    }

    if (svg) {
      const converted = await convertSvg(image, destination);
      if (!converted.ok) return converted;
      if (!(await isReadableFile(destination))) {
        return {
          ok: false,
          message: t('Não foi possível converter a imagem "{filename}" (SVG) para PNG. Converta-a para PNG ou JPG e envie novamente.', { filename: image.filename }),
        };
      }
    } else {
      try {
        await copyFile(image.path, destination);
      } catch {
        return {
          ok: false,
          message: t('Não foi possível copiar a imagem "{filename}". Tente enviá-la novamente.', { filename: image.filename }),
        };
      }
    }

    prepared.push({
      id: image.id,
      projectId: image.projectId,
      filename,
      mimeType: svg ? 'image/png' : image.mimeType,
      defaultLabel: image.defaultLabel,
      defaultCaption: image.defaultCaption,
      size: image.size,
      createdAt: image.createdAt,
    });
  }

  return { ok: true, images: prepared };
}

function isSvg(image: ImageAsset & { path: string }): boolean {
  return image.mimeType === 'image/svg+xml'
    || /\.svg$/i.test(image.filename)
    || /\.svg$/i.test(image.path);
}

function targetFilename(image: ImageAsset & { path: string }, svg: boolean): string {
  const sanitized = safeImageFilename(image.filename || path.basename(image.path));
  const extension = path.extname(sanitized);
  const withExtension = extension
    ? sanitized
    : `${sanitized}${MIME_EXTENSIONS[image.mimeType] ? `.${MIME_EXTENSIONS[image.mimeType]}` : ''}`;

  return svg ? `${withExtension.slice(0, withExtension.length - path.extname(withExtension).length)}.png` : withExtension;
}

function uniqueFilename(base: string, used: Set<string>): string {
  const extension = path.extname(base);
  const stem = extension ? base.slice(0, base.length - extension.length) : base;

  let candidate = base;
  let index = 1;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${stem}-${index}${extension}`;
    index += 1;
  }

  used.add(candidate.toLowerCase());
  return candidate;
}

function isInside(parent: string, child: string): boolean {
  const relative = path.relative(parent, child);
  return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
}

async function isReadableFile(filename: string): Promise<boolean> {
  try {
    const info = await stat(filename);
    return info.isFile();
  } catch {
    return false;
  }
}

async function convertSvg(
  image: ImageAsset & { path: string },
  destination: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    await execFileAsync('rsvg-convert', [image.path, '-o', destination], {
      timeout: 60_000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return { ok: true };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return {
        ok: false,
        message: t('A imagem "{filename}" está em SVG, que não é suportado diretamente. Converta-a para PNG ou JPG e envie novamente.', { filename: image.filename }),
      };
    }

    return {
      ok: false,
      message: t('Não foi possível converter a imagem "{filename}" (SVG) para PNG. Converta-a para PNG ou JPG e envie novamente.', { filename: image.filename }),
    };
  }
}
