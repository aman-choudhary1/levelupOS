import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (fs.existsSync('.env')) process.loadEnvFile('.env');

/**
 * Browser E2E against the production build served by the API (single origin),
 * using the isolated TEST database. Run: npm run build && npm run test:e2e
 */
const PORT = 4199;
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    acceptDownloads: true,
    ...(process.env.E2E_CHROMIUM_EXECUTABLE ? { launchOptions: { executablePath: process.env.E2E_CHROMIUM_EXECUTABLE } } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testIgnore: /mobile.spec.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: {
    command: 'node --env-file-if-exists=.env apps/api/dist/server.js',
    url: `http://localhost:${PORT}/api/v1/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      PORT: String(PORT),
      APP_ORIGIN: `http://localhost:${PORT}`,
      SERVE_WEB: 'true',
      NODE_ENV: 'production',
      COOKIE_SECURE: 'false',
      LOGIN_RATE_LIMIT: '50',
      AI_PROVIDER: 'none',
      AUTO_LOGIN: 'false',
      AUTO_BACKUP: 'false',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
    },
  },
});
