import { defineConfig, devices } from '@playwright/test';
import { E2E_API_PORT, E2E_DATABASE_URL, E2E_TTL_SECONDS, E2E_WEB_PORT } from './e2e/env';

/**
 * End-to-end tests run the real stack (API + worker + web) against a separate database
 * (fena_e2e) on separate ports, so they never interfere with a running dev environment.
 * Prerequisite: `docker compose up -d db`.
 */
const apiUrl = `http://localhost:${E2E_API_PORT}`;
const webUrl = `http://localhost:${E2E_WEB_PORT}`;

const backendEnv = {
  DATABASE_URL: E2E_DATABASE_URL,
  PORT: String(E2E_API_PORT),
  ORDER_PAYMENT_TTL_SECONDS: String(E2E_TTL_SECONDS),
  EMAIL_FAILURE_RATE: '0',
  LOG_LEVEL: 'warn',
};

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  // Tests share one seeded database (stock, single-use coupons), so they run one at a time.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: webUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      // API and worker in one command: the worker has no HTTP port to wait for.
      command: 'npx concurrently -k -n api,worker "tsx backend/src/api/server.ts" "tsx backend/src/worker/index.ts"',
      url: `${apiUrl}/api/health`,
      env: backendEnv,
      reuseExistingServer: false,
      timeout: 60_000,
      // Server logs go to stdout (pino); without this a crash on CI shows only "exit code 1".
      stdout: 'pipe',
    },
    {
      command: 'npm run dev -w frontend',
      url: webUrl,
      env: { WEB_PORT: String(E2E_WEB_PORT), API_URL: apiUrl },
      reuseExistingServer: false,
      stdout: 'pipe',
    },
  ],
});
