import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import * as paid from '@/marketplace'

const mocked = vi.hoisted(() => ({
  context: vi.fn(),
  run: vi.fn(async () => 'called'),
}))
vi.mock('@forge/api', () => ({ getAppContext: mocked.context }))
vi.mock('@/index', () => ({
  handler: mocked.run,
  ingest: mocked.run,
  schedule: mocked.run,
  monitor: mocked.run,
  processReplay: mocked.run,
  privacy: mocked.run,
  readContract: mocked.run,
  gatherContext: mocked.run,
  simulate: mocked.run,
  optimize: mocked.run,
  generateReport: mocked.run,
  mcpScope: mocked.run,
  mcpCompare: mocked.run,
  mcpDeadlines: mocked.run,
}))

const manifest = parse(readFileSync('manifest.yml', 'utf8'))
const handlers: string[] = manifest.modules.function.map(({ handler }: { handler: string }) =>
  handler.replace('bundle.', ''),
)
const invoke = (name: string, functionKey = 'simulate') => {
  const functions = paid as unknown as Record<string, (payload: unknown) => Promise<unknown>>
  const run = functions[name]
  if (!run) throw Error('Missing commercial entry point for ' + name)
  return run({ call: { functionKey }, context: { license: { active: true } } })
}
beforeEach(() => {
  vi.clearAllMocks()
  mocked.context.mockReturnValue({})
})
it('keeps the judge registration unlicensed and covers every handler in the paid bundle', async () => {
  expect(manifest.app.licensing).toBeUndefined()
  expect(Object.keys(paid).sort()).toEqual([...handlers].sort())
  mocked.context.mockReturnValue({ license: { active: true, isEvaluation: true } })
  for (const name of handlers) expect(await invoke(name)).toBe('called')
})
it.each([undefined, { active: false }, { active: 'true' }, { isEvaluation: true }])(
  'blocks paid work without an active server entitlement %j even with a forged client license',
  async (license) => {
    mocked.context.mockReturnValue({ license })
    for (const name of handlers.filter((name) => name !== 'privacy')) {
      const response = await invoke(name)
      if (name === 'handler') expect(response).toMatchObject({ ok: false, code: 'forbidden' })
      else if (name === 'ingest') expect(response).toEqual({ outputKey: 'rejected' })
      else if (['monitor', 'schedule', 'processReplay'].includes(name))
        expect(response).toBeUndefined()
      else expect(response).toMatchObject({ status: 'forbidden' })
    }
    expect(mocked.run).not.toHaveBeenCalled()
  },
)
it('retains privacy cleanup and the standard access-controlled deletion path after expiry', async () => {
  expect(await invoke('privacy')).toBe('called')
  for (const method of ['welcome', 'open', 'remove'])
    expect(await invoke('handler', method)).toBe('called')
  expect(await invoke('handler', 'create')).toMatchObject({ ok: false, code: 'forbidden' })
})
