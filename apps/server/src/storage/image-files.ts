import path from 'node:path';

import { projectImagesDir, type Config } from '../config.js';
import { slugify } from '../utils/slug.js';

export interface DetectedImageType {
  mimeType: string;
  extension: string;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PDF_SIGNATURE = Buffer.from('%PDF');

/**
 * Identifica o tipo real do arquivo pelos magic bytes.
 * SVG é texto XML e precisa conter a tag <svg.
 */
export function detectImageType(buffer: Buffer): DetectedImageType | null {
  if (buffer.length >= PNG_SIGNATURE.length && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return { mimeType: 'image/png', extension: '.png' };
  }
  if (
    buffer.length >= JPEG_SIGNATURE.length &&
    buffer.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)
  ) {
    return { mimeType: 'image/jpeg', extension: '.jpg' };
  }
  if (
    buffer.length >= PDF_SIGNATURE.length &&
    buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)
  ) {
    return { mimeType: 'application/pdf', extension: '.pdf' };
  }

  const head = buffer
    .subarray(0, 8192)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart();
  if (head.startsWith('<') && !head.includes('\u0000') && /<svg[\s>]/i.test(head)) {
    return { mimeType: 'image/svg+xml', extension: '.svg' };
  }

  return null;
}

/** Remove diretórios e caracteres de controle do nome enviado pelo cliente. */
export function sanitizeFilename(filename: string): string {
  const base = path
    .basename(filename.replace(/\\/g, '/'))
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (!base || base === '.' || base === '..') return 'arquivo';
  return base.slice(0, 255);
}

/** Nome sem extensão, usado como legenda padrão. */
export function captionFromFilename(filename: string): string {
  const parsed = path.parse(sanitizeFilename(filename));
  const base = parsed.name.trim();
  return base || 'Figura';
}

/** Rótulo padrão: fig-<slug do nome sem extensão>. */
export function labelFromFilename(filename: string): string {
  const parsed = path.parse(sanitizeFilename(filename));
  return `fig-${slugify(parsed.name)}`;
}

/** Caminho absoluto do arquivo de imagem no disco. */
export function imageFilePath(
  config: Config,
  projectId: string,
  storedName: string,
): string {
  return path.join(projectImagesDir(config, projectId), storedName);
}
