import { randomUUID } from 'node:crypto'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { validate } from '@forge/manifest'
import { parse, stringify } from 'yaml'
import { z } from 'zod'

// Validate unregistered checkouts with a disposable manifest.
const source = parse(await readFile('manifest.yml', 'utf8'))
// @forge/manifest 13.10 predates app.rovo. Validate its published schema here,
// then pass every other field to the offline validator. Forge lint uses the full file.
if (source.modules['rovo:mcp'] || source.modules['rovo:skill'] || source.app.rovo) {
  z.strictObject({
    tag: z.string().trim().min(1).max(8),
    description: z.string().trim().min(1).max(100),
    keywords: z
      .array(z.string().trim().min(1))
      .min(1)
      .refine((words) => words.join('').length <= 50),
  }).parse(source.app.rovo)
  delete source.app.rovo
}
const actions = source.modules.action
const tools = source.modules['rovo:mcp']?.[0]?.tools
const expected = ['tzu_read', 'tzu_context', 'tzu_simulate', 'tzu_optimize', 'tzu_report']
const native = source.modules['rovo:agent']?.[0]?.actions
if (
  source.modules['rovo:mcp']?.length !== 1 ||
  source.modules['rovo:agent']?.length !== 1 ||
  actions.length !== expected.length ||
  [tools, native].some(
    (keys) => keys?.length !== expected.length || expected.some((key) => !keys.includes(key)),
  ) ||
  expected.some((key) => {
    const action = actions.find((a) => a.key === key)
    return (
      action?.actionVerb !== (['tzu_report', 'tzu_read'].includes(key) ? 'CREATE' : 'GET') ||
      action.inputs?.result_url?.required !== (key !== 'tzu_read') ||
      (key === 'tzu_read' &&
        ['contract_text', 'file_name', 'confluence_url', 'operation_id', 'confirmed'].some(
          (field) => action.inputs?.[field]?.required !== false,
        ))
    )
  })
)
  throw Error(
    'Rovo and MCP must share five Tzu actions. Only tzu_read and tzu_report can create records.',
  )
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
