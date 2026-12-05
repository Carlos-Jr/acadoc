/**
 * Registro de uma compilação (build.log) para o usuário e o Assistente.
 *
 * O arquivo traz os comandos do Pandoc com os caminhos internos do servidor;
 * eles são encurtados antes de sair: o diretório do build vira `.` e o dos
 * modelos, `templates`.
 */
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** Tamanho máximo servido; acima disso fica só o final (onde está o erro). */
export const MAX_LOG_BYTES = 2 * 1024 * 1024;

export interface CompileLogOptions {
  templatesDir?: string;
  /** Limite de caracteres; o corte mantém o final do registro. */
  maxChars?: number;
}

export async function readCompileLog(
  logPath: string,
  options: CompileLogOptions = {},
): Promise<string | null> {
  let text: string;
  try {
    const info = await stat(logPath);
    const buffer = await readFile(logPath);
    text = buffer
      .subarray(Math.max(0, info.size - MAX_LOG_BYTES))
      .toString('utf8');
  } catch {
    return null;
  }
  return tidyCompileLog(text, path.dirname(logPath), options);
}

export function tidyCompileLog(
  text: string,
  buildDir: string,
  options: CompileLogOptions = {},
): string {
  let out = text.split(`${buildDir}${path.sep}`).join('').split(buildDir).join('.');
  if (options.templatesDir) {
    const templates = path.resolve(options.templatesDir);
    out = out.split(`${templates}${path.sep}`).join('templates/').split(templates).join('templates');
  }
  const max = options.maxChars;
  if (max !== undefined && out.length > max) {
    out = `[… início do registro omitido …]\n${out.slice(out.length - max)}`;
  }
  return out;
}
