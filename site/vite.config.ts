import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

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
      name: 'isolate-public-demo',
      generateBundle() {
        for (const path of this.getModuleIds()) {
          const id = path.replaceAll('\\', '/')
          if (
            id.includes('/@forge/') ||
            /\/src\/(app|web|storage|server|integrations|privacy|results|jobs|evidence)\//.test(id)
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
      },
    },
  },
  resolve: {
    alias: {
      '@/site': fileURLToPath(new URL('./src', import.meta.url)),
      '@': fileURLToPath(new URL('../src', import.meta.url)),
    },
  },
})
