import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Informações exibidas na administração: número da versão, commit e data do build. */
interface BuildInfo {
  release: string;
  commit: string | null;
  builtAt: string | null;
}

function readJson(relativePath: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Commit do build: `APP_COMMIT`, o `build-info.json` gravado pela implantação
 * (a imagem Docker não recebe o `.git`) ou o `git` local.
 */
function buildCommit(): string | null {
  if (process.env.APP_COMMIT) return process.env.APP_COMMIT.slice(0, 12);
  const fromFile = readJson('../../build-info.json')?.commit;
  if (typeof fromFile === 'string' && fromFile.trim()) return fromFile.trim().slice(0, 12);
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

function buildInfo(command: string): BuildInfo {
  const release = readJson('./package.json')?.version;
  return {
    release: typeof release === 'string' ? release : '0.0.0',
    commit: command === 'build' ? buildCommit() : null,
    builtAt: command === 'build' ? new Date().toISOString() : null,
  };
}

/**
 * Versão do build. Vai embutida no JS (`__APP_VERSION__`) e no `version.json`;
 * o servidor a anuncia nas respostas da API e uma aba com versão antiga se
 * atualiza sozinha. Fora do build (dev e testes) vale `dev`, que nunca força
 * atualização.
 */
function appVersion(command: string): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  return command === 'build' ? `${Date.now().toString(36)}` : 'dev';
}

function versionFile(version: string, info: BuildInfo): Plugin {
  return {
    name: 'editmytex-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version, ...info })}\n` });
    },
  };
}

export default defineConfig(({ command }) => {
  const version = appVersion(command);
  const info = buildInfo(command);
  return {
    plugins: [react(), versionFile(version, info)],
    define: { __APP_VERSION__: JSON.stringify(version), __APP_BUILD__: JSON.stringify(info) },
    server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
    test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], globals: false },
  } as never;
});
