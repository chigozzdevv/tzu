import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

const files = []
async function inspect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.taste-skill', 'public'].includes(entry.name)) continue
    const p = path.join(dir, entry.name)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+){0,2}(?:\.[a-z0-9]+)*$/.test(entry.name))
      throw Error('Use kebab-case with at most two hyphens in ' + p)
    if (entry.isDirectory()) await inspect(p)
    else if (/\.[cm]?[jt]sx?$/.test(p)) {
      const content = await readFile(p, 'utf8')
      if (/(?:\bfrom|\bimport\s*\(?)\s*['"]\./.test(content)) throw Error('Use @/ imports in ' + p)
      if (
        p.startsWith('src/engine/') &&
        /(?:@forge\/|@\/(?!engine\/)|node:|\bfetch\()/.test(content)
      )
        throw Error('Keep engine dependencies pure in ' + p)
      if (
        p.startsWith('src/forecast/') &&
        /@forge\/|@\/(?!engine\/|forecast\/)|node:|\bfetch\(/.test(content)
      )
        throw Error('Keep the forecasting model pure in ' + p)
      files.push(p)
    }
  }
}
for (const dir of ['src', 'site', 'tests', 'scripts']) await inspect(dir)
console.log('Checked import boundaries and filenames for ' + files.length + ' source files.')
