import { defineConfig } from '@playwright/test'

const port = Number(process.env.TZU_TEST_PORT ?? 3101)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Use a local test port between 1024 and 65535.')
const url = 'http://127.0.0.1:' + port
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: url,
    channel: process.env.TZU_CHROMIUM === 'bundled' ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  workers: 1,
  webServer: {
    command: 'npm run dev -w src/web -- --host 127.0.0.1 --port ' + port + ' --strictPort',
    url,
    reuseExistingServer: false,
  },
})
