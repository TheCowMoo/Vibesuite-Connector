import { defineConfig, devices } from '@playwright/test';

/**
 * Two kinds of browser test:
 *
 * - panel: the real panel files with every /api call mocked in the browser. Fast, needs nothing but
 *   Node, and runs on any machine. This is where UI behaviour is covered.
 * - stack: the real API server against a real Redis. Only runs with E2E_STACK=1 (CI starts a
 *   Redis service for it); it proves sign-in, roles and the wiring between panel and server.
 */
const stack = process.env.E2E_STACK === '1';
const STACK_PORT = Number(process.env.E2E_STACK_PORT || 3100);

export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'panel',
      testMatch: /panel\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4310' },
    },
    ...(stack
      ? [{
          name: 'stack',
          testMatch: /stack\.spec\.ts/,
          use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${STACK_PORT}` },
        }]
      : []),
  ],
  webServer: [
    {
      command: 'node static-server.mjs',
      port: 4310,
      reuseExistingServer: !process.env.CI,
    },
    ...(stack
      ? [{
          // Built server (npm run build in ../ first). Auth on, so roles are real.
          command: 'node ../dist/api/server.js',
          port: STACK_PORT,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
          env: {
            NODE_ENV: 'test',
            PORT: String(STACK_PORT),
            REDIS_URL: process.env.REDIS_URL || 'redis://127.0.0.1:6379/15',
            OAUTH_BASE_URL: `http://localhost:${STACK_PORT}`,
            GOOGLE_WEBHOOK_URL: `http://localhost:${STACK_PORT}/webhooks/google`,
            AUTH_ENABLED: 'true',
            AUTH_ALLOW_FIRST_RUN_SETUP: 'true',
            CREDENTIALS_ENCRYPTION_KEY: 'e2e-only-key-0123456789abcdef0123456789abcdef',
            METRICS_PORT: '0',
            LOG_LEVEL: 'warn',
          },
        }]
      : []),
  ],
});
