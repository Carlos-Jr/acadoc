/**
 * Preparação da imagem da figura para o modelo de visão.
 *
 * A API aceita JPEG, PNG, GIF e WebP. SVG e PDF são rasterizados em PNG com
 * ferramentas locais (quando disponíveis) e imagens acima de 8 MB não são
 * enviadas: nesses casos a legenda é gerada apenas com o texto ao redor.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { detectImageType } from '../storage/image-files.js';

const execFileAsync = promisify(execFile);

/** Limite de tamanho da imagem enviada ao modelo de visão (8 MB). */
export const VISION_MAX_BYTES = 8 * 1024 * 1024;

/** Formatos aceitos diretamente pela API OpenAI-compatível. */
export const VISION_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const;

export type VisionImageFailure = 'unsupported' | 'conversion_failed' | 'too_large';

export interface VisionImage {
  mimeType: string;
  data: Buffer;
}

export type VisionImageResult =
  | { ok: true; image: VisionImage }
  | { ok: false; reason: VisionImageFailure };

export interface PrepareVisionImageOptions {
  data: Buffer;
  mimeType: string;
  maxBytes?: number;
  /** Binários configuráveis (úteis em ambientes sem as ferramentas no PATH). */
  rsvgConvertBin?: string;
  pdftoppmBin?: string;
}

/** Converte os bytes da imagem em data URL base64 no formato OpenAI. */
export function visionDataUrl(image: VisionImage): string {
  return `data:${image.mimeType};base64,${image.data.toString('base64')}`;
}

function isAcceptedMime(mimeType: string): mimeType is (typeof VISION_MIME_TYPES)[number] {
  return (VISION_MIME_TYPES as readonly string[]).includes(mimeType);
}

async function runRsvgConvert(bin: string, input: string, output: string): Promise<void> {
  await execFileAsync(bin, ['--format=png', '--output', output, input], {
    timeout: 30_000,
    maxBuffer: VISION_MAX_BYTES,
  });
}

async function runPdftoppm(bin: string, input: string, prefix: string): Promise<void> {
  await execFileAsync(bin, ['-png', '-r', '110', '-singlefile', input, prefix], {
    timeout: 30_000,
    maxBuffer: VISION_MAX_BYTES,
  });
}

async function convertWithTempDir(
  extension: string,
  data: Buffer,
  convert: (inputPath: string, outputPath: string) => Promise<void>,
  outputName: string,
): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), 'editmytex-visao-'));
  try {
    const inputPath = path.join(dir, `entrada${extension}`);
    const outputPath = path.join(dir, outputName);
    await writeFile(inputPath, data);
    await convert(inputPath, outputPath);
    return await readFile(outputPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Converte SVG em PNG e PDF na primeira página em PNG (110 dpi).
 * Devolve `null` quando a ferramenta não existe ou a conversão falha.
 */
async function rasterize(
  data: Buffer,
  mimeType: string,
  options: PrepareVisionImageOptions,
): Promise<Buffer | null> {
  try {
    if (mimeType === 'image/svg+xml') {
      return await convertWithTempDir(
        '.svg',
        data,
        (input, output) =>
          runRsvgConvert(options.rsvgConvertBin ?? 'rsvg-convert', input, output),
        'saida.png',
      );
    }

    if (mimeType === 'application/pdf') {
      // pdftoppm gera "<prefixo>.png" com -singlefile.
      return await convertWithTempDir(
        '.pdf',
        data,
        (input, output) => {
          const prefix = output.replace(/\.png$/, '');
          return runPdftoppm(options.pdftoppmBin ?? 'pdftoppm', input, prefix);
        },
        'saida.png',
      );
    }
  } catch {
    // Ferramenta ausente ou falha de conversão: o chamador cai no só-texto.
    return null;
  }

  return null;
}

/**
 * Prepara os bytes de uma imagem do projeto para envio ao modelo de visão.
 * Nunca lança: qualquer falha vira um motivo para o fallback só-texto.
 */
export async function prepareVisionImage(
  options: PrepareVisionImageOptions,
): Promise<VisionImageResult> {
  const maxBytes = options.maxBytes ?? VISION_MAX_BYTES;
  let data = options.data;
  let mimeType = options.mimeType;

  if (!isAcceptedMime(mimeType)) {
    if (options.mimeType === 'image/svg+xml' || options.mimeType === 'application/pdf') {
      const converted = await rasterize(options.data, options.mimeType, options);
      if (converted === null) return { ok: false, reason: 'conversion_failed' };
      data = converted;
      mimeType = 'image/png';
    } else {
      // Arquivos antigos sem MIME confiável: tenta pelos magic bytes.
      const detected = detectImageType(options.data);
      if (!detected) return { ok: false, reason: 'unsupported' };
      if (detected.mimeType === 'image/svg+xml' || detected.mimeType === 'application/pdf') {
        const converted = await rasterize(options.data, detected.mimeType, options);
        if (converted === null) return { ok: false, reason: 'conversion_failed' };
        data = converted;
        mimeType = 'image/png';
      } else if (isAcceptedMime(detected.mimeType)) {
        mimeType = detected.mimeType;
      } else {
        return { ok: false, reason: 'unsupported' };
      }
    }
  }

  if (data.length > maxBytes) return { ok: false, reason: 'too_large' };

  return { ok: true, image: { mimeType, data } };
}
