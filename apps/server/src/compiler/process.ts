import { execFile } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface ExecOutcome {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnFailed: boolean;
}

export interface ExecOptions {
  cwd: string;
  timeoutMs: number;
  env?: NodeJS.ProcessEnv;
}

interface ExecError extends Error {
  code?: string | number;
  killed?: boolean;
  signal?: string;
  stdout?: string;
  stderr?: string;
}

export async function runProcess(
  binary: string,
  args: string[],
  options: ExecOptions,
): Promise<ExecOutcome> {
  try {
    const { stdout, stderr } = await execFileAsync(binary, args, {
      cwd: options.cwd,
      timeout: options.timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      encoding: 'utf8',
      env: options.env,
    });

    return {
      ok: true,
      stdout: String(stdout ?? ''),
      stderr: String(stderr ?? ''),
      timedOut: false,
      spawnFailed: false,
    };
  } catch (error) {
    const failure = error as ExecError;
    const code = failure.code;
    const signal = failure.signal;
    const spawnFailed = typeof code === 'string'
      && ['ENOENT', 'EACCES', 'ENOTDIR', 'EPERM'].includes(code);
    const timedOut = failure.killed === true || signal === 'SIGTERM' || signal === 'SIGKILL';

    return {
      ok: false,
      stdout: typeof failure.stdout === 'string' ? failure.stdout : '',
      stderr: typeof failure.stderr === 'string' ? failure.stderr : '',
      timedOut,
      spawnFailed,
    };
  }
}

export function combinedOutput(outcome: ExecOutcome): string {
  return `${outcome.stdout}\n${outcome.stderr}`.trim();
}

export function formatCommand(binary: string, args: string[]): string {
  return `\n$ ${[binary, ...args].map((part) => (/\s/.test(part) ? JSON.stringify(part) : part)).join(' ')}\n`;
}

export function formatOutcome(outcome: ExecOutcome): string {
  const parts: string[] = [];
  if (outcome.stdout.trim()) parts.push(outcome.stdout.trim());
  if (outcome.stderr.trim()) parts.push(outcome.stderr.trim());
  if (!outcome.ok) parts.push(`[falhou${outcome.timedOut ? ' por tempo limite' : ''}]`);
  return `${parts.join('\n')}\n`;
}

export async function exists(filename: string): Promise<boolean> {
  try {
    await stat(filename);
    return true;
  } catch {
    return false;
  }
}

export async function readTextIfExists(filename: string): Promise<string | undefined> {
  try {
    return await readFile(filename, 'utf8');
  } catch {
    return undefined;
  }
}
