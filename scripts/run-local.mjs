import { resolve } from 'node:path'
import { build } from 'esbuild'

const entry = { forecast: 'src/cli/forecast.ts', operations: 'src/cli/operations.ts' }[
  process.argv[2]
]
if (!entry) throw Error('Choose a local command.')
const output = await build({
  entryPoints: [entry],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  alias: { '@': resolve('src') },
  write: false,
})
const { main } = await import(
  'data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].contents).toString('base64')
)
try {
  await main(process.argv.slice(3))
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Command failed.')
  process.exitCode = 1
}
