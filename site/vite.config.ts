import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, runnerImport } from 'vite'

const alias = {
  '@/site': fileURLToPath(new URL('./src', import.meta.url)),
  '@': fileURLToPath(new URL('../src', import.meta.url)),
}
const statsPath = fileURLToPath(new URL('./src/stats.ts', import.meta.url))
const { hosting } = JSON.parse(readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'))
const install = hosting.redirects.find((rule: { source: string }) => rule.source === '/install')
if (!install?.destination) throw new Error('Missing Tzu installation link in firebase.json')
const installUrl = new URL(install.destination).href.replaceAll('&', '&amp;')

const readStats = () =>
  runnerImport<typeof import('@/site/stats')>(statsPath, { resolve: { alias } })

export default defineConfig({
  server: {
    watch: {
      usePolling: process.platform === 'darwin',
      interval: 650,
      ignored: ['**/.taste-skill/**'],
    },
  },
  plugins: [
    react(),
    {
      name: 'site-navigation',
      transformIndexHtml: {
        order: 'pre',
        handler(html, { path }) {
          const slot = '<tzu-navigation></tzu-navigation>'
          if (!html.includes(slot)) return
          const home = path === '/' || path === '/index.html'
          const nav = readFileSync(new URL('./src/navigation.html', import.meta.url), 'utf8')
            .replace('{{content}}', home ? '#top' : '#content')
            .replace('{{logo}}', home ? '#top' : '/')
            .replaceAll('{{home}}', home ? '' : '/')
          return html.replace(slot, nav.trim()).replaceAll('{{install}}', installUrl)
        },
      },
    },
    {
      name: 'precompute-scenarios',
      apply: 'build',
      async load(id) {
        if (id !== statsPath) return
        const { module, dependencies } = await readStats()
        for (const file of dependencies) this.addWatchFile(file)
        return `export const stats = ${JSON.stringify(module.stats)}`
      },
    },
    {
      name: 'service-headline',
      async transformIndexHtml(html) {
        if (!html.includes('{{target}}')) return
        const { service } = (await readStats()).module.stats
        const values: Record<string, number> = {
          target: service.target,
          hours: service.hours,
          total: service.total,
          missed: service.missed,
          weekendMisses: service.weekendMisses,
        }
        return html.replace(/{{(\w+)}}/g, (_, key: string) => {
          if (values[key] === undefined) throw Error('Unknown homepage figure ' + key)
          return String(values[key])
        })
      },
    },
    {
      name: 'isolate-public-demo',
      generateBundle() {
        for (const path of this.getModuleIds()) {
          const id = path.replaceAll('\\', '/')
          if (
            id.includes('/@forge/') ||
            /\/src\/(app|web|storage|server|integrations|investigation|privacy|results|jobs|evidence)\//.test(
              id,
            )
          )
            this.error('The public sandbox cannot include protected application code: ' + path)
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        demo: fileURLToPath(new URL('./demo.html', import.meta.url)),
        setup: fileURLToPath(new URL('./setup/index.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy/index.html', import.meta.url)),
      },
    },
  },
  resolve: { alias },
})
