import { defineConfig } from '@playwright/test'

const port = Number(process.env.TZU_TEST_PORT ?? 3101)
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw Error('Use a local test port between 1024 and 65535.')
function server(workspace: string, port: number) {
  // Exercise the published script order and precomputed examples in the public tour.
  const start =
    workspace === 'site'
      ? 'npm run build -w site && npm run preview -w site'
      : 'npm run dev -w ' + workspace
  return {
    command: start + ' -- --host 127.0.0.1 --port ' + port + ' --strictPort',
    url: 'http://127.0.0.1:' + port,
    reuseExistingServer: false,
  }
}
const workspace = server('src/web', port)
const site = server('site', port === 65535 ? port - 1 : port + 1)
const sandbox = '**/{marketplace,sandbox}.spec.ts'
export default defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.ts',
  use: {
    channel: process.env.TZU_CHROMIUM === 'bundled' ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  workers: 1,
  webServer: [workspace, site],
  projects: [
    { name: 'workspace', testIgnore: sandbox, use: { baseURL: workspace.url } },
    { name: 'site', testMatch: sandbox, use: { baseURL: site.url } },
  ],
})
