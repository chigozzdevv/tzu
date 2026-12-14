import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:3101',
    channel: process.env.TZU_CHROMIUM === 'bundled' ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  workers: 1,
  webServer: {
    command: 'npm run dev -w src/web -- --host 127.0.0.1 --port 3101 --strictPort',
    url: 'http://127.0.0.1:3101',
    reuseExistingServer: false,
  },
})
