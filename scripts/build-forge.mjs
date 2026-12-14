import { resolve } from 'node:path'
import { build } from 'esbuild'

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'src/bundle.js',
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  alias: { '@': resolve('src') },
  packages: 'external',
})
