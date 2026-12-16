import { randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { build } from 'esbuild'
import { parse, stringify } from 'yaml'
import { z } from 'zod'

async function bundle(entry, output) {
  const result = await build({
    entryPoints: [entry],
    outfile: output,
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    alias: { '@': resolve('src') },
    packages: 'external',
    metafile: true,
  })
  return Object.values(result.metafile.outputs).flatMap((file) => file.exports)
}

async function marketplace() {
  const manifest = parse(await readFile('manifest.yml', 'utf8'))
  if (manifest.app.licensing) throw Error('Keep licensing out of the shared installation.')
  const check = process.argv.includes('--check')
  const id = check ? randomUUID() : z.uuid().parse(process.env.TZU_MARKETPLACE_ID)
  const ari = 'ari:cloud:ecosystem::app/' + id
  if (ari.toLowerCase() === manifest.app.id?.toLowerCase())
    throw Error('Marketplace requires a separate registration. Refusing the judge app ID.')
  manifest.app.id = ari
  manifest.app.licensing = { enabled: true }

  // Build in a fresh folder. Never write a licensed bundle under the judge manifest.
  const root = '.tzu/marketplace'
  await mkdir(root, { recursive: true })
  const folder = await mkdtemp(join(root, check ? 'check-' : 'release-'))
  const names = await bundle('src/marketplace.ts', join(folder, 'src/bundle.js'))
  for (const fn of manifest.modules.function) {
    if (!names.some((key) => fn.handler === 'bundle.' + key))
      throw Error('Missing licensed handler for ' + fn.key)
  }
  for (const path of ['src/app', 'src/brand', 'resources/rovo', 'static/workspace'])
    await cp(path, join(folder, path), { recursive: true })
  const { version, dependencies, engines } = JSON.parse(await readFile('package.json', 'utf8'))
  await writeFile(
    join(folder, 'package.json'),
    JSON.stringify({ name: 'tzu', version, dependencies, engines, private: true }, null, 2),
  )
  await writeFile(join(folder, 'manifest.yml'), stringify(manifest))
  console.log('Licensed ' + (check ? 'offline check' : 'release') + ' in ' + folder)
}

if (process.argv.includes('--marketplace')) await marketplace()
else await bundle('src/index.ts', 'src/bundle.js')
