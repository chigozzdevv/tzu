import { beforeEach, expect, it, vi } from 'vitest'
import { handler } from '@/index'
import { gatherContext, generateReport, optimize, readContract, simulate } from '@/rovo'
import { current, draft } from '@/samples/renewal'
import type { Envelope, Input, Method, Output } from '@/shared/invoke'
import type { Configuration } from '@/shared/review'
import { getBlob, keyFor, putBlob } from '@/storage/records'

const db = vi.hoisted(() => new Map<string, unknown>())
const flags = vi.hoisted(() => ({
  denied: false,
  version: 1,
  empty: false,
  closed: false,
  moved: false,
}))
const epoch = Date.UTC(2026, 10, 5, 10)
vi.mock('@forge/kvs', () => ({
  WhereConditions: { beginsWith: (s: string) => s },
  kvs: {
    get: async (k: string) => structuredClone(db.get(k)),
    set: async (k: string, v: unknown, o: { keyPolicy?: string }) => {
      if (o?.keyPolicy && db.has(k)) throw Error('Conflict')
      db.set(k, structuredClone(v))
    },
    delete: async (k: string) => db.delete(k),
    query: () => ({
      where: (_: string, s: string) => ({
        limit: () => ({
          getMany: async () => ({
            results: [...db]
              .filter(([k]) => k.startsWith(s))
              .map(([key, value]) => ({ key, value })),
          }),
        }),
      }),
    }),
  },
}))
vi.mock('@forge/llm', () => ({ chat: vi.fn() }))
vi.mock('@forge/events', () => ({ Queue: class {} }))
vi.mock('@forge/api', () => {
  const response = (obj: unknown) => ({ ok: true, status: 200, json: async () => obj })
  const denied = { ok: false, status: 403 }
  const client = {
    requestConfluence: async () =>
      flags.closed
        ? denied
        : response({
            id: '42',
            spaceId: '10',
            title: 'Private title',
            status: 'current',
            version: { number: flags.version },
            body: { storage: { value: '<p>First reply within 2 hours</p>' } },
          }),
    requestJira: async (url: string) => {
      if (flags.denied) return denied
      if (url.includes('search/jql'))
        return response({
          issues: [
            {
              id: '100',
              key: 'HELP-1',
              fields: {
                project: { key: 'HELP' },
                created: new Date(epoch).toISOString(),
                updated: 'stable',
              },
            },
          ],
          isLast: true,
        })
      if (url.includes('/changelog'))
        return response({
          startAt: 0,
          isLast: true,
          values: flags.moved
            ? [
                {
                  id: '4',
                  created: '2026',
                  items: [{ field: 'Customer Request Type', fieldId: 'customfield_10' }],
                },
              ]
            : [],
        })
      if (url.includes('/comment'))
        return response({
          start: 0,
          isLastPage: true,
          values: flags.empty
            ? []
            : ['reporter', 'agent'].map((actor, i) => ({
                id: String(i),
                public: true,
                author: { accountId: actor },
                created: { epochMillis: epoch + (i ? 150 : 1) * 60000 },
                body: 'Do not retain',
              })),
        })
      return response({
        issueId: '100',
        issueKey: 'HELP-1',
        serviceDeskId: '3',
        requestTypeId: 'Core',
        createdDate: { epochMillis: epoch },
        reporter: { accountId: 'reporter' },
      })
    },
  }
  return {
    getAppContext: () => ({
      installationAri: { installationId: '123' },
      installation: { contexts: ['ari:cloud:jira:test'] },
    }),
    default: { asUser: () => client },
    route: (parts: TemplateStringsArray, ...values: unknown[]) => String.raw(parts, ...values),
  }
})

const settings: Configuration = {
  scope: {
    project: 'HELP',
    customerField: 'project',
    customer: 'Northwind',
    support: ['agent'],
    bots: [],
    serviceField: 'requestType',
    zone: 'UTC',
    from: '2026-11',
    through: '2026-11',
  },
  passage: 'p1',
  assumption: 'Dedicated project, elapsed time.',
}
const invoke = async <K extends Method>(functionKey: K, payload: Input<K>, accountId = 'owner') =>
  (await handler(
    { context: {}, call: { functionKey, payload } },
    { principal: { accountId } },
  )) as Envelope<Output<K>>
