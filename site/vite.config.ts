import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, runnerImport } from 'vite'

const alias = {
  '@/site': fileURLToPath(new URL('./src', import.meta.url)),
  '@': fileURLToPath(new URL('../src', import.meta.url)),
}
const statsPath = fileURLToPath(new URL('./src/renewal-stats.ts', import.meta.url))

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
      name: 'precompute-renewal',
      apply: 'build',
      async load(id) {
        if (id !== statsPath) return
        const { module, dependencies } = await runnerImport<typeof import('@/site/renewal-stats')>(
          id,
          { resolve: { alias } },
        )
        for (const file of dependencies) this.addWatchFile(file)
        return `export const stats = ${JSON.stringify(module.stats)}`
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
            this.error(
              'The fictional public demo cannot include protected application code: ' + path,
            )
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
