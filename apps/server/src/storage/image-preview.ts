/**
 * Pré-visualização de imagens para o navegador.
 *
 * O navegador não exibe PDF dentro de `<img>`: uma figura enviada em PDF ficava
 * invisível no editor, embora aparecesse normalmente no PDF compilado. Para a
 * exibição, a primeira página do PDF é rasterizada em PNG com o `pdftoppm`
 * (poppler-utils, presente na imagem Docker) e guardada em cache ao lado das
 * imagens do projeto. O arquivo original continua sendo o usado na compilação.
 */
import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

import { projectDataDir, type Config } from '../config.js';

const execFileAsync = promisify(execFile);

/** Resolução da pré-visualização: nítida na largura do editor sem pesar demais. */
const PREVIEW_DPI = '150';

/** Diretório das pré-visualizações geradas (cache descartável). */
export function projectPreviewsDir(config: Config, projectId: string): string {
  return path.join(projectDataDir(config, projectId), 'previews');
}

/** Tipos que o navegador não exibe em `<img>` e precisam de conversão. */
export function needsRasterPreview(mimeType: string): boolean {
  return mimeType === 'application/pdf';
}

/** Conversões em andamento, para não rasterizar o mesmo arquivo duas vezes. */
const pending = new Map<string, Promise<Buffer | null>>();

async function isFresh(previewPath: string, sourcePath: string): Promise<boolean> {
  try {
    const [preview, source] = await Promise.all([stat(previewPath), stat(sourcePath)]);
    return preview.size > 0 && preview.mtimeMs >= source.mtimeMs;
  } catch {
    return false;
  }
}

async function rasterizePdf(
  bin: string,
  sourcePath: string,
  previewPath: string,
): Promise<Buffer | null> {
  await mkdir(path.dirname(previewPath), { recursive: true });
  // pdftoppm grava "<prefixo>.png" com -singlefile; grava num nome temporário e
  // renomeia, para uma leitura simultânea nunca ver um PNG pela metade.
  const tempPrefix = `${previewPath}.${process.pid}.${Date.now()}`;
  try {
    await execFileAsync(
      bin,
      ['-png', '-r', PREVIEW_DPI, '-f', '1', '-l', '1', '-singlefile', sourcePath, tempPrefix],
      { timeout: 30_000 },
    );
    await rename(`${tempPrefix}.png`, previewPath);
    return await readFile(previewPath);
  } catch {
    await rm(`${tempPrefix}.png`, { force: true }).catch(() => undefined);
    return null;
  }
}

/**
 * PNG da primeira página do PDF, gerado na primeira visualização e reaproveitado
 * depois. Devolve `null` quando a ferramenta não existe ou a conversão falha.
 */
export async function pdfPreview(
  config: Config,
  projectId: string,
  imageId: string,
  sourcePath: string,
): Promise<Buffer | null> {
  const previewPath = path.join(projectPreviewsDir(config, projectId), `${imageId}.png`);
  if (await isFresh(previewPath, sourcePath)) {
    try {
      return await readFile(previewPath);
    } catch {
      // Removido entre a verificação e a leitura: gera de novo.
    }
  }

  const running = pending.get(previewPath);
  if (running) return running;

  const job = rasterizePdf(config.pdftoppmBin ?? 'pdftoppm', sourcePath, previewPath).finally(() => {
    pending.delete(previewPath);
  });
  pending.set(previewPath, job);
  return job;
}