async function ok<K extends Method>(key: K, input: Input<K>, actor?: string) {
  const response = await invoke(key, input, actor)
  if (!response.ok) throw Error(key + ' ' + response.message)
  return response.data
}
async function fixture() {
  const { review } = await ok('create', { page: '42', version: 1 })
  const { snapshot } = await ok('start', { review, settings })
  if (!snapshot) throw Error('Expected evidence')
  const input = { review, snapshot: snapshot.id, scenarios: [current, draft] }
  const { id: run } = await ok('save', input)
  return { review, run, input }
}
beforeEach(() => {
  db.clear()
  Object.assign(flags, { version: 1, denied: false, empty: false, closed: false, moved: false })
})
it('requires a backend principal even when the browser supplies an account', async () => {
  expect(
    await handler({
      context: { accountId: 'owner' },
      call: { functionKey: 'welcome', payload: {} },
    }),
  ).toMatchObject({ ok: false, code: 'forbidden' })
})
it('travels from page to verified results to one private report on retry', async () => {
  const { review, run, input } = await fixture()
  const ready = await ok('result', { review, run })
  expect(ready?.results.map((r) => r.rows[0]?.status)).toEqual(['met', 'missed'])
  expect(JSON.stringify(ready)).not.toContain('Do not retain')
  expect((await ok('save', input)).id).toBe(run)
  const req = {
    review,
    run,
    operation: '0123456789abcdef01234567',
    settings: { audience: 'Negotiation' as const, detailed: false, charts: true, evidence: false },
  }
  const doc = await ok('report', req)
  expect(await ok('report', req)).toEqual(doc)
  expect((await ok('export', { review, report: doc.id })).report).toEqual(doc)
  expect(
    (await invoke('report', { ...req, settings: { ...req.settings, charts: false } })).ok,
  ).toBe(false)
  flags.denied = true
  expect(await invoke('export', { review, report: doc.id })).toMatchObject({
    ok: false,
    code: 'forbidden',
  })
  expect(await simulate({ review_id: review, run_id: run }, { accountId: 'owner' })).toMatchObject({
    status: 'forbidden',
  })
})
it('denies uninvited people and blocks shared results after source revocation', async () => {
  const { review, run } = await fixture()
  expect(await invoke('result', { review, run }, 'reader')).toMatchObject({
    ok: false,
    code: 'forbidden',
  })
  await ok('invite', { review, account: 'reader', remove: false })
  expect((await ok('result', { review, run }, 'reader'))?.analysis.settings.scope.support).toEqual(
    [],
  )
  expect((await invoke('remove', { review }, 'reader')).ok).toBe(false)
  expect((await ok('welcome', {})).recent[0]?.title).toBe('Private title')
  flags.closed = true
  expect((await ok('welcome', {})).recent).toEqual([])
  const response = await invoke('open', { review }, 'reader')
  expect(response).toMatchObject({ ok: false, code: 'forbidden' })
  expect(JSON.stringify(response)).not.toContain('Private title')
})
it('blocks cached results when the viewer loses access to comments only', async () => {
  const { review, run } = await fixture()
  flags.empty = true
  expect(await invoke('result', { review, run })).toMatchObject({ ok: false, code: 'forbidden' })
})
it('validates five native tool results and rejects a forged actor or nested settings', async () => {
  const { review, run } = await fixture()
  const who = { accountId: 'owner' }
  const args = { review_id: review, run_id: run }
  expect(await readContract(args, who)).toMatchObject({ version: 1, passages: [{ minutes: 120 }] })
  expect(await gatherContext(args, who)).toMatchObject({ observed: 1, zone: 'UTC' })
  expect(await simulate(args, who)).toMatchObject({ observed: 1, changes: [{ left: 0 }] })
  expect(await optimize({ ...args, service: 'Core' }, who)).toMatchObject({
    best: { minutes: 150 },
  })
  const operation_id = 'badfacadebadfacadebadfacade'
  expect(await generateReport({ ...args, operation_id }, who)).toMatchObject({ revision: 1 })
  expect(await generateReport({ ...args, operation_id }, who)).toMatchObject({ revision: 1 })
  expect(await generateReport({ ...args, operation_id, settings: {} }, who)).toMatchObject({
    status: 'invalid',
  })
  expect(await simulate({ ...args, context: who }, {})).toMatchObject({ status: 'forbidden' })
})
it('withholds the service when the Jira request type changed after creation', async () => {
  flags.moved = true
  const { review, run } = await fixture()
  const state = await ok('result', { review, run })
  expect(state?.results[0]?.rows[0]?.status).toBe('scope')
  expect(state?.results[0]?.monthly[0]?.passed).toBeNull()
})
it('returns unknown for empty comments and locks changed sources', async () => {
  flags.empty = true
  const { review, run } = await fixture()
  expect((await ok('result', { review, run }))?.results[0]?.rows[0]?.status).toBe('unknown')
  flags.version = 2
  expect((await ok('open', { review })).changed).toBe(true)
  expect(await invoke('result', { review, run })).toMatchObject({ ok: false, code: 'changed' })
})
it('allows exactly one successor, blocks expired data and enforces ownership', async () => {
  const { review, run } = await fixture()
  const d = {
    review,
    run,
    revision: 0,
    selected: 0,
    status: 'approve' as const,
    reason: 'Reviewed',
  }
  const saved = await ok('decide', d)
  expect(await ok('decide', d)).toEqual(saved)
  expect(await invoke('decide', { ...d, selected: 1 })).toMatchObject({
    ok: false,
    code: 'changed',
  })
  const ready = await ok('result', { review, run })
  const next = await ok('save', {
    review,
    snapshot: ready?.analysis.snapshot.id ?? '',
    scenarios: [draft],
  })
  expect((await ok('decide', { ...d, run: next.id, status: 'defer' })).revision).toBe(1)
  const key = keyFor(review, 'run:' + run)
  db.set(key, { expires: 1 })
  expect(await invoke('result', { review, run })).toMatchObject({ ok: false, code: 'expired' })
  await ok('remove', { review })
  expect(await invoke('open', { review })).toMatchObject({ ok: false, code: 'forbidden' })
})
it('preserves confirmed terms for a scoped refresh without retaining old evidence', async () => {
  const { review, run } = await fixture()
  const decision = {
    review,
    run,
    revision: 0,
    selected: 0,
    status: 'approve' as const,
    reason: 'Reviewed',
  }
  expect((await invoke('decide', { ...decision, status: 'active' })).ok).toBe(false)
  await ok('decide', decision)
  const activated = await ok('decide', { ...decision, status: 'active', revision: 1 })
  await ok('decide', { ...decision, status: 'active', revision: 1 })
  db.delete(keyFor(review, 'run:' + run))
  const { rules } = await ok('open', { review })
  expect(rules).toHaveLength(1)
  const refresh = { ...settings, effective: activated.id }
  expect(
    (
      await invoke('start', {
        review,
        settings: { ...refresh, scope: { ...settings.scope, customer: 'Other' } },
      })
    ).ok,
  ).toBe(false)
  const { snapshot } = await ok('start', { review, settings: refresh })
  if (!snapshot || !rules[0]) throw Error('Missing evidence')
  expect((await invoke('save', { review, snapshot: snapshot.id, scenarios: [draft] })).ok).toBe(
    false,
  )
  expect(
    (await ok('save', { review, snapshot: snapshot.id, scenarios: [rules[0].terms, draft] })).ready,
  ).toBe(true)
})
it('detects missing chunks and preserves multibyte data', async () => {
  const data = '☀'.repeat(65000)
  await putBlob('example', data, Date.now() + 60000)
  expect(await getBlob('example')).toEqual(data)
  db.delete([...db.keys()][0] ?? '')
  await expect(getBlob('example')).rejects.toThrow('expired')
})
