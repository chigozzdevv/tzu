import { randomUUID } from 'node:crypto'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { validate } from '@forge/manifest'
import { parse, stringify } from 'yaml'

// Schema/resource validation must also work in a checkout before forge register.
// A separate, throwaway file cannot supply an identity to deploy.
const source = parse(await readFile('manifest.yml', 'utf8'))
const unregistered = !source.app.id
const file = 'check-' + randomUUID() + '.local.yml'
if (unregistered) source.app.id = 'ari:cloud:ecosystem::app/' + randomUUID()
await writeFile(file, stringify(source), { flag: 'wx' })
try {
  const { errors } = await validate(false, file)
  if (errors.length) {
    console.error(errors)
    process.exitCode = 1
  } else
    console.log(
      'Offline manifest and resource checks passed.' +
        (unregistered ? ' Forge registration is still required.' : ''),
    )
} finally {
  await unlink(file)
}
