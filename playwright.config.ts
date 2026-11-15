import { defineConfig, devices } from '@playwright/test';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname);
const PORT = Number(process.env.E2E_PORT ?? 3200);
const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 3299);
const DATA = resolve(root, `e2e/.data-${PORT}`);
const tools = resolve(root, '.tools/bin');

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: `playwright-report-${PORT}` }]],
  outputDir: `test-results-${PORT}`,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1440, height: 900 },
    locale: 'pt-BR',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: `node e2e/support/mock-deepseek.mjs ${MOCK_PORT}`,
      url: `http://127.0.0.1:${MOCK_PORT}/__health`,
      reuseExistingServer: false,
    },
    {
      command:
        `rm -rf ${DATA} && (cd apps/web && node_modules/.bin/vite build --outDir dist-e2e-${PORT} --emptyOutDir >/dev/null) && ` +
        'cd apps/server && node_modules/.bin/tsx src/main.ts',
      url: `http://127.0.0.1:${PORT}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        PORT: String(PORT),
        DATA_DIR: DATA,
        ADMIN_USERNAME: 'admin',
        ADMIN_PASSWORD: 'Admin123!',
        WEB_DIST: resolve(root, `apps/web/dist-e2e-${PORT}`),
        PANDOC_BIN: resolve(tools, 'pandoc'),
        PDF_ENGINE: 'tectonic',
        TECTONIC_BIN: resolve(tools, 'tectonic'),
        DEEPSEEK_API_KEY: 'sk-teste-e2e-0000',
        DEEPSEEK_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
        DEEPSEEK_MODEL: 'deepseek-flash',
        DEEPSEEK_VISION_MODEL: 'deepseek-flash',
        ASSISTANT_RATE_PER_HOUR: '500',
      },
    },
  ],
});

export const MOCK_DEEPSEEK_URL = `http://127.0.0.1:${MOCK_PORT}`;
