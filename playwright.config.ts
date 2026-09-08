import { defineConfig } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 30000 },
  use: {
    actionTimeout: 20000,
    baseURL: 'http://127.0.0.1:4318',
    channel: 'msedge',
    viewport: { width: 1440, height: 1000 },
    screenshot: 'only-on-failure',
    trace: process.env.ASTRA_TRACE ? 'retain-on-failure' : 'off',
  },
  webServer: {
    command: 'node tests/browser/server.mjs',
    url: 'http://127.0.0.1:4318/api/health',
    timeout: 180000,
    reuseExistingServer: false,
    env: { PORT: '4318', ASTRA_DATA_DIR: path.resolve('data', `browser-check-${Date.now()}`) },
  },
});
