import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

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

function versionFile(version: string): Plugin {
  return {
    name: 'acadoc-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ version })}\n` });
    },
  };
}

export default defineConfig(({ command }) => {
  const version = appVersion(command);
  return {
    plugins: [react(), versionFile(version)],
    define: { __APP_VERSION__: JSON.stringify(version) },
    server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
    test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], globals: false },
  } as never;
});
