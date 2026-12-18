import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { kvs } from '@forge/kvs'
import { chat } from '@forge/llm'
import { beforeEach, expect, it, vi } from 'vitest'
import { adviceKey, validateMeasure } from '@/agent/analysis'
import { reserve } from '@/agent/budget'
import { decode } from '@/agent/provider'
import { grounded } from '@/agent/read'
import { deputy } from '@/cli/deputy'
import { gusto } from '@/cli/gusto'
import { send, signed } from '@/cli/operations'
import { organizationAtCreation } from '@/evidence/history'
import {
  gatherContext,
  generateReport,
  handler,
  ingest,
  optimize,
  readContract,
  simulate,
} from '@/index'
import { type ForecastJob, runForecast } from '@/jobs/forecast'
import { calculate, type Job } from '@/jobs/replay'
import { publish } from '@/monitor/health'
import { coverageLabel, scheduleProblem } from '@/monitor/rules'
import { checkContract, monitor, schedule } from '@/monitor/worker'
import * as privacy from '@/privacy/agent'
import { cleanup } from '@/privacy/cleanup'
import { expense } from '@/review/receipts'
import { current, draft } from '@/samples/renewal'
import { transfer } from '@/server/transfer'
import { variance } from '@/shared/expenses'
import type { Envelope, Input, Method, Output, Ready } from '@/shared/invoke'
import { pairing } from '@/shared/operations'
import { defaultPolicy } from '@/shared/portfolio'
import type { Configuration } from '@/shared/review'
import { digest } from '@/storage/digest'
import { getBlob, keyFor, list, putBlob } from '@/storage/records'

const db = vi.hoisted(() => new Map<string, unknown>())
const workJira = vi.hoisted(() => vi.fn<(url: string, body?: string) => unknown>())
const flags = vi.hoisted(() => ({
  environment: 'DEVELOPMENT',
  license: undefined as { active: boolean; isEvaluation?: boolean } | undefined,
  closedAccount: '',
  fastFirst: false,
  skip: 0,
  repeated: false,
  denied: false,
  anonymous: false,
  commentCalls: 0,
  version: 1,
  empty: false,
  closed: false,
  moved: false,
  count: 1,
  rateFields: false,
  organizations: 'off',
  namedPlan: false,
  series: false,
  failRates: false,
  fieldCalls: 0,
  updated: 'stable',
  delay: 150,
  resolutionMinutes: undefined as number | undefined,
  created: Date.UTC(2026, 10, 5, 10),
}))
const jobs = vi.hoisted(() => [] as Job[])
const epoch = Date.UTC(2026, 10, 5, 10)
vi.mock('@forge/kvs', () => ({
  WhereConditions: { beginsWith: (s: string) => s },
  kvs: {
    transact: () => {
      const writes = new Map<string, unknown>()
      const deletes: string[] = []
      return {
        set(k: string, v: unknown, _: unknown, opts: { ttl?: unknown }) {
          if ('keyPolicy' in opts) throw Error('Transactions allow TTL only')
          writes.set(k, v)
          return this
        },
        delete(k: string) {
          deletes.push(k)
          return this
        },
        async execute() {
          for (const [key, value] of writes) db.set(key, structuredClone(value))
          for (const key of deletes) db.delete(key)
        },
      }
    },
    get: async (k: string) => structuredClone(db.get(k)),
    set: async (k: string, v: unknown, o: { keyPolicy?: string }) => {
      if (o?.keyPolicy && db.has(k)) throw Error('Conflict')
      db.set(k, structuredClone(v))
    },
    delete: async (k: string) => db.delete(k),
    query: () => ({
      where: (_: string, s: string) => ({
        limit: (size: number) => {
          const page = (offset: number) => ({
            cursor: (value: string) => page(Number(value)),
            getMany: async () => {
              const rows = [...db].filter(([key]) => key.startsWith(s))
              const end = offset + size
              return {
                results: rows.slice(offset, end).map(([key, value]) => ({ key, value })),
                nextCursor: end < rows.length ? String(end) : undefined,
              }
            },
          })
          return page(0)
        },
      }),
    }),
  },
}))
vi.mock('@forge/llm', () => ({ chat: vi.fn() }))
vi.mock('@forge/events', () => ({
  Queue: class {
    async push(event: { body: Job }) {
      jobs.push(event.body)
    }
  },
}))
vi.mock('@forge/api', () => {
  const response = (obj: unknown) => ({ ok: true, status: 200, json: async () => obj })
  const denied = { ok: false, status: 403 }
  const client = {
    requestConfluence: async (url: string) =>
      flags.closed
        ? denied
        : flags.namedPlan && url.includes('/pages?title=Roadmap')
          ? response({ results: [{ id: '82', title: 'Roadmap' }] })
          : flags.namedPlan && url.includes('/pages/82?')
            ? response({
                id: '82',
                spaceId: '10',
                title: 'Roadmap',
                status: 'current',
                version: { number: 2 },
                body: { storage: { value: '<p>Jira project APP</p><p>Confidential strategy</p>' } },
              })
            : response({
                id: '42',
                spaceId: '10',
                title: 'Private title',
                _links: { base: 'https://team.atlassian.net/wiki' },
                status: 'current',
                version: { number: url.includes('&version=1') ? 1 : flags.version },
                body: {
                  storage: {
                    value:
                      url.includes('&version=1') || flags.version === 1
                        ? '<p>First reply within 2 hours</p>'
                        : '<p>First reply within 4 hours</p>',
                  },
                },
              }),
    requestJira: async (url: string, options?: { body: string }) => {
      if (flags.denied) return denied
      const work = workJira(url, options?.body)
      if (work !== undefined) return response(work)
      if (url.includes('/rest/servicedeskapi/servicedesk?')) {
        const next = url.includes('start=1')
        return response({
          start: next ? 1 : 0,
          isLastPage: next,
          values: [next ? { id: '42', projectKey: 'HELP' } : { id: '11', projectKey: 'OTHER' }],
        })
      }
      if (url.includes('/rest/servicedeskapi/servicedesk/42/organization?')) {
        if (flags.organizations === 'denied') return denied
        const next = url.includes('start=1')
        return response({
          start: next ? 1 : 0,
          isLastPage: next,
          values: [
            next
              ? { id: '9', name: 'Northwind', _links: { self: 'private' } }
              : { id: '3', name: 'Other' },
          ],
        })
      }
      if (url.endsWith('/field')) {
        flags.fieldCalls++
        if (flags.organizations !== 'off')
          return response([
            { id: 'customfield_4', name: 'Organizations' },
            {
              id: 'customfield_17',
              name: 'Organisations',
              schema: { custom: 'com.atlassian.servicedesk:sd-customer-organizations' },
            },
          ])
        return flags.rateFields
          ? response([
              { id: 'customfield_11', name: 'Staffing team' },
              { id: 'customfield_12', name: 'Cost per extra hour' },
              { id: 'customfield_13', name: 'Customer invoice' },
              { id: 'customfield_16', name: 'First reply handling minutes' },
              { id: 'customfield_14', name: 'Base monthly staffing cost' },
              { id: 'customfield_15', name: 'Proposal extra hours per month' },
            ])
          : response([])
      }
      if (url.includes('/project/search'))
        return response({ values: [{ key: 'HELP', name: 'Help Desk' }] })
      if (url.includes('search/jql')) {
        const { jql, nextPageToken, fields } = JSON.parse(options?.body ?? '{}')
        if (fields?.includes('customfield_13')) throw Error('Requested unrelated invoice field')
        if (flags.failRates && fields?.includes('timespent')) return { ok: false, status: 400 }
        const verifying = jql.startsWith('id in')
        const ids = verifying
          ? jql.match(/\d+/g).map(Number)
          : Array.from({ length: flags.count }, (_, i) => i + 100 + flags.skip)
        if (verifying && ids.length > 100) throw Error('Oversized JQL')
        const start = Number(nextPageToken ?? 0)
        const end = start + (verifying ? 38 : 73)
        return response({
          issues: ids.slice(start, end).map((id: number) => {
            const i = id - 100
            return {
              id: String(100 + i),
              key: 'HELP-' + (i + 1),
              fields: {
                project: { key: 'HELP' },
                ...(fields?.includes('customfield_17') && {
                  customfield_17: [[{ id: '3' }, { id: '9' }], [{ id: '3' }], [], [{ id: '9' }]][i],
                }),
                created: new Date(flags.created + (flags.series ? i * 86400000 : 0)).toISOString(),
                updated: flags.updated,
                ...((flags.anonymous || flags.resolutionMinutes !== undefined) && {
                  resolutiondate: new Date(
                    flags.created +
                      (flags.series ? i * 86400000 : 0) +
                      (flags.resolutionMinutes ?? 1) * 60000,
                  ).toISOString(),
                }),
                ...(flags.rateFields && fields?.includes('customfield_11')
                  ? {
                      timespent: 5400,
                      customfield_11: { value: 'Service team' },
                      customfield_12: 'USD 40',
                      customfield_14: 10000,
                      customfield_15: 10,
                      ...(flags.series && { customfield_16: 20 }),
                    }
                  : {}),
              },
            }
          }),
          isLast: end >= ids.length,
          ...(end < ids.length ? { nextPageToken: String(flags.repeated ? 1 : end) } : {}),
        })
      }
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
      if (url.includes('/comment')) {
        flags.commentCalls++
        return response({
          start: 0,
          isLastPage: true,
          values: flags.empty
            ? []
            : ['reporter', 'agent'].map((actor, i) => ({
                id: String(i),
                public: true,
                author: { accountId: actor },
                created: {
                  epochMillis:
                    flags.created +
                    (flags.series
                      ? (Number(url.match(/request\/(\d+)/)?.[1]) - 100) * 86400000
                      : 0) +
                    (i
                      ? flags.fastFirst && url.includes('request/100/comment')
                        ? 50
                        : flags.delay
                      : 1) *
                      60000,
                },
                body: 'Do not retain',
              })),
        })
      }
      if (url.includes('/request?limit='))
        return response({
          values: [
            { issueKey: 'HELP-1', summary: 'Private', createdDate: { epochMillis: flags.created } },
          ],
        })
      const last = url.split('?')[0]?.split('/').at(-1)
      const id = last === 'HELP-1' ? '100' : last
      return response({
        issueId: id,
        issueKey: 'HELP-' + (Number(id) - 99),
        serviceDeskId: '3',
        requestTypeId: 'Core',
        requestType: { name: 'Core support' },
        createdDate: {
          epochMillis: flags.created + (flags.series ? (Number(id) - 100) * 86400000 : 0),
        },
        reporter: flags.anonymous ? null : { accountId: 'reporter' },
      })
    },
  }
  return {
    privacy: {
      reportPersonalData: async (people: { accountId: string }[]) =>
        people
          .filter((p) => p.accountId === flags.closedAccount)
          .map((p) => ({ ...p, status: 'closed' })),
    },
    webTrigger: {
      getUrl: async () =>
        'https://986b0802-920f-4256-89c0-7eb20d6d1a34.webtrigger.atlassian.app/public/fixture',
    },
    getAppContext: () => ({
      environmentType: flags.environment,
      license: flags.license,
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
it('stores plain text as private data, parses reply terms and denies a removed source', async () => {
  const documents = [
    {
      kind: 'text' as const,
      title: 'Contract',
      text: '95% first public support reply in 3 hours.\n<script>user text</script>',
    },
  ]
  const { review } = await ok('intake', { documents })
  expect((await ok('open', { review })).source.passages).toMatchObject([
    { minutes: 180, target: 9500 },
    { text: '<script>user text</script>' },
  ])
  expect((await invoke('open', { review }, 'other')).ok).toBe(false)
  expect((await ok('welcome', {})).recent[0]?.title).toBe('Contract')
  await ok('remove', { review })
  expect((await invoke('open', { review })).ok).toBe(false)
  expect((await invoke('intake', { documents: [] })).ok).toBe(false)
})
it('checks Confluence permissions on every read when extra text is attached', async () => {
  const { review } = await ok('intake', {
    page: { id: '42', version: 1 },
    documents: [{ kind: 'file', title: 'Schedule', text: 'Fee increase' }],
  })
  expect((await ok('open', { review })).source.passages).toHaveLength(2)
  flags.version++
  const changed = await ok('open', { review })
  expect(changed.changed).toBe(true)
  expect(changed.previous?.passages[0]?.minutes).toBe(120)
  expect(changed.source.passages[0]?.minutes).toBe(240)
  const update = { review, digest: changed.source.digest, version: changed.source.version }
  expect((await invoke('updatedPage', { ...update, version: 1 })).ok).toBe(false)
  const next = await ok('updatedPage', update)
  expect((await ok('open', { review: next.review })).source.passages).toEqual(
    changed.source.passages,
  )
  expect((await ok('open', { review })).changed).toBe(true)
  flags.closed = true
  expect((await invoke('open', { review })).ok).toBe(false)
  expect((await ok('welcome', {})).recent).toHaveLength(0)
})
it('pins a delivery, checks it once per event, and keeps read state private', async () => {
  const { review } = await ok('intake', {
    documents: [{ title: 'Project terms', text: 'Rollout is due this week.', kind: 'text' }],
  })
  const due = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
  const until = new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10)
  const price = { amount: 2000, charge: 500, due }
  const record = await ok('plan', {
    review,
    plan: {
      kind: 'delivery',
      months: 1,
      currency: 'USD',
      zone: 'UTC',
      passage: 'p1',
      proposal: price,
      offer: { ...price, amount: 1500 },
      dates: [],
    },
    revision: 0,
    choice: 'revise',
    notify: true,
    reason: '',
  })
  const policy = defaultPolicy(true)
  const watch = await ok('confirmPlan', { review, id: record.id, enrollment: { policy, until } })
  await schedule()
  expect(jobs).toHaveLength(1)
  await checkContract(review)
  await checkContract(review)
  const entry = (await ok('welcome', {})).recent[0]
  expect(entry?.watch?.plan?.plan.offer.amount).toBe(1500)
  expect(entry?.notices).toHaveLength(1)
  const ids = [entry?.notices?.[0]?.id ?? '']
  expect((await invoke('readAlerts', { review, ids }, 'stranger')).ok).toBe(false)
  await ok('readAlerts', { review, ids })
  await checkContract(review)
  expect((await ok('welcome', {})).recent[0]?.notices?.[0]?.read).toBe(true)
  await ok('alerts', { review, watch: watch.id, policy: defaultPolicy(false) })
  await schedule()
  expect(jobs).toHaveLength(1)
  await ok('remove', { review })
  expect(await list('watch:')).toHaveLength(0)
})
async function fixture() {
  const { review } = await ok('create', { page: '42', version: 1 })
  const { snapshot } = await ok('start', { review, settings })
  if (!snapshot) throw Error('Expected evidence')
  const input = { review, snapshot: snapshot.id, scenarios: [current, draft] }
  const { id: run } = await ok('save', input)
  return { review, run, input }
}
beforeEach(() => {
  flags.namedPlan = false
  workJira.mockReset()
  flags.environment = 'DEVELOPMENT'
  flags.license = undefined
  vi.stubEnv('TZU_AI', '')
  vi.mocked(chat).mockReset()
  db.clear()
  jobs.length = 0
  flags.count = 1
  flags.organizations = 'off'
  flags.anonymous = false
  flags.commentCalls = 0
  flags.closedAccount = ''
  flags.fastFirst = false
  flags.skip = 0
  flags.rateFields = false
  flags.series = false
  flags.failRates = false
  flags.fieldCalls = 0
  flags.repeated = false
  flags.created = epoch
  flags.delay = 150
  flags.resolutionMinutes = undefined
  flags.updated = 'stable'
  Object.assign(flags, { version: 1, denied: false, empty: false, closed: false, moved: false })
})
it('binds a visible customer to its service desk and imports only matching organization IDs', async () => {
  const { review } = await ok('create', { page: '42', version: 1 })
  const input = { review, project: 'HELP' }
  const size = db.size
  flags.organizations = 'on'
  expect((await invoke('organizations', input, 'stranger')).ok).toBe(false)
  expect((await invoke('organizations', { ...input, project: 'HELP OR 1=1' })).ok).toBe(false)
  expect(await ok('organizations', { ...input, project: 'OTHER' })).toBeNull()
  expect(await ok('organizations', input)).toEqual({
    field: 'customfield_17',
    organizations: [
      { id: '9', name: 'Northwind' },
      { id: '3', name: 'Other' },
    ],
  })
  expect(db.size).toBe(size)
  const scope = { ...settings.scope, organization: '9', customerField: 'customfield_17' }
  const start = { review, settings: { ...settings, scope } }
  for (const invalid of [
    { customer: 'Other' },
    { customerField: 'project' },
    { customerField: 'customfield_4' },
    { organization: '4' },
  ]) {
    expect(
      (
        await invoke('start', {
          review,
          settings: { ...settings, scope: { ...scope, ...invalid } },
        })
      ).ok,
    ).toBe(false)
  }
  flags.organizations = 'denied'
  expect(await ok('organizations', input)).toBeNull()
  expect((await invoke('start', start)).ok).toBe(false)
  flags.organizations = 'on'
  flags.count = 4
  const { snapshot } = await ok('start', start)
  expect(snapshot?.tickets.map((t) => t.key)).toEqual(['HELP-1', 'HELP-4'])
  expect(snapshot?.tickets.some((t) => t.uncertainCustomer)).toBe(false)
})

it('never guesses historical organizations from names or incomplete changes', () => {
  const field = 'customfield_17'
  const original = (current: unknown, from: string | null, to: string | null) =>
    organizationAtCreation(
      field,
      current,
      [{ id: '1', created: '2026-11-02', items: [{ fieldId: field, from, to }] }],
      '9',
    )
  expect(original([{ id: '3' }], '9', '3')).toBe('9')
  expect(original([{ id: '9' }], null, '9')).toBe('')
  expect(original([{ id: '9' }], '3', '1')).toBeNull()
  expect(original([{ id: '9' }, { id: '3' }], '9', '3')).toBeNull()
  expect(organizationAtCreation(field, [{ value: '9' }], [], '9')).toBeNull()
  expect(organizationAtCreation(field, undefined, [], '9')).toBeNull()
})

it('checks request access on demand without retaining author previews or leaking message text', async () => {
  const { review } = await ok('create', { page: '42', version: 1 })
  const size = db.size
  const input = { review, key: 'HELP-1' }
  expect(await ok('projects', { review })).toEqual([{ key: 'HELP', name: 'Help Desk' }])
  expect((await invoke('projects', { review }, 'stranger')).ok).toBe(false)
  expect(await ok('examples', { review })).toEqual([{ key: 'HELP-1', created: epoch }])
  expect(await ok('examples', { review, project: 'HELP' })).toEqual([
    { key: 'HELP-1', created: epoch },
  ])
  expect((await invoke('examples', { review, project: 'HELP OR 1=1' })).ok).toBe(false)
  expect(await ok('probe', input)).toEqual({
    key: 'HELP-1',
    created: epoch,
    service: 'Core',
    customer: 1,
    publicReplies: 1,
    internal: 0,
    authors: ['agent'],
    unidentified: 0,
  })
  expect(db.size).toBe(size)
  expect((await invoke('probe', input, 'stranger')).ok).toBe(false)
  expect((await invoke('probe', { ...input, key: '../admin' })).ok).toBe(false)
  flags.denied = true
  expect(await invoke('probe', input)).toMatchObject({ ok: false, code: 'invalid' })
  flags.closed = true
  expect(await invoke('probe', input)).toMatchObject({ ok: false, code: 'forbidden' })
})
it('keeps resolution evidence for anonymous Jira imports without inferring a public reply', async () => {
  flags.anonymous = true
  flags.empty = true
  const { review } = await ok('create', { page: '42', version: 1 })
  expect(await ok('probe', { review, key: 'HELP-1' })).toMatchObject({
    customer: 0,
    publicReplies: 0,
    authors: [],
  })
  const { snapshot } = await ok('start', { review, settings })
  expect(snapshot?.tickets).toMatchObject([
    { key: 'HELP-1', created: epoch, resolved: epoch + 60000, events: [], complete: false },
  ])
})
it('resumes 5 + 2, queues only identifiers and handles repeated replay delivery', async () => {
  flags.count = 7
  const { review } = await ok('create', { page: '42', version: 1 })
  const first = await ok('start', { review, settings })
  expect(first).toMatchObject({ done: 5, total: 7 })
  expect(first.snapshot).toBeUndefined()
  const resume = { review, collection: first.collection }
  expect((await invoke('resume', resume, 'stranger')).ok).toBe(false)
  const { snapshot } = await ok('resume', resume)
  if (!snapshot) throw Error('Missing second batch')
  expect(snapshot.tickets).toHaveLength(7)
  expect(snapshot.tickets[0]).toMatchObject({ service: 'Core', serviceName: 'Core support' })
  const saved = await ok('save', { review, snapshot: snapshot.id, scenarios: [current, draft] })
  const ids = { review, run: saved.id }
  expect(saved.ready).toBe(false)
  expect(await ok('result', ids)).toBeNull()
  expect(jobs).toEqual([{ review, id: saved.id }])
  const job = jobs[0]
  if (!job) throw Error('Missing job')
  const key = keyFor(review, 'task:' + saved.id)
  const manifest = db.get(key)
  db.delete(key)
  await expect(calculate(job)).rejects.toThrow()
  expect(await invoke('result', ids)).toMatchObject({ ok: false, code: 'retry' })
  db.set(key, manifest)
  await calculate(job)
  const firstResult = await ok('result', ids)
  expect(firstResult?.results[1]?.monthly[0]?.missed).toBe(7)
  const records = db.size
  await calculate(job)
  expect(db.size).toBe(records)
  expect(await ok('result', ids)).toEqual(firstResult)
  expect(await ok('open', { review })).toMatchObject({
    runs: [saved.id],
    runDates: { [saved.id]: firstResult?.analysis.created },
  })
})
it('refuses a stale import when Jira changes between batches', async () => {
  flags.count = 7
  const { review } = await ok('create', { page: '42', version: 1 })
  const { collection } = await ok('start', { review, settings })
  flags.updated = 'newer'
  expect(await invoke('resume', { review, collection })).toMatchObject({
    ok: false,
    code: 'changed',
  })
})
it('requires a backend principal even when the browser supplies an account', async () => {
  expect(
    await handler({
      context: { accountId: 'owner' },
      call: { functionKey: 'welcome', payload: {} },
    }),
  ).toMatchObject({ ok: false, code: 'forbidden' })
})
it('requires a decision on every known service before saving any scenario', async () => {
  const { input } = await fixture()
  const missing = { ...current, limits: [{ service: 'Other', minutes: 120 }] }
  for (const scenarios of [[missing], [draft, missing], [missing, draft]]) {
    expect(await invoke('save', { ...input, scenarios })).toMatchObject({
      ok: false,
      code: 'invalid',
      message: expect.stringContaining('explicitly exclude'),
    })
  }
  const limits = [...missing.limits, { service: 'Core', minutes: null }]
  const saved = await ok('save', { ...input, scenarios: [{ ...missing, limits }] })
  const result = await ok('result', { review: input.review, run: saved.id })
  expect(result?.results[0]?.rows[0]?.status).toBe('excluded')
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
  expect(
    await simulate(
      { result_url: '/apps/123/reviews/' + review + '/runs/' + run },
      { principal: { accountId: 'owner' } },
    ),
  ).toMatchObject({
    status: 'forbidden',
  })
})
it('reads staffing fields on verified Jira issues for the owner only and leaves the replay untouched', async () => {
  flags.rateFields = true
  const { review, run } = await fixture()
  expect(flags.fieldCalls).toBe(0)
  const session = await ok('result', { review, run })
  expect(session?.staffing).toEqual({
    values: { pool: 'Service team', currency: 'USD', base: 10000, hourly: 40, proposal: 10 },
    conflicts: [],
    logged: { seconds: 5400, count: 1, total: 1 },
  })
  expect(JSON.stringify(session?.analysis)).not.toContain('Service team')
  expect(session?.results[0]?.terms.staffing).toBeUndefined()
  await ok('invite', { review, account: 'reader', remove: false })
  expect((await ok('result', { review, run }, 'reader'))?.staffing).toBeUndefined()
  expect(flags.fieldCalls).toBe(1)
  flags.failRates = true
  expect((await ok('result', { review, run }))?.staffing).toMatchObject({
    unavailable: true,
    values: {},
  })
  flags.failRates = false
  flags.updated = 'changed'
  expect((await ok('result', { review, run }))?.staffing).toEqual({
    unavailable: true,
    changed: true,
    values: {},
    conflicts: [],
  })
  flags.denied = true
  expect((await invoke('result', { review, run })).ok).toBe(false)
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
  const config = await ok('recover', { review, run })
  expect(config.scope.project).toBe('HELP')
  expect(Object.keys(config).sort()).toEqual(['assumption', 'passage', 'scope'])
  expect((await invoke('recover', { review, run }, 'other')).ok).toBe(false)
  flags.closed = true
  expect((await invoke('recover', { review, run })).ok).toBe(false)
})
it('replays a saved result through MCP without disclosing requests, costs or raw contract text', async () => {
  const { review, run } = await fixture()
  const who = { principal: { accountId: 'owner' } }
  const url = '/apps/123/reviews/' + review + '/runs/' + run
  const input = { result_url: 'https://team.atlassian.net' + url }
  const scope = await gatherContext(input, who)
  expect(scope).toMatchObject({ observed: 1, url, targetPercent: 95, monthly: [{ missed: 1 }] })
  const compared = await simulate({ ...input, minutes: 151 }, who)
  expect(compared).toMatchObject({
    service: 'Core',
    testedMinutes: 151,
    monthly: [
      {
        services: [
          { minutes: 240, hours: 4 },
          { minutes: 240, hours: 4 },
        ],
      },
      {
        services: [{ minutes: 120, hours: 2 }, { minutes: null }],
        months: [{ missed: 1, allowedMisses: 0 }],
      },
      {
        name: 'What if',
        services: [{ service: 'Core', minutes: 151 }, { minutes: null }],
        months: [{ met: 1 }],
      },
    ],
  })
  expect(compared).not.toHaveProperty('monthly.2.services.0.hours')
  expect(await optimize({ ...input, times: '149, 151' }, who)).toMatchObject({
    status: 'needs_input',
  })
  const best = await optimize({ ...input, service: 'Core', times: '149, 151' }, who)
  expect(best).toMatchObject({ shortestPassingMinutes: 151, coverageRestored: true })
  expect(JSON.stringify([scope, compared, best])).not.toMatch(
    /HELP-|First reply within|staffing|events|tickets|passages|hourly|accountId|comment|currency|payroll/i,
  )
  expect(await gatherContext({ result_url: url }, who)).toEqual(scope)
  expect(chat).not.toHaveBeenCalled()
})
it('denies MCP reads after revocation and rejects forbidden inputs and mismatched installations', async () => {
  const { review, run } = await fixture()
  const who = { principal: { accountId: 'owner' } }
  const input = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  expect(await gatherContext({ ...input, context: who }, {})).toMatchObject({ status: 'forbidden' })
  expect(await gatherContext({ ...input, actor: 'owner' }, who)).toMatchObject({
    status: 'invalid',
  })
  expect(
    await gatherContext({ result_url: input.result_url.replace('/123/', '/456/') }, who),
  ).toMatchObject({ status: 'forbidden' })
  expect(await gatherContext(input, { principal: { accountId: 'outsider' } })).toMatchObject({
    status: 'forbidden',
  })
  expect(
    await gatherContext({ result_url: 'https://invalid.example' + input.result_url }, who),
  ).toMatchObject({ status: 'invalid' })
  expect(await simulate({ ...input, minutes: 0 }, who)).toMatchObject({ status: 'invalid' })
  expect(await optimize({ ...input, times: '1,'.repeat(20) + '2' }, who)).toMatchObject({
    status: 'invalid',
  })
  expect(await gatherContext({ ...input, operation_id: review }, who)).toMatchObject({
    status: 'invalid',
  })
  flags.denied = true
  expect(await simulate({ ...input, minutes: 90 }, who)).toMatchObject({ status: 'forbidden' })
})
it('pairs each saved resolution deadline with its own evidence before any new simulation', async () => {
  flags.count = 81
  flags.resolutionMinutes = 36 * 60
  const { review } = await ok('create', { page: '42', version: 1 })
  let step = await ok('start', { review, settings })
  while (!step.snapshot) step = await ok('resume', { review, collection: step.collection })
  const scenarios = ['Proposal', 'Counteroffer'].map((label, index) => ({
    label,
    target: 9000,
    metric: 'resolution' as const,
    limits: [{ service: 'Core', minutes: index ? 4320 : 1440 }],
  }))
  const run = await continued('save', { review, snapshot: step.snapshot.id, scenarios })
  await calculate({ review, id: run.id })
  const args = { result_url: '/apps/123/reviews/' + review + '/runs/' + run.id }
  const who = { principal: { accountId: 'owner' } }
  let result = await simulate(args, who)
  for (let i = 0; result && 'cursor' in result && i < 8; i++)
    result = await simulate({ ...args, cursor: result.cursor }, who)
  expect(result).toMatchObject({
    monthly: [
      {
        name: 'Proposal',
        clock: '24/7',
        services: [{ service: 'Core', minutes: 1440, hours: 24 }],
        months: [{ missed: 81, allowedMisses: 8 }],
      },
      {
        name: 'Counteroffer',
        clock: '24/7',
        services: [{ service: 'Core', minutes: 4320, hours: 72 }],
        months: [{ met: 81, allowedMisses: 8 }],
      },
    ],
  })
})
it('resolves a unique review result and service for reads, never guesses or writes implicitly', async () => {
  const { review, run, input } = await fixture()
  const who = { principal: { accountId: 'owner' } }
  const args = { result_url: '/apps/123/reviews/' + review }
  const link = { result_url: '/apps/123/reviews/' + review }
  expect(await gatherContext(args, who)).toMatchObject({
    observed: 1,
    url: link.result_url + '/runs/' + run,
  })
  expect(await simulate({ ...args, minutes: 151 }, who)).toMatchObject({
    service: 'Core',
    testedMinutes: 151,
  })
  expect(await simulate({ ...args, service: 'Unlisted', minutes: 151 }, who)).toMatchObject({
    status: 'needs_input',
  })
  expect(await optimize(args, who)).toMatchObject({
    status: 'needs_input',
    services: ['Core', 'Integrations'],
  })
  expect(await generateReport(args, who)).toMatchObject({
    status: 'needs_input',
  })
  expect(await simulate({ ...link, minutes: 151 }, who)).toMatchObject({ service: 'Core' })
  expect(await gatherContext(link, { principal: { accountId: 'stranger' } })).toMatchObject({
    status: 'forbidden',
  })
  const second = await ok('save', {
    ...input,
    scenarios: [{ ...draft, limits: [{ service: 'Core', minutes: 120 }] }],
  })
  expect(await optimize({ result_url: args.result_url + '/runs/' + second.id }, who)).toMatchObject(
    {
      service: 'Core',
      shortestPassingMinutes: 150,
    },
  )
  expect(await gatherContext(args, who)).toMatchObject({ status: 'needs_input' })
  expect(await gatherContext(link, who)).toMatchObject({ status: 'needs_input' })
  expect(await gatherContext({ result_url: args.result_url + '/runs/' + run }, who)).toMatchObject({
    observed: 1,
  })
})
it('validates five native tool results and rejects a forged actor or nested settings', async () => {
  const { review, run } = await fixture()
  const who = { principal: { accountId: 'owner' } }
  const args = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  expect(await readContract(args, who)).toMatchObject({ version: 1, passages: [{ minutes: 120 }] })
  expect(await readContract({ ...args, contextToken: 'token', orgId: 'org' }, who)).toMatchObject({
    total: 1,
    next_offset: null,
    passages: [{ text: 'First reply within 2 hours' }],
  })
  expect(await simulate({ ...args, service: 'Core', minutes: 151 }, who)).toMatchObject({
    testedMinutes: 151,
    monthly: [{}, {}, { name: 'What if', months: [{ met: 1 }] }],
  })
  expect(await optimize({ ...args, service: 'Core', times: '149, 151' }, who)).toMatchObject({
    shortestPassingMinutes: 151,
  })
  expect(await gatherContext(args, who)).toMatchObject({ observed: 1, zone: 'UTC' })
  expect(await simulate(args, who)).toMatchObject({ observed: 1, changes: [{ left: 0 }] })
  expect(await optimize({ ...args, service: 'Core' }, who)).toMatchObject({
    shortestPassingMinutes: 150,
    coverageRestored: true,
    metric: 'first-reply',
  })
  expect(await generateReport({ ...args, confirmed: true }, who)).toMatchObject({
    status: 'forbidden',
  })
  expect(
    await generateReport({ ...args, operation_id: randomUUID(), confirmed: true }, who),
  ).toMatchObject({ status: 'expired' })
  const preview = await generateReport(args, who)
  expect(preview).toMatchObject({ status: 'confirmation_required' })
  if (!preview || !('operation_id' in preview)) throw Error('Missing confirmation reference')
  const { operation_id } = preview
  expect(await generateReport({ ...args, operation_id }, who)).toMatchObject({ status: 'invalid' })
  expect(
    await generateReport(
      { ...args, operation_id, confirmed: true },
      { principal: { accountId: 'other' } },
    ),
  ).toMatchObject({ status: 'forbidden' })
  expect(
    await generateReport(
      {
        ...args,
        operation_id,
        confirmed: true,
        result_url: args.result_url.replace(run, 'a'.repeat(64)),
      },
      who,
    ),
  ).toMatchObject({ status: 'changed' })
  expect(await generateReport({ ...args, operation_id, confirmed: true }, who)).toMatchObject({
    revision: 1,
  })
  expect(await generateReport({ ...args, operation_id, confirmed: true }, who)).toMatchObject({
    revision: 1,
  })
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
it('resolves simultaneous report retries and assigns separate numbers to different operations', async () => {
  const { review, run } = await fixture()
  const input = {
    review,
    run,
    operation: 'a'.repeat(32),
    settings: { audience: 'Negotiation' as const, charts: true, detailed: false, evidence: false },
  }
  const [a, b, c] = await Promise.all([
    ok('report', input),
    ok('report', { ...input, operation: 'b'.repeat(32) }),
    ok('report', input),
  ])
  expect(a).toEqual(c)
  expect([a.revision, b.revision].sort()).toEqual([1, 2])
  expect((await ok('result', { review, run }))?.reports).toHaveLength(2)
  expect(
    (await invoke('report', { ...input, settings: { ...input.settings, evidence: true } })).ok,
  ).toBe(false)
})
it('handles identical concurrent decision requests as one operation', async () => {
  const { review, run } = await fixture()
  const input = {
    review,
    run,
    revision: 0,
    selected: 0,
    reason: 'Verified',
    status: 'approve' as const,
  }
  const [a, b] = await Promise.all([ok('decide', input), ok('decide', input)])
  expect(a).toEqual(b)
  expect((await ok('result', { review, run }))?.decisions).toEqual([a])
})
it('pins the exact decision on private reports and withholds notes from negotiation', async () => {
  const { review, run } = await fixture()
  const original = {
    review,
    run,
    revision: 0,
    selected: 0,
    status: 'approve' as const,
    reason: 'Internal costs',
  }
  const expected = await ok('decide', original)
  const input = {
    review,
    run,
    decision: 1,
    operation: '1234567890abcdefabcdef123',
    settings: { audience: 'Executive' as const, detailed: false, charts: false, evidence: false },
  }
  const saved = await ok('report', input)
  expect(saved.decision).toEqual(expected)
  expect(saved.modelVersion).toBe(1)
  const pinned = (await ok('result', { review, run, report: saved.id }))?.published
  expect(pinned?.id).toBe(saved.id)
  expect(JSON.stringify(pinned?.model)).toContain('Internal costs')
  expect((await ok('result', { review, run }))?.published).toBeUndefined()
  expect((await invoke('report', { ...input, decision: 0 })).ok).toBe(false)
  const negotiation = await ok('report', {
    ...input,
    settings: { ...input.settings, audience: 'Negotiation' },
    operation: input.operation + 'a',
  })
  expect(negotiation.decision).toBeUndefined()
  expect(
    JSON.stringify((await ok('export', { review, report: negotiation.id })).ready.published?.model),
  ).not.toContain('Internal costs')
  expect((await ok('open', { review })).reports).toEqual([])
  const history = { review, history: true }
  const files = (await ok('open', history)).reports
  expect(files).toHaveLength(2)
  expect(files.find((file) => file.id === saved.id)).toEqual({
    id: saved.id,
    run,
    revision: saved.revision,
    created: saved.created,
    settings: saved.settings,
  })
  await ok('invite', {
    review,
    account: 'reader',
    remove: false,
    grants: ['contract', 'evidence', 'decisions', 'finance'],
  })
  expect((await ok('open', history, 'reader')).reports).toEqual([])
  expect(
    (await ok('result', { review, run, report: saved.id }, 'reader'))?.published,
  ).toBeUndefined()
  await ok('decide', { ...original, revision: 1, reason: 'Changed decision', status: 'defer' })
  const exported = await ok('export', { review, report: saved.id })
  expect(exported.report.decision).toEqual(expected)
  expect(exported.ready.published).toEqual(pinned)
  expect(await invoke('report', { ...input, operation: input.operation + 'b' })).toMatchObject({
    ok: false,
    code: 'changed',
  })
})
it('checks new requests only after activation, deduplicates alerts and stops on lost access', async () => {
  const now = Date.UTC(2026, 11, 14, 9)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(now)
    const { review, run } = await fixture()
    const base = {
      review,
      run,
      revision: 0,
      selected: 0,
      status: 'approve' as const,
      reason: 'Reviewed',
      notify: true,
    }
    await ok('decide', base)
    await schedule()
    expect(jobs).toHaveLength(0)
    const policy = defaultPolicy(true)
    const active = await ok('decide', {
      ...base,
      revision: 1,
      status: 'active',
      enrollment: { policy, until: '2027-12-20' },
    })
    await schedule()
    expect(jobs).toEqual([{ id: review, origin: 'scheduled' }])
    await monitor({ body: jobs[0] } as unknown as Parameters<typeof monitor>[0])
    expect((await ok('welcome', {})).recent[0]?.watch).toMatchObject({
      scheduled: now,
      origin: 'scheduled',
      late: false,
    })
    vi.setSystemTime(now + 4 * 3600000)
    await checkContract(review, undefined, 'manual')
    expect((await ok('welcome', {})).recent[0]?.watch).toMatchObject({
      scheduled: now,
      origin: 'manual',
      late: true,
      issue: true,
    })
    const empty = await ok('live', { review })
    expect(empty?.snapshot).toMatchObject({ tickets: [], gaps: [] })
    expect(empty?.result.monthly[0]).toMatchObject({ covered: 0, rate: null, passed: null })
    flags.created = now + 60000
    flags.count = 3
    flags.empty = true
    vi.setSystemTime(now + 6 * 3600000)
    await checkContract(review)
    expect((await ok('live', { review }))?.result.monthly[0]?.unknown).toBe(3)
    expect((await ok('welcome', {})).recent[0]?.notices?.map((n) => n.event)).toEqual(['health'])
    const unresolved = await ok('live', { review })
    if (!unresolved) throw Error()
    const confirmation = {
      review,
      snapshot: unresolved.snapshot.id,
      ticket: '100',
      reason: 'Confirmed no public support reply',
      reference: 'Help desk',
    }
    expect((await invoke('correct', { ...confirmation, snapshot: '0'.repeat(64) })).ok).toBe(false)
    await ok('correct', confirmation)
    expect(jobs.pop()).toEqual({ id: review, origin: 'manual' })
    await checkContract(review, undefined, 'manual')
    expect((await ok('live', { review }))?.result.monthly[0]).toMatchObject({
      unknown: 2,
      missed: 1,
    })
    flags.empty = false
    flags.delay = 300
    await checkContract(review)
    await checkContract(review)
    const live = await ok('live', { review })
    if (!live) throw Error()
    const period = { review, month: live.result.monthly[0]?.month ?? '' }
    const request = {
      ...period,
      snapshot: live.snapshot.id,
      operation: 'a'.repeat(32),
      settings: { audience: 'Operations' as const, charts: true, detailed: true, evidence: false },
    }
    const revision = await ok('saveStatement', request)
    expect((await ok('saveStatement', request)).id).toBe(revision.id)
    expect(await ok('statements', period)).toHaveLength(1)
    expect((await ok('open', { review, history: true })).reports).toMatchObject([
      { id: revision.id, month: period.month, settings: { audience: 'Operations' } },
    ])
    expect((await invoke('statement', { ...period, report: revision.id }, 'other')).ok).toBe(false)
    const aggregate = await ok('statement', { ...period, report: revision.id })
    expect(aggregate.sections[0]?.chart?.rows[0]?.missed).toBe(3)
    expect(JSON.stringify(aggregate)).not.toContain('HELP-1')
    expect(
      (
        await invoke('saveStatement', {
          ...request,
          operation: 'b'.repeat(32),
          snapshot: 'c'.repeat(32),
        })
      ).ok,
    ).toBe(false)
    expect(live?.result.monthly[0]).toMatchObject({ missed: 3, open: true, passed: null })
    const alerts = (await ok('welcome', {})).recent[0]?.notices
    expect(alerts?.map((a) => a.event).sort()).toEqual(['health', 'service', 'service'])
    expect((await ok('alertDetails', { review })).map((n) => n.event).sort()).toEqual([
      'miss',
      'risk',
    ])
    vi.setSystemTime(Date.UTC(2027, 0, 1))
    await checkContract(review)
    expect((await ok('alertDetails', { review })).some((a) => a.event === 'breach')).toBe(true)
    flags.denied = true
    await checkContract(review)
    expect(await ok('live', { review })).toBeNull()
    expect((await ok('welcome', {})).recent[0]?.watch?.issue).toBe(true)
    flags.denied = false
    await ok('alerts', { review, watch: active.id, policy: defaultPolicy(false) })
    await schedule()
    expect(jobs).toHaveLength(1)
  } finally {
    vi.useRealTimers()
  }
})
it('resumes an hourly check past a worker batch and only publishes the complete month', async () => {
  const now = Date.UTC(2026, 11, 14, 9)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(now)
    const { review, run } = await fixture()
    const base = { review, run, selected: 0, reason: 'Reviewed', notify: true }
    await ok('decide', { ...base, revision: 0, status: 'approve' })
    await ok('decide', {
      ...base,
      revision: 1,
      status: 'active',
      enrollment: { policy: defaultPolicy(true), until: '2027-12-20' },
    })
    flags.created = now + 60000
    flags.count = 241
    flags.delay = 300
    vi.setSystemTime(now + 6 * 3600000)
    await checkContract(review, undefined, 'scheduled')
    expect(await ok('live', { review })).toBeNull()
    expect((await ok('welcome', {})).recent[0]?.notices).toHaveLength(0)
    let steps = 0
    while (jobs.length) {
      const next = jobs.shift() as unknown as { id: string; cursor: string; origin: 'scheduled' }
      expect(next.origin).toBe('scheduled')
      expect(next.id).toBe(review)
      if (!next.cursor || ++steps > 10) throw Error('Missing monitoring cursor')
      await checkContract(review, next.cursor, next.origin)
    }
    expect(steps).toBeGreaterThan(0)
    const live = await continued('live', { review })
    expect(live?.result.monthly[0]?.missed).toBe(241)
    if (!live) throw Error('Expected a completed check')
    const period = { review, month: '2026-12' }
    const report = await continued('saveStatement', {
      ...period,
      snapshot: live.snapshot.id,
      operation: 'c'.repeat(32),
      settings: { audience: 'Executive', detailed: false, charts: true, evidence: false },
    })
    const doc = await continued('statement', { ...period, report: report.id })
    expect(doc.sections[0]?.chart?.rows[0]?.missed).toBe(241)
    expect((await continued('alertDetails', { review })).map((a) => a.event).sort()).toEqual([
      'miss',
      'risk',
    ])
  } finally {
    vi.useRealTimers()
  }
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
it('follows storage cursors without mixing unrelated review records', async () => {
  for (let i = 0; i < 105; i++) {
    db.set('first:' + i, i)
    db.set('second:' + i, -i)
  }
  expect(await list<number>('first:')).toEqual(Array.from({ length: 105 }, (_, i) => i))
})
it('detects missing chunks and preserves multibyte data', async () => {
  const data = '☀'.repeat(65000)
  await putBlob('example', data, Date.now() + 60000)
  expect(await getBlob('example')).toEqual(data)
  db.delete([...db.keys()][0] ?? '')
  await expect(getBlob('example')).rejects.toThrow('expired')
})
async function continued<K extends Method>(name: K, args: Input<K>) {
  let response = await invoke(name, args)
  let hops = 0
  while (!response.ok && response.code === 'continue' && response.cursor) {
    if (++hops > 40) throw Error('Stalled verification')
    response = await invoke(name, { ...args, __cursor: response.cursor })
  }
  if (!response.ok) throw Error(response.message)
  return response.data
}
it('collects all pages, verifies access across resumptions and exports a 241-request replay', async () => {
  flags.count = 241
  const { review } = await ok('create', { page: '42', version: 1 })
  let step = await ok('start', { review, settings })
  while (!step.snapshot) step = await ok('resume', { review, collection: step.collection })
  expect(step.snapshot.tickets).toHaveLength(241)
  const args = { review, snapshot: step.snapshot.id, scenarios: [current, draft] }
  const first = await invoke('save', args)
  if (first.ok || !first.cursor) throw Error('No cursor')
  expect(
    (await invoke('save', { ...args, __cursor: first.cursor } as typeof args, 'other')).ok,
  ).toBe(false)
  expect(
    (await invoke('save', { ...args, __cursor: first.cursor, scenarios: [current] } as typeof args))
      .ok,
  ).toBe(false)
  const { id: run } = await continued('save', args)
  await calculate({ review, id: run })
  const who = { principal: { accountId: 'owner' } }
  const argsRovo = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  let part = await simulate(argsRovo, who)
  expect(part).toMatchObject({ status: 'continue' })
  if (!part || !('cursor' in part)) throw Error('Missing Rovo cursor')
  expect(
    await simulate({ ...argsRovo, cursor: part.cursor, service: 'Core', minutes: 151 }, who),
  ).toMatchObject({
    status: 'forbidden',
  })
  for (let i = 0; part && 'cursor' in part && i < 16; i++)
    part = await simulate({ ...argsRovo, cursor: part.cursor }, who)
  expect(part).toMatchObject({ observed: 241 })
  const check = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  let chunk = await gatherContext(check, who)
  if (!chunk || !('cursor' in chunk)) throw Error('Missing MCP cursor')
  expect(await simulate({ ...check, minutes: 150, cursor: chunk.cursor }, who)).toMatchObject({
    status: 'forbidden',
  })
  for (let i = 0; chunk && 'cursor' in chunk && i < 16; i++)
    chunk = await gatherContext({ ...check, cursor: chunk.cursor }, who)
  expect(chunk).toMatchObject({ observed: 241, monthly: [{ missed: 241 }] })
  const ready = await continued('result', { review, run })
  expect(ready?.results[1]?.monthly[0]).toMatchObject({ covered: 241, missed: 241 })
  const saved = await continued('report', {
    review,
    run,
    operation: crypto.randomUUID(),
    settings: { audience: 'Executive', charts: true, evidence: true, detailed: false },
  })
  expect(
    (await continued('export', { review, report: saved.id })).ready.analysis.snapshot.tickets,
  ).toHaveLength(241)
  flags.denied = true
  expect((await invoke('result', { review, run })).ok).toBe(false)
})
it('queues once, verifies the owner, rechecks Jira, and binds projections to deadlines and the saved evidence', async () => {
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-14T12:00Z'))
  try {
    flags.rateFields = flags.series = true
    flags.count = 183
    flags.created = Date.parse('2026-06-01T09:00Z')
    const { review } = await ok('create', { page: '42', version: 1 })
    let step = await ok('start', {
      review,
      settings: { ...settings, scope: { ...settings.scope, from: '2026-06' } },
    })
    while (!step.snapshot) step = await ok('resume', { review, collection: step.collection })
    const proposal = { label: 'Proposal', limits: [{ service: 'Core', minutes: 15 }], target: 9500 }
    const { id: run } = await continued('save', {
      review,
      snapshot: step.snapshot.id,
      scenarios: [proposal],
    })
    await calculate({ review, id: run })
    jobs.length = 0
    const plan = {
      goal: 90,
      shifts: [{ days: [1, 2, 3, 4, 5, 6, 7], start: 540, end: 600, people: 1 }],
      closed: [],
      handling: [{ service: 'Core' }],
    }
    const offer = { ...proposal, label: 'Counteroffer', limits: [{ service: 'Core', minutes: 20 }] }
    const args = { review, run, plan, offer }
    await ok('invite', { review, account: 'reader', remove: false })
    expect((await invoke('forecast', args, 'reader')).ok).toBe(false)
    expect((await invoke('forecast', { ...args, plan: { ...plan, goal: 101 } })).ok).toBe(false)
    await expect(
      continued('forecast', { ...args, offer: { ...offer, metric: 'resolution' } }),
    ).rejects.toThrow('Only change')
    const { id } = await continued('forecast', args)
    expect((await continued('forecast', args)).id).toBe(id)
    expect(jobs).toHaveLength(1)
    const job = jobs[0] as ForecastJob
    expect(job).toEqual({ kind: 'forecast', review, id })
    const poll = { review, run, id }
    expect(await ok('projection', poll)).toEqual({ id })
    await runForecast(job)
    await runForecast(job)
    expect((await invoke('projection', poll, 'reader')).ok).toBe(false)
    const completed = await continued('projection', poll)
    expect(completed.output).toMatchObject({
      result: { rows: [{ options: [{ successes: 0 }] }, { options: [{ successes: 1000 }] }] },
    })
    expect((await continued('result', { review, run }))?.roster).toEqual(plan)
    expect(await continued('forecast', args)).toEqual(completed)
    const latest = await continued('forecast', { review, run, plan })
    expect(latest.id).not.toBe(id)
    await runForecast(jobs[1] as ForecastJob)
    const report = {
      review,
      run,
      operation: crypto.randomUUID(),
      forecast: latest.id,
      settings: {
        audience: 'Operations' as const,
        charts: false,
        evidence: false,
        detailed: false,
      },
    }
    await expect(continued('report', { ...report, forecast: id })).rejects.toThrow('saved terms')
    const pinned = await continued('report', report)
    expect(pinned.outlook?.heading).toBe('January 2027 forecast')
    expect(pinned.outlook?.lines.join(' ')).toContain('No tested schedule')
    const external = await continued('report', {
      ...report,
      operation: crypto.randomUUID(),
      settings: { ...report.settings, audience: 'Negotiation' },
    })
    expect(external.outlook).toBeUndefined()
    expect((await continued('export', { review, report: pinned.id })).report.outlook).toEqual(
      pinned.outlook,
    )
    await continued('forecast', { review, run, plan: { ...plan, goal: 80 } })
    flags.updated = 'changed'
    await expect(continued('projection', poll)).rejects.toThrow('Jira data changed')
    flags.updated = 'stable'
    flags.denied = true
    await expect(continued('projection', poll)).rejects.toThrow()
    flags.denied = false
    const decision = {
      review,
      run,
      revision: 0,
      selected: 0,
      status: 'approve' as const,
      reason: 'Confirmed terms',
      notify: true,
    }
    await continued('decide', decision)
    const activation = {
      ...decision,
      status: 'active' as const,
      revision: 1,
      follow: { id },
      enrollment: { policy: defaultPolicy(true), until: '2027-12-01' },
    }
    await expect(
      continued('decide', { ...activation, follow: { id: '0'.repeat(64) } }),
    ).rejects.toThrow('Refresh the staffing')
    await continued('decide', activation)
    flags.count = 31
    flags.created = Date.parse('2026-12-01T09:00Z')
    clock.mockReturnValue(Date.parse('2027-01-01T12:00Z'))
    await checkContract(review)
    const first = await continued('live', { review })
    expect(first?.snapshot.tickets).toHaveLength(17)
    expect(first?.forecast?.previous).toBeUndefined()
    expect(first?.forecast?.next).toMatchObject({ month: '2027-02', volume: { median: 28 } })
    expect(JSON.stringify(first?.forecast)).not.toContain('HELP-')
    // Add January requests without moving the December IDs into a new month.
    flags.count = 62
    clock.mockReturnValue(Date.parse('2027-02-01T12:00Z'))
    await checkContract(review)
    await checkContract(review)
    const second = await continued('live', { review })
    expect(second?.forecast).toMatchObject({
      previous: {
        month: '2027-01',
        volume: { median: 31 },
        actual: 31,
        regular: { median: 0 },
        rate: 0,
      },
      next: { month: '2027-03', volume: { median: 31 } },
    })
    // February has no new requests. January is still in the rolling window.
    clock.mockReturnValue(Date.parse('2027-03-01T12:00Z'))
    await checkContract(review)
    const third = await continued('live', { review })
    expect(third?.forecast?.previous?.actual).toBe(0)
    expect(third?.forecast?.problem).toContain('unpredictable')
    expect(third?.forecast?.next).toBeUndefined()
    await ok('remove', { review })
    const pending = jobs[2] as ForecastJob
    await runForecast(pending)
    expect(db.has(keyFor(review, 'forecast:' + pending.id))).toBe(false)
    expect((await invoke('projection', poll)).ok).toBe(false)
    for (let i = 0; i < 12 && db.has('erase:' + review); i++) await cleanup()
    expect((await list(keyFor(review, ''))).length).toBe(0)
  } finally {
    clock.mockRestore()
  }
})
it('stops repeated Jira cursors instead of publishing incomplete counts', async () => {
  flags.count = 201
  flags.repeated = true
  const { review } = await ok('create', { page: '42', version: 1 })
  expect(await invoke('start', { review, settings })).toMatchObject({ ok: false, code: 'retry' })
})
it('stores evidence above the previous three megabyte ceiling', async () => {
  const data = 'Jira ☀'.repeat(500000)
  await putBlob('large', data, Date.now() + 60000)
  expect((await getBlob<string>('large')).length).toBe(data.length)
})
it('rechecks access on each compressed response fragment and rejects cursor reuse by another user', async () => {
  const input = { review: 'test' }
  const data = { text: randomBytes(1200000).toString('base64') }
  const authorize = vi.fn(async () => true)
  const execute = vi.fn(async () => data)
  const read = (cursor?: string, actor = 'owner') =>
    transfer(actor, 'result', input, cursor, authorize, execute)
  let fragment = await read()
  if (fragment.ok || !fragment.cursor) throw Error('Large result missing cursor')
  const originalCursor = fragment.cursor
  await expect(read(fragment.cursor, 'other')).rejects.toThrow()
  const parts: string[] = []
  while (!fragment.ok && fragment.code === 'part' && fragment.part) {
    parts.push(fragment.part)
    if (!fragment.cursor) break
    fragment = await read(fragment.cursor)
  }
  expect(authorize).toHaveBeenCalledTimes(parts.length)
  authorize.mockResolvedValueOnce(false)
  await expect(read(originalCursor)).rejects.toThrow()
  expect(execute).toHaveBeenCalledTimes(1)
  expect(JSON.parse(gunzipSync(Buffer.from(parts.join(''), 'base64')).toString())).toEqual(data)
})
function mockTool(name: string, args: object) {
  vi.mocked(chat).mockResolvedValueOnce({
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          role: 'assistant',
          content: '',
          tool_calls: [
            { type: 'function', index: 0, id: 'call', function: { name, arguments: args } },
          ],
        },
      },
    ],
  })
}
it('keeps the private source intact while protecting the model, its cache and Rovo', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const text = 'May Okafor must provide a first public reply within 2 hours for Muwa Technologies.'
  const email = 'may@example.org'
  const { review } = await ok('intake', {
    documents: [
      { kind: 'file', title: 'May Okafor.pdf', text },
      { kind: 'text', title: 'Contacts', text: 'Email ' + email + ' or phone +234 803 555 0198.' },
    ],
  })
  const filter = privacy.reviewFilter(review)
  const quote = filter.mask(text)
  const customer = filter.mask('Muwa Technologies')
  const term = { kind: 'reply', passage: 'p1', quote, minutes: 120, subject: 'Public replies' }
  mockTool('read_contract', { summary: 'First reply commitment.', terms: [term], customer })
  const input = { review, offset: 0 }
  for (let i = 0; i < 2; i++) {
    const result = await ok('interpret', input)
    expect(result.reading).toMatchObject({
      terms: [{ ...term, quote: text }],
      customer: 'Muwa Technologies',
    })
    expect(result.projects).toEqual([{ key: 'HELP', name: 'Help Desk' }])
  }
  expect(chat).toHaveBeenCalledOnce()
  const prompt = JSON.stringify(vi.mocked(chat).mock.calls)
  expect(prompt).toContain(quote)
  expect(prompt).not.toContain('Help Desk')
  const cache = [...db].filter(([key]) => key.includes('assistant:'))
  expect(cache).toHaveLength(1)
  const args = { result_url: '/apps/123/reviews/' + review }
  const rovo = await readContract(args, { principal: { accountId: 'owner' } })
  expect(rovo).toMatchObject({
    passages: [{ text: quote }, { text: expect.stringContaining('[EMAIL_') }],
  })
  expect(JSON.stringify([prompt, cache, rovo])).not.toMatch(/Okafor|Muwa|may@|555 0198/)
  expect(await readContract(args, { principal: { accountId: 'other' } })).toMatchObject({
    status: 'forbidden',
  })
  expect((await ok('open', { review })).source.passages[0]?.text).toBe(text)
})
it('leaves authorised review access intact and skips the model when filtering fails', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const { review, run } = await fixture()
  const failure = vi.spyOn(privacy, 'modelInput').mockImplementation(() => {
    throw Error('Private value should not reach the caller')
  })
  try {
    const answer = await ok('interpret', { review, offset: 0 })
    expect(answer.reading).toBeUndefined()
    expect(answer.problem).not.toContain('Private value')
    expect(
      (await invoke('chat', { review, run, prompt: 'What if Core had three hours?' })).ok,
    ).toBe(false)
    expect(chat).not.toHaveBeenCalled()
    expect((await ok('result', { review, run }))?.results[1]?.monthly[0]?.missed).toBe(1)
  } finally {
    failure.mockRestore()
  }
})
it('rejects fabricated privacy references and never sends the original as a fallback', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const { review } = await ok('intake', {
    documents: [
      { kind: 'text', title: 'Agreement', text: 'Alice Jones must reply within 2 hours.' },
    ],
  })
  mockTool('read_contract', {
    summary: 'Reply terms',
    terms: [
      {
        kind: 'reply',
        passage: 'p1',
        quote: '[PERSON_UNKNOWN] must reply within 2 hours.',
        minutes: 120,
        subject: 'Replies',
      },
    ],
  })
  const result = await ok('interpret', { review, offset: 0 })
  expect(result.problem).toBeTruthy()
  expect(result.reading).toBeUndefined()
  expect(chat).toHaveBeenCalledOnce()
  expect(JSON.stringify(vi.mocked(chat).mock.calls)).not.toMatch(/Alice|Jones/)
})
it('uses protected chat quotes while verifying the proposed duration against the private question', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const { review, run } = await fixture()
  const prompt = 'What if Jane Smith at jane@example.org asked for Core within 3 hours?'
  const change = { quote: privacy.reviewFilter(review).mask(prompt), minutes: 180, service: 'Core' }
  mockTool('review_question', { intent: 'simulate', changes: [change] })
  expect(await ok('chat', { review, run, prompt })).toMatchObject({
    changes: [{ minutes: 180, service: 'Core' }],
  })
  expect(JSON.stringify(vi.mocked(chat).mock.calls)).not.toMatch(/Jane|Smith|jane@/)
})
it('round trips service aliases through MCP and Rovo without returning personal labels', async () => {
  const { review, run } = await fixture()
  const key = keyFor(review, 'ready:' + run)
  const ready = await getBlob<Ready>(key)
  const name = 'Jane Smith'
  for (const terms of [...ready.analysis.scenarios, ...ready.results.map((r) => r.terms)]) {
    for (const l of terms.limits) if (l.service === 'Integrations') l.service = name
  }
  await putBlob(key, ready, ready.expires)
  const service = privacy.reviewFilter(review).mask(name)
  const who = { principal: { accountId: 'owner' } }
  const link = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  const args = { result_url: '/apps/123/reviews/' + review + '/runs/' + run }
  const scoped = await gatherContext(link, who)
  expect(scoped).toMatchObject({ services: [{ service: 'Core' }, { service }] })
  const context = await gatherContext(args, who)
  expect(context).toEqual(scoped)
  const result = await optimize({ ...args, service, times: '180' }, who)
  expect(result).toMatchObject({ service })
  const tested = await optimize({ ...link, service, times: '180' }, who)
  expect(tested).toMatchObject({ service })
  const compared = await simulate(args, who)
  expect(compared).toMatchObject({
    monthly: [{ services: [{}, { service }] }, { services: [{}, { service }] }],
  })
  expect(JSON.stringify([scoped, context, result, tested, compared])).not.toContain(name)
})
it('decodes structured and JSON encoded responses without parsing document strings or guessing types', () => {
  const data = { terms: [{ quote: '{"term":true}', target: 0, working: false, minutes: 120 }] }
  expect(decode(data)).toEqual(data)
  expect(decode(JSON.stringify({ ...data, project: null, customer: '' }))).toEqual(data)
  expect(decode('invalid JSON')).toBeUndefined()
  expect(decode('[]')).toBeUndefined()
})
const reading: import('@/shared/insights').Reading = {
  summary: 'Support response terms',
  terms: [
    {
      passage: 'p1',
      quote: 'First reply within 2 hours',
      minutes: 120,
      kind: 'reply',
      subject: 'Support',
    },
  ],
}
const brief = {
  impact: 'Public replies missed the deadline.',
  evidence: 'Review late replies.',
  negotiation: 'Discuss a longer response window.',
  operations: 'Check staffing coverage.',
  executive: 'Revisit the proposed deadline.',
  focus: 'missed',
  month: '2026-11',
}
it('returns current findings with verified owner results only, without invoking the model', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const { review, run } = await fixture()
  const key = adviceKey(review, run)
  const input = { review, run }
  expect((await ok('result', input))?.brief).toBeUndefined()
  db.set(key, { brief, expires: Date.now() + 60000 })
  expect((await ok('result', input))?.brief).toEqual(brief)
  await ok('invite', { review, account: 'reader', remove: false })
  expect(await ok('result', input, 'reader')).not.toHaveProperty('brief')
  vi.stubEnv('TZU_AI', '')
  expect(await ok('result', input)).not.toHaveProperty('brief')
  vi.stubEnv('TZU_AI', 'development')
  db.set(key, { brief, expires: Date.now() - 1 })
  expect(await ok('result', input)).not.toHaveProperty('brief')
  db.set(key, { brief, expires: Date.now() + 60000 })
  flags.denied = true
  expect((await invoke('result', input)).ok).toBe(false)
  expect(chat).not.toHaveBeenCalled()
})
it('keeps first public reply and resolution findings separate', () => {
  expect(() => validateMeasure([draft], ['No verified reply or resolution by cutoff.'])).toThrow(
    /unmeasured/,
  )
  expect(() =>
    validateMeasure([{ ...draft, metric: 'resolution' }], ['Check first response times.']),
  ).toThrow(/unmeasured/)
  expect(() => validateMeasure([draft], ['Verify public reply classification.'])).not.toThrow()
  expect(() =>
    validateMeasure(
      [{ ...draft, metric: 'resolution' }, current],
      ['The clocks cover resolution and first reply.'],
    ),
  ).not.toThrow()
})
it('presents supported AI terms, maps actual services and saves a reviewed report with advice', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const { review, run, input } = await fixture()
  mockTool('read_contract', JSON.stringify({ ...reading, project: 'HELP' }) as unknown as object)
  expect((await ok('interpret', { review, offset: 0 })).reading).toEqual(reading)
  expect((await ok('interpret', { review, offset: 0 })).reading).toEqual(reading)
  expect(chat).toHaveBeenCalledTimes(1)
  expect(vi.mocked(chat).mock.calls[0]?.[0].model).toBe('claude-sonnet-5-5')
  const row = { service: 'Core', minutes: 120, passage: 'p1', reason: 'All requests.' }
  mockTool('match_services', { matches: [row] })
  expect(await ok('match', { review, snapshot: input.snapshot })).toMatchObject({
    mapping: { matches: [row] },
  })
  mockTool('investigate_impact', { ...brief, alternative: { service: 'Other', minutes: 100 } })
  db.set(keyFor(review, 'advice:' + run), {
    brief: { ...brief, impact: 'Old Haiku assessment.' },
    expires: Date.now() + 100000,
  })
  const analysis = await ok('analyze', { review, run })
  expect(analysis.brief).toEqual(brief)
  expect((await ok('analyze', { review, run })).brief).toEqual(brief)
  expect(chat).toHaveBeenCalledTimes(3)
  mockTool('write_report', { summary: 'Check coverage before agreeing.' })
  const report = await ok('report', {
    review,
    run,
    operation: crypto.randomUUID(),
    settings: { audience: 'Operations', charts: false, detailed: false, evidence: true },
  })
  expect(report.insight).toBe('Check coverage before agreeing.')
  expect((await ok('export', { review, report: report.id })).report.insight).toBe(report.insight)
  mockTool('write_negotiation', { summary: 'Can we agree on a longer reply deadline?' })
  const external = await ok('report', {
    review,
    run,
    operation: crypto.randomUUID(),
    settings: { audience: 'Negotiation', charts: false, detailed: false, evidence: false },
  })
  expect(external.insight).toBe('Can we agree on a longer reply deadline?')
  const publicPrompt = vi.mocked(chat).mock.calls.at(-1)?.[0].messages[1]?.content
  expect(String(publicPrompt)).not.toMatch(
    /Core|Do not retain|gaps|late|month|assumption|costs|HELP/,
  )
  expect(JSON.stringify(vi.mocked(chat).mock.calls)).not.toContain('Do not retain')
  expect(
    vi.mocked(chat).mock.calls.every(([request]) => request.model === 'claude-sonnet-5-5'),
  ).toBe(true)
  flags.denied = true
  expect((await invoke('analyze', { review, run })).ok).toBe(false)
})
it('rejects invented citations, invented scores, unknown services and unapproved AI access', async () => {
  const { review, run, input } = await fixture()
  expect((await ok('interpret', { review, offset: 0 })).problem).toMatch(/off/)
  vi.stubEnv('TZU_AI', 'development')
  expect((await invoke('interpret', { review, offset: 0 }, 'other')).ok).toBe(false)
  expect(chat).not.toHaveBeenCalled()
  mockTool('read_contract', {
    ...reading,
    terms: [{ ...reading.terms[0], quote: 'Made up wording' }],
  })
  expect((await ok('interpret', { review, offset: 0 })).reading).toBeUndefined()
  mockTool('investigate_impact', { ...brief, impact: 'There is no verified resolution.' })
  expect((await ok('analyze', { review, run })).brief).toBeUndefined()
  const prompt = vi.mocked(chat).mock.calls.at(-1)?.[0]
  expect(JSON.stringify(prompt)).toContain('missesWithoutVerifiedPublicReply')
  expect(JSON.stringify(prompt)).not.toMatch(/resolution/i)
  mockTool('investigate_impact', { ...brief, impact: '99% on time.' })
  expect((await ok('analyze', { review, run })).brief).toBeUndefined()
  mockTool('match_services', {
    matches: [{ service: 'Wrong', passage: 'p1', minutes: 120, reason: 'Guess.' }],
  })
  expect((await ok('match', { review, snapshot: input.snapshot })).mapping).toBeUndefined()
  mockTool('read_contract', reading)
  expect((await ok('interpret', { review, offset: 0 })).reading).toEqual(reading)
  mockTool('investigate_impact', brief)
  expect((await ok('analyze', { review, run })).brief).toEqual(brief)
  mockTool('match_services', { matches: [] })
  expect((await ok('match', { review, snapshot: input.snapshot })).mapping).toEqual({ matches: [] })
  expect((await ok('result', { review, run }))?.results[0]?.monthly[0]?.met).toBe(1)
})
const budgetHead = 'ai:dev:budget:head'
const productionHead = 'ai:prod:budget:head'
it('uses one trial allowance, then only refills confirmed paid sites each UTC month', () =>
  fixedDate(async (change) => {
    vi.stubEnv('TZU_AI', 'marketplace')
    flags.environment = 'PRODUCTION'
    await expect(reserve()).rejects.toThrow('AI is off')
    flags.license = { active: false, isEvaluation: false }
    await expect(reserve()).rejects.toThrow('AI is off')
    flags.license = { active: true, isEvaluation: true }
    for (let i = 0; i < 5; i++) await reserve()
    change('2027-01-31T23:59:50Z')
    flags.license = { active: true }
    await expect(reserve()).rejects.toThrow('budget')
    flags.license = { active: true, isEvaluation: false }
    const settle = await reserve()
    for (let i = 1; i < 20; i++) await reserve()
    await expect(reserve()).rejects.toThrow('budget')
    change('2027-02-01T00:00:01Z')
    await reserve()
    await settle({ input_tokens: 2500, output_tokens: 100 })
    expect(db.get('ai:paid:2027-01:head')).toMatchObject({ used: 1_906_000 })
    expect(db.get('ai:paid:2027-02:head')).toMatchObject({ used: 100_000 })
    expect(db.get('ai:trial:budget:head')).toMatchObject({ used: 500_000 })
    expect(db.has(productionHead)).toBe(false)
    flags.license = { active: true, isEvaluation: true }
    await expect(reserve()).rejects.toThrow('budget')
    flags.environment = 'DEVELOPMENT'
    await expect(reserve()).rejects.toThrow('AI is off')
  }))
it('requires matching environment and AI configuration before sending any text', async () => {
  const { review } = await ok('create', { page: '42', version: 1 })
  for (const [environment, setting] of [
    ['PRODUCTION', ''],
    ['PRODUCTION', 'development'],
    ['DEVELOPMENT', 'production'],
    ['STAGING', 'production'],
    ['STAGING', 'staging'],
  ] as const) {
    flags.environment = environment
    vi.stubEnv('TZU_AI', setting)
    expect((await ok('interpret', { review, offset: 0 })).problem).toContain('AI is off')
    await expect(reserve()).rejects.toThrow('AI is off')
  }
  expect(chat).not.toHaveBeenCalled()
  expect(db.has(productionHead)).toBe(false)
  expect(db.has(budgetHead)).toBe(false)
})
it('shares a two-dollar lifetime allowance across production reviews with no calendar refill', () =>
  fixedDate(async (change) => {
    flags.environment = 'PRODUCTION'
    vi.stubEnv('TZU_AI', 'production')
    for (let i = 0; i < 20; i++) {
      const { review } = await ok('create', { page: '42', version: 1 })
      mockTool('read_contract', reading)
      expect((await ok('interpret', { review, offset: 0 })).reading).toEqual(reading)
    }
    expect(db.has(budgetHead)).toBe(false)
    expect(db.get(productionHead)).toMatchObject({ used: 2_000_000 })
    change('2027-03-01T10:00Z')
    const { review } = await ok('create', { page: '42', version: 1 })
    expect((await ok('interpret', { review, offset: 0 })).problem).toContain('budget')
    expect(chat).toHaveBeenCalledTimes(20)
  }))
it('reserves the last production call once and only releases verified unused tokens', async () => {
  flags.environment = 'PRODUCTION'
  vi.stubEnv('TZU_AI', 'production')
  db.set(productionHead, { revision: 10, used: 1_900_000, pending: [] })
  const both = await Promise.allSettled([reserve(), reserve()])
  const accepted = both.filter((r) => r.status === 'fulfilled')
  expect(accepted).toHaveLength(1)
  expect(db.get(productionHead)).toMatchObject({ used: 2_000_000 })
  const settle = accepted[0]?.value
  if (!settle) throw Error('Expected one production reservation')
  await settle({ input_tokens: 2500, output_tokens: 100 })
  await settle({ input_tokens: 2500, output_tokens: 100 })
  expect(db.get(productionHead)).toMatchObject({ used: 1_906_000, pending: [] })
  await expect(reserve()).rejects.toThrow('budget')
})
it('charges only reported Sonnet usage once and carries earlier test reservations forward', async () => {
  vi.stubEnv('TZU_AI', 'development')
  db.set('ai:dev:budget:recent', 8)
  const settle = await reserve()
  expect(db.get(budgetHead)).toMatchObject({ used: 300000, pending: [1] })
  await settle({ input_tokens: 10000, output_tokens: 1000 })
  await settle({ input_tokens: 10000, output_tokens: 1000 })
  expect(db.get(budgetHead)).toMatchObject({ used: 230000, pending: [] })
  const fail = await reserve()
  await fail({ input_tokens: 1 })
  expect(db.get(budgetHead)).toMatchObject({ used: 330000 })
})
it('shares a single remaining reservation between concurrent reviews and recovers from a stale head', async () => {
  vi.stubEnv('TZU_AI', 'development')
  db.set(budgetHead, { revision: 12, used: 9_890_000, pending: [] })
  const both = await Promise.allSettled([reserve(), reserve()])
  expect(both.filter((r) => r.status === 'rejected')).toHaveLength(1)
  const success = both.find((r) => r.status === 'fulfilled')
  if (success?.status !== 'fulfilled') throw Error('No reservation')
  const before = db.get(budgetHead)
  await success.value({ input_tokens: 2000, output_tokens: 200 })
  expect(db.get(budgetHead)).toMatchObject({ used: 9_896_000 })
  db.set(budgetHead, before)
  await reserve()
  expect(db.get(budgetHead)).toMatchObject({ used: 9_996_000 })
  await expect(reserve()).rejects.toThrow('budget')
})
it('uses reported token costs to allow more than a hundred small calls', async () => {
  vi.stubEnv('TZU_AI', 'development')
  for (let i = 0; i < 101; i++) {
    const settle = await reserve()
    await settle({ input_tokens: 1000, output_tokens: 200 })
  }
  expect(db.get(budgetHead)).toMatchObject({ used: 404000, pending: [] })
})
it('stops at ten dollars when every request consumes its entire reservation', async () => {
  vi.stubEnv('TZU_AI', 'development')
  for (let i = 0; i < 100; i++) {
    const { review } = await ok('create', { page: '42', version: 1 })
    mockTool('read_contract', reading)
    await ok('interpret', { review, offset: 0 })
  }
  const { review } = await ok('create', { page: '42', version: 1 })
  expect((await ok('interpret', { review, offset: 0 })).problem).toContain('budget')
  expect(chat).toHaveBeenCalledTimes(100)
  expect(db.get(budgetHead)).toMatchObject({ used: 10_000_000 })
})

const staffPlan = { pool: 'Desk', currency: 'USD', hourly: 30, hours: 40, capacity: 60, base: 9000 }
const confirmed = {
  label: 'Proposal',
  limits: [{ service: 'Core', minutes: 180 }],
  target: 9500,
  staffing: staffPlan,
}
async function savedTerms(scope = settings.scope, terms = confirmed, actor = 'owner') {
  const { review } = await ok('create', { page: '42', version: 1 }, actor)
  const { snapshot } = await ok('start', { review, settings: { ...settings, scope } }, actor)
  if (!snapshot) throw Error('No history')
  const { id: run } = await ok('save', { review, snapshot: snapshot.id, scenarios: [terms] }, actor)
  const args = {
    review,
    run,
    selected: 0,
    reason: 'Internal margin note',
    status: 'approve' as const,
    revision: 0,
  }
  return { review, run, snapshot, args }
}
async function fixedDate(cb: (change: (date: string) => void) => Promise<void>) {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.parse('2026-12-14T12:00Z'))
    await cb((s) => vi.setSystemTime(Date.parse(s)))
  } finally {
    vi.useRealTimers()
  }
}
const activateTerms = (args: Input<'decide'>, actor = 'owner') =>
  ok(
    'decide',
    {
      ...args,
      revision: 1,
      status: 'active',
      enrollment: { policy: defaultPolicy(true), until: '2027-10-01' },
    },
    actor,
  )
it('runs, recovers and monitors resolution from Jira dates without authors or comments', () =>
  fixedDate(async (change) => {
    flags.anonymous = true
    const { review } = await ok('intake', {
      documents: [{ kind: 'text', title: 'Resolution', text: 'Resolve 95% within 3 hours.' }],
    })
    const scope = { ...settings.scope, support: [], bots: [] }
    const input = { ...settings, scope, resolutionOnly: true as const }
    expect((await invoke('start', { review, settings: { ...settings, scope } })).ok).toBe(false)
    expect(
      (await invoke('start', { review, settings: { ...input, scope: settings.scope } })).ok,
    ).toBe(false)
    const { snapshot } = await ok('start', { review, settings: input })
    if (!snapshot) throw Error('Missing resolution history')
    expect(snapshot.tickets[0]).toMatchObject({
      events: [],
      complete: false,
      resolved: epoch + 60000,
    })
    const terms = { ...confirmed, metric: 'resolution' as const }
    const save = { review, snapshot: snapshot.id }
    for (const scenarios of [[confirmed], [terms, { ...confirmed, label: 'First reply' }]]) {
      expect(await invoke('save', { ...save, scenarios })).toMatchObject({
        ok: false,
        message: expect.stringMatching(/responders/i),
      })
    }
    const { id: run } = await ok('save', { ...save, scenarios: [terms] })
    expect((await ok('result', { review, run }))?.results[0]?.rows[0]?.status).toBe('met')
    expect(await ok('recover', { review, run })).toMatchObject({ resolutionOnly: true, scope })
    const args = {
      review,
      run,
      selected: 0,
      reason: 'Confirmed clock',
      status: 'approve' as const,
      revision: 0,
    }
    await ok('decide', args)
    await activateTerms(args)
    flags.created = Date.parse('2026-12-15T09:00Z')
    change('2026-12-16T12:00Z')
    await checkContract(review)
    expect((await ok('live', { review }))?.result.rows[0]?.status).toBe('met')
    expect(flags.commentCalls).toBe(0)
    flags.denied = true
    expect((await invoke('result', { review, run })).ok).toBe(false)
  }))
it('forecasts six months of Jira resolutions without comments and updates the forecast after activation', () =>
  fixedDate(async (change) => {
    flags.anonymous = flags.series = true
    flags.count = 183
    flags.created = Date.parse('2026-06-01T09:00Z')
    const { review } = await ok('intake', {
      documents: [{ kind: 'text', title: 'Resolution', text: 'Resolve 95% within 30 minutes.' }],
    })
    const scope = { ...settings.scope, from: '2026-06', support: [], bots: [] }
    let step = await ok('start', { review, settings: { ...settings, scope, resolutionOnly: true } })
    while (!step.snapshot) step = await ok('resume', { review, collection: step.collection })
    expect(step.snapshot.tickets).toHaveLength(183)
    expect(step.snapshot.tickets.every((t) => !t.complete && !t.events.length)).toBe(true)
    const { id: run } = await continued('save', {
      review,
      snapshot: step.snapshot.id,
      scenarios: [
        {
          label: 'Proposal',
          metric: 'resolution',
          limits: [{ service: 'Core', minutes: 30 }],
          target: 9500,
        },
      ],
    })
    await calculate({ review, id: run })
    jobs.length = 0
    const plan = {
      goal: 90,
      shifts: [{ days: [1, 2, 3, 4, 5, 6, 7], start: 540, end: 600, people: 1 }],
      closed: [],
      handling: [{ service: 'Core', minutes: 20 }],
    }
    const { id } = await continued('forecast', { review, run, plan })
    await runForecast(jobs[0] as ForecastJob)
    const outcome = await continued('projection', { review, run, id })
    expect(outcome.output).toMatchObject({
      result: {
        demand: { month: '2027-01', requests: { median: 31 } },
        rows: [{ options: [{ successes: 1000 }] }],
      },
    })
    const args = {
      review,
      run,
      selected: 0,
      reason: 'Confirmed clock',
      status: 'approve' as const,
      revision: 0,
      notify: true,
    }
    await continued('decide', args)
    await continued('decide', {
      ...args,
      status: 'active',
      revision: 1,
      follow: { id },
      enrollment: { policy: defaultPolicy(true), until: '2027-12-01' },
    })
    flags.count = 31
    flags.created = Date.parse('2026-12-01T09:00Z')
    change('2027-01-01T12:00Z')
    await checkContract(review, undefined, 'scheduled')
    const live = await continued('live', { review })
    expect(live?.snapshot.tickets).toHaveLength(17)
    expect(live?.forecast?.next).toMatchObject({ month: '2027-02', volume: { median: 28 } })
    expect(flags.commentCalls).toBe(0)
  }))
it('distinguishes closed months without requests from incomplete evidence', () =>
  fixedDate(async () => {
    const { args, review, run } = await savedTerms({ ...settings.scope, from: '2026-10' })
    expect((await ok('result', { review, run }))?.results[0]?.monthly.map((m) => m.passed)).toEqual(
      [null, true],
    )
    expect((await ok('decide', args)).status).toBe('approve')
    const open = await savedTerms({ ...settings.scope, through: '2026-12' })
    expect((await invoke('decide', open.args)).ok).toBe(false)
  }))
it('rechecks the full Jira set and versions for approval and activation without forecast tracking', () =>
  fixedDate(async () => {
    const { args } = await savedTerms()
    flags.count = 2
    await expect(ok('decide', args)).rejects.toThrow('request list changed')
    flags.count = 1
    flags.updated = 'changed'
    await expect(ok('decide', args)).rejects.toThrow('evidence changed')
    flags.updated = 'stable'
    await ok('decide', args)
    flags.updated = 'changed again'
    await expect(activateTerms(args)).rejects.toThrow('evidence changed')
  }))
it('enforces granular grants on both saved scenarios and replay results', () =>
  fixedDate(async () => {
    const { review, run, args } = await savedTerms()
    await ok('decide', args)
    const invite = { review, account: 'reader', remove: false }
    await ok('invite', invite)
    const read = () => ok('result', { review, run }, 'reader')
    const state = await read()
    expect(state?.analysis.scenarios[0]?.staffing).toBeUndefined()
    expect(state?.results[0]?.terms.staffing).toBeUndefined()
    expect(state?.decisions).toEqual([])
    expect(
      JSON.stringify(
        await simulate(
          { result_url: '/apps/123/reviews/' + review + '/runs/' + run },
          { principal: { accountId: 'reader' } },
        ),
      ),
    ).not.toContain('estimatedMonthlyCost')
    await ok('invite', { ...invite, grants: ['contract', 'evidence', 'finance'] })
    const result_url = '/apps/123/reviews/' + review + '/runs/' + run
    const who = { principal: { accountId: 'reader' } }
    const financial = await simulate({ result_url }, who)
    expect(financial).toMatchObject({ monthly: [{ currency: staffPlan.currency }] })
    expect(JSON.stringify(financial)).not.toMatch(/hourly|staffing|payroll|accountId|pool|tickets/)
    expect(await generateReport({ result_url }, who)).toMatchObject({ status: 'forbidden' })
    expect(await ok('readers', { review })).toEqual([
      { account: 'reader', grants: ['contract', 'evidence', 'finance'] },
    ])
    expect((await invoke('readers', { review }, 'reader')).ok).toBe(false)
    expect((await invoke('readers', { review }, 'stranger')).ok).toBe(false)
    expect((await read())?.results[0]?.terms.staffing).toEqual(staffPlan)
    await ok('invite', { ...invite, grants: ['contract', 'evidence', 'decisions'] })
    expect((await read())?.decisions[0]?.reason).toBe(args.reason)
    expect((await read())?.results[0]?.terms.staffing).toBeUndefined()
    await ok('invite', { ...invite, grants: ['contract'] })
    expect((await ok('open', { review }, 'reader')).runs).toEqual([])
    await expect(read()).rejects.toThrow('Access')
  }))
it('retains signed decisions and exportable reports after the short replay lifetime with access rechecks', () =>
  fixedDate(async (change) => {
    const { review, run, args } = await savedTerms()
    const doc = await ok('report', {
      review,
      run,
      operation: '0123456789abcdef01234567',
      settings: { audience: 'Executive', detailed: false, charts: true, evidence: false },
    })
    await ok('decide', args)
    await activateTerms(args)
    change('2027-02-16T12:00Z')
    expect((await ok('open', { review })).runs).toContain(run)
    expect((await ok('result', { review, run }))?.decisions.map((d) => d.status)).toEqual([
      'approve',
      'active',
    ])
    const archived = await ok('export', { review, report: doc.id })
    expect(archived.report.id).toBe(doc.id)
    expect(archived.ready.published?.id).toBe(doc.id)
    const more = await ok('report', {
      review,
      run,
      operation: 'f'.repeat(32),
      settings: doc.settings,
      decision: 2,
    })
    expect(more.revision).toBeGreaterThan(doc.revision)
    flags.denied = true
    expect((await invoke('export', { review, report: doc.id })).ok).toBe(false)
  }))

it('follows a pending December request through a February deadline and publishes exactly one breach', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms(settings.scope, {
      ...confirmed,
      limits: [{ service: 'Core', minutes: 45 * 24 * 60 }],
    })
    await ok('decide', args)
    await activateTerms(args)
    flags.created = Date.parse('2026-12-30T12:00Z')
    flags.delay = 60 * 24 * 60
    change('2027-01-31T01:00Z')
    await checkContract(review)
    expect((await ok('live', { review }))?.result.rows[0]?.status).toBe('pending')
    flags.count = 0
    change('2027-02-02T01:00Z')
    await checkContract(review)
    expect((await ok('welcome', {})).recent[0]?.watch?.issue).toBe(true)
    flags.count = 1
    change('2027-02-16T01:00Z')
    await checkContract(review)
    await checkContract(review)
    expect((await ok('live', { review }))?.result.rows[0]?.status).toBe('missed')
    expect((await ok('alertDetails', { review })).filter((n) => n.event === 'breach')).toHaveLength(
      1,
    )
  }))
it('keeps a private health alert visible when the source changes or access is lost', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    flags.version++
    change('2026-12-15T10:00Z')
    await checkContract(review)
    await checkContract(review)
    expect((await ok('welcome', {})).recent[0]).toMatchObject({
      changed: true,
      active: true,
      notices: [{ event: 'health' }],
    })
    flags.closed = true
    const restricted = (await ok('welcome', {})).recent[0]
    expect(restricted?.notices).toHaveLength(1)
    expect(JSON.stringify(restricted)).not.toMatch(/Private title|Core|9000|Desk/)
    const id = restricted?.notices?.[0]?.id
    if (!id) throw Error('No health alert')
    await ok('readAlerts', { review, ids: [id] })
    expect((await ok('welcome', {})).recent[0]?.notices?.[0]?.read).toBe(true)
  }))

it('reserves shared hours exactly once across owners regardless of document visibility', () =>
  fixedDate(async () => {
    const a = await savedTerms()
    const b = await savedTerms(
      settings.scope,
      { ...confirmed, staffing: { ...staffPlan, pool: '  DESK ', hours: 30 } },
      'second',
    )
    await ok('decide', a.args)
    await ok('decide', b.args, 'second')
    const trials = await Promise.allSettled([
      activateTerms(a.args),
      activateTerms(b.args, 'second'),
    ])
    expect(trials.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    const first = trials[0]?.status === 'fulfilled'
    const winner = first ? a : b
    const owner = first ? 'owner' : 'second'
    const loser = first ? b : a
    const other = first ? 'second' : 'owner'
    await activateTerms(winner.args, owner)
    await expect(activateTerms(loser.args, other)).rejects.toThrow('short by 10')
    const query = () => ok('capacity', { review: loser.review, pool: 'desk' }, other)
    expect(await query()).toEqual({ pool: 'desk', committed: first ? 40 : 30, limit: 60 })
    const doc = await ok(
      'intake',
      { documents: [{ title: 'Other', kind: 'text', text: 'First reply within 3 hours.' }] },
      other,
    )
    flags.version++
    const status = await ok('capacity', { review: doc.review, pool: 'Desk' }, other)
    expect(status.committed).toBe(first ? 40 : 30)
    flags.closed = true
    expect(await ok('capacity', { review: doc.review, pool: 'Desk' }, other)).toEqual(status)
    await ok('remove', { review: winner.review }, owner)
    expect((await ok('capacity', { review: doc.review, pool: 'Desk' }, other)).committed).toBe(0)
  }))

it('binds the quoted target and clock to the correct obligation and holds conflicting terms', () => {
  const quote = 'Reply to 95% of requests within 2 hours and resolve 90% within 24 hours.'
  const bind = (kind: 'reply' | 'resolution', minutes: number, target: number, text = quote) =>
    grounded(
      {
        terms: [{ passage: 'p', kind, subject: 'Requests', quote, minutes, target }],
        summary: 'Reviewed',
      },
      [{ id: 'p', text, state: 'candidate', location: 'terms' }],
      [],
    ).terms[0]
  expect(bind('reply', 1440, 9000)?.minutes).toBeUndefined()
  expect(bind('resolution', 120, 9500)?.target).toBeUndefined()
  expect(bind('reply', 120, 9500)).toMatchObject({ minutes: 120, target: 9500 })
  expect(bind('resolution', 1440, 9000)).toMatchObject({ minutes: 1440, target: 9000 })
  expect(bind('reply', 120, 9500, quote + ' Except on Sundays.')).toMatchObject({
    question: expect.any(String),
  })
})

it('tracks overdue confirmations independently of payment reminders and keeps corrected receipts', () =>
  fixedDate(async (change) => {
    const { review } = await ok('intake', {
      documents: [{ title: 'Warehouse', kind: 'text', text: 'Monthly lease due on the last day.' }],
    })
    const price = { amount: 300, charge: 0, due: '2026-12-31' }
    const plan = await ok('plan', {
      review,
      revision: 0,
      choice: 'approve',
      notify: true,
      reason: '',
      plan: {
        proposal: price,
        offer: price,
        kind: 'lease',
        months: 4,
        zone: 'UTC',
        currency: 'USD',
        dates: [],
        passage: 'p1',
      },
    })
    const state = await ok('confirmPlan', {
      review,
      id: plan.id,
      enrollment: { policy: defaultPolicy(true), until: '2027-09-15' },
    })
    const base = { review, watch: state.id }
    change('2027-01-01T10:00Z')
    await checkContract(review)
    await checkContract(review)
    const alerts = async () =>
      (await ok('welcome', {})).recent[0]?.notices?.filter((n) => n.event === 'overdue')
    expect(await alerts()).toHaveLength(1)
    const receipt = {
      ...base,
      revision: 0,
      records: [{ item: 'term-0', completed: '2026-12-30', reference: 'Bank 12' }],
    }
    expect((await invoke('recordActuals', receipt, 'outsider')).ok).toBe(false)
    expect(
      (
        await invoke('recordActuals', {
          ...receipt,
          records: [{ item: 'term-0', completed: '2027-01-05', reference: 'X' }],
        })
      ).ok,
    ).toBe(false)
    const first = await ok('recordActuals', receipt)
    expect(await ok('recordActuals', receipt)).toEqual(first)
    const corrected = { item: 'term-0', completed: '2026-12-31', reference: 'Bank 13' }
    expect((await invoke('recordActuals', { ...receipt, records: [corrected] })).ok).toBe(false)
    await ok('recordActuals', { ...receipt, revision: 1, records: [corrected] })
    expect(await ok('actuals', { ...base, revision: 1 })).toEqual(first)
    expect(await ok('actuals', base)).toMatchObject({ revision: 2, records: [corrected] })
    expect((await invoke('actuals', base, 'outsider')).ok).toBe(false)
    change('2027-01-02T10:00Z')
    await checkContract(review)
    expect(await alerts()).toHaveLength(1)
  }))
it('previews signed payroll and approved hours before recording the active contract variance', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    const watch = (await ok('open', { review })).watch
    const staff = watch?.terms?.staffing
    if (!watch || !staff) throw Error('Missing active estimate')
    change('2027-02-01T12:00Z')
    const month = '2027-01'
    const env = {
      GUSTO_TOKEN: 'ignored',
      GUSTO_COMPANY: randomUUID(),
      DEPUTY_HOST: 'example.au.deputy.com',
      DEPUTY_TOKEN: 'ignored',
      DEPUTY_UNIT: '10',
    }
    const payroll = await gusto(month, env, async () =>
      Response.json(
        [
          {
            uuid: randomUUID(),
            company_uuid: env.GUSTO_COMPANY,
            check_date: '2027-01-29',
            processed: true,
            off_cycle: false,
            external: false,
            totals: { gross_pay: '9999.99', employer_taxes: '350.01' },
          },
        ],
        {
          headers: {
            'X-Page': '1',
            'X-Total-Pages': '1',
            'X-Total-Count': '1',
            'X-Per-Page': '100',
          },
        },
      ),
    )
    const shifts = Array.from({ length: 6 }, (_, i) => ({
      Id: i + 1,
      Date: '2027-01-0' + (i + 1),
      TotalTime: 7.5,
      OperationalUnit: 10,
      IsLeave: false,
      TimeApproved: true,
      PayRuleApproved: true,
      Discarded: false,
      IsInProgress: false,
    }))
    const hours = await deputy('timesheet', month, env, async () => Response.json(shifts.splice(0)))
    const { privateKey, publicKey } = generateKeyPairSync('ed25519')
    const paired = await ok('changeFeed', {
      review,
      previous: null,
      connect: { team: 'Desk', publicKey: publicKey.export({ format: 'jwk' }).x as string },
    })
    if (!paired) throw Error('Connection missing')
    const target = pairing.parse(JSON.parse(Buffer.from(paired.pairing, 'base64url').toString()))
    for (const data of [payroll, hours]) {
      const body = signed(data, target, privateKey)
      expect(await ingest({ method: 'POST', body })).toEqual({ outputKey: 'accepted' })
    }
    const feed = await ok('readFeed', { review })
    if (!feed) throw Error('Missing totals')
    const preview = expense(feed, month, staff.currency, staff.pool)
    if (!preview) throw Error('Missing expense')
    expect(preview).toMatchObject({ cost: 10350, hours: 45, reference: 'Gusto + Deputy · 2027-01' })
    const scope = { review, watch: watch.id }
    expect((await ok('actuals', scope)).records).toEqual([])
    await ok('recordActuals', { ...scope, revision: 0, records: [preview] })
    const saved = (await ok('actuals', scope)).records[0]
    if (!saved || !('cost' in saved)) throw Error('Missing saved expense')
    expect(variance(staff, saved)).toEqual({ estimate: 10200, cost: 150, hours: 5 })
  }))

it('restricts costs to the active currency and full closed months in an atomic batch', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    const watch = (await ok('open', { review })).watch
    if (!watch) throw Error('Missing watch')
    change('2027-03-01T12:00Z')
    const january = {
      month: '2027-01',
      currency: 'USD',
      hours: 45,
      cost: 10350,
      reference: 'Payroll Jan',
    }
    const input = { review, watch: watch.id, revision: 0, records: [january] }
    for (const invalid of [
      { currency: 'GBP' },
      { month: '2027-03' },
      { month: '2026-12' },
      { hours: -2 },
      { reference: '' },
      {},
    ]) {
      expect(
        (
          await invoke('recordActuals', {
            ...input,
            records: [
              january,
              { ...january, month: '2027-02', ...invalid },
              ...(!Object.keys(invalid).length ? [january] : []),
            ],
          })
        ).ok,
      ).toBe(false)
    }
    expect((await ok('actuals', { review, watch: watch.id })).records).toEqual([])
    expect((await ok('recordActuals', input)).records).toMatchObject([january])
    expect((await invoke('actuals', { review, watch: watch.id }, 'second')).ok).toBe(false)
  }))

async function beginLink(
  review: string,
  kind: 'amendment' | 'obligation',
  operation: string,
  text?: string,
) {
  const { source } = await ok('open', { review })
  const request = {
    review,
    kind,
    operation: operation.repeat(32),
    digest: source.digest,
    version: source.version,
    ...(text ? { text } : {}),
  }
  const child = await ok('linkReview', request)
  expect(await ok('linkReview', request)).toEqual(child)
  expect((await invoke('linkReview', request, 'other')).ok).toBe(false)
  return child.review
}
async function linkedPlan(review: string, kind: 'lease' | 'delivery' = 'delivery') {
  const price = { amount: 2500, charge: 10, due: '2027-02-12' }
  const plan = await ok('plan', {
    review,
    revision: 0,
    choice: 'approve',
    notify: true,
    reason: '',
    plan: {
      proposal: price,
      offer: price,
      kind,
      months: 1,
      zone: 'UTC',
      currency: 'USD',
      dates: [],
      passage: 'p1',
    },
  })
  return { review, id: plan.id, enrollment: { policy: defaultPolicy(true), until: '2027-09-15' } }
}
it('tracks multiple obligations independently and restricts amendment activation to one successor', () =>
  fixedDate(async () => {
    const { review } = await ok('intake', {
      documents: [
        { title: 'Delivery contract', kind: 'text', text: 'Deliver the report by February 12.' },
      ],
    })
    const first = await linkedPlan(review)
    await ok('confirmPlan', first)
    const extra = await beginLink(review, 'obligation', '1')
    await ok('confirmPlan', await linkedPlan(extra, 'lease'))
    const a = await beginLink(review, 'amendment', '2', 'Deliver within 45 days.')
    const b = await beginLink(review, 'amendment', '3', 'Deliver within 60 days.')
    const c = await beginLink(review, 'amendment', '4', 'Lease payments due monthly.')
    expect((await ok('open', { review: a })).amendment?.plan?.id).toBe(first.id)
    expect((await ok('open', { review: extra })).amendment).toBeUndefined()
    expect((await invoke('confirmPlan', await linkedPlan(c, 'lease'))).ok).toBe(false)
    expect((await ok('open', { review })).watch?.id).toBe(first.id)
    const pa = await linkedPlan(a),
      pb = await linkedPlan(b)
    const results = await Promise.all([invoke('confirmPlan', pa), invoke('confirmPlan', pb)])
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    const winner = results[0]?.ok ? pa : pb
    expect((await ok('open', { review: winner.review === a ? b : a })).amendment).toBeUndefined()
    expect((await ok('confirmPlan', winner)).id).toBe(winner.id)
    expect(await ok('open', { review })).toMatchObject({
      replacedBy: winner.review,
      canEdit: false,
    })
    expect((await ok('open', { review: extra })).watch?.plan?.plan.kind).toBe('lease')
    expect((await ok('open', { review: winner.review })).link).toMatchObject({
      agreement: review,
      kind: 'amendment',
    })
    expect((await list<{ id: string }>('watch:')).map((x) => x.id).sort()).toEqual(
      [extra, winner.review].sort(),
    )
    expect((await ok('welcome', {})).recent.filter((x) => x.watch)).toHaveLength(2)
    expect((await invoke('alerts', { review, watch: first.id, policy: defaultPolicy() })).ok).toBe(
      false,
    )
  }))
it('moves a reservation once on a confirmed amendment while retaining the original before signature', () =>
  fixedDate(async () => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    const child = await beginLink(review, 'amendment', '1')
    const sibling = await beginLink(review, 'obligation', '2')
    expect((await ok('open', { review: child })).amendment).toMatchObject({
      scope: settings.scope,
      terms: { staffing: staffPlan },
    })
    expect((await ok('open', { review: sibling })).amendment).toBeUndefined()
    const load = async (id: string) =>
      (await ok('capacity', { review: id, pool: 'Desk' })).committed
    expect(await load(child)).toBe(0)
    expect(await load(sibling)).toBe(40)
    const { snapshot } = await ok('start', { review: child, settings })
    if (!snapshot) throw Error('Missing history')
    const { id: run } = await ok('save', {
      review: child,
      snapshot: snapshot.id,
      scenarios: [{ ...confirmed, staffing: { ...staffPlan, hours: 55 } }],
    })
    const change = { ...args, review: child, run }
    await ok('decide', change)
    expect(await load(sibling)).toBe(40)
    await activateTerms(change)
    await activateTerms(change)
    expect(await load(sibling)).toBe(55)
    expect((await ok('open', { review })).replacedBy).toBe(child)
    expect((await ok('open', { review: child })).watch?.run).toBe(run)
  }))
it('requires the current page and keeps uploaded terms when reviewing an amended Confluence agreement', () =>
  fixedDate(async () => {
    const { review } = await ok('intake', {
      page: { id: '42', version: 1 },
      documents: [{ title: 'Attachment', text: 'Payment schedule', kind: 'file' }],
    })
    await ok('confirmPlan', await linkedPlan(review))
    const before = await ok('open', { review })
    flags.version++
    const changed = await ok('open', { review })
    expect(changed.activeSource).toBe(true)
    expect(
      (
        await invoke('linkReview', {
          review,
          kind: 'amendment',
          operation: 'c'.repeat(32),
          digest: before.source.digest,
          version: before.source.version,
        })
      ).ok,
    ).toBe(false)
    const amendment = await beginLink(review, 'amendment', 'a')
    const after = await ok('open', { review: amendment })
    expect(after.source.version).toBe(2)
    expect(after.source.passages.at(-1)?.text).toBe('Payment schedule')
    expect((await invoke('open', { review: amendment }, 'other')).ok).toBe(false)
  }))

it('does not report a signed decision when activation storage fails and can recover on retry', () =>
  fixedDate(async () => {
    const { args, review, run } = await savedTerms()
    await ok('decide', args)
    const original = kvs.transact.bind(kvs)
    const mocked = vi.spyOn(kvs, 'transact').mockImplementationOnce(() => {
      const tx = original()
      tx.execute = async () => {
        throw Error('Unavailable')
      }
      return tx
    })
    try {
      await expect(activateTerms(args)).rejects.toThrow('Activation was not confirmed')
    } finally {
      mocked.mockRestore()
    }
    expect((await ok('open', { review })).watch).toBeUndefined()
    expect((await ok('result', { review, run }))?.decisions.map((x) => x.status)).toEqual([
      'approve',
    ])
    await activateTerms(args)
    expect((await ok('open', { review })).watch?.run).toBe(run)
  }))

it('prevents overlapping assignments even when two owners fit the monthly team budget', () =>
  fixedDate(async () => {
    const a = await savedTerms()
    const b = await savedTerms(
      settings.scope,
      { ...confirmed, staffing: { ...staffPlan, hours: 20 } },
      'second',
    )
    const allocate = (
      args: Input<'decide'>,
      actor: string,
      start: number,
      end: number,
      zone = 'UTC',
    ) =>
      ok(
        'decide',
        {
          ...args,
          status: 'active',
          revision: 1,
          enrollment: {
            policy: defaultPolicy(false),
            until: '2027-10-01',
            allocation: {
              month: '2027-01',
              zone,
              closed: [],
              limit: 1,
              shift: { days: [5], start, end, people: 1 },
            },
          },
        },
        actor,
      )
    await ok('decide', a.args)
    await ok('decide', b.args, 'second')
    await allocate(a.args, 'owner', 480, 960)
    await expect(allocate(b.args, 'second', 540, 780, 'Europe/Paris')).rejects.toThrow(
      'match the approved',
    )
    await expect(allocate(b.args, 'second', 540, 660)).rejects.toThrow('match the approved')
    await expect(allocate(b.args, 'second', 540, 780)).rejects.toThrow('needs 1 more person')
    expect((await ok('open', { review: b.review }, 'second')).watch).toBeUndefined()
    await allocate(b.args, 'second', 960, 1200)
    expect((await ok('open', { review: b.review }, 'second')).watch?.allocation?.limit).toBe(1)
  }))

it('does not recreate an old alert after the private inbox copy has expired', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    const state = await ok('open', { review })
    if (!state.watch) throw Error('Missing watch')
    const event = {
      event: 'breach' as const,
      message: 'Test breach',
      detail: 'October',
      key: '2026-10',
    }
    await publish(review, state.watch, event, Date.now(), state.review.expires)
    const id = (await ok('welcome', {})).recent[0]?.notices?.[0]?.id
    expect(id).toBeTruthy()
    db.delete(keyFor(review, 'notice:' + id))
    change('2027-01-17T12:00Z')
    await publish(review, state.watch, event, Date.now(), state.review.expires)
    expect((await ok('welcome', {})).recent[0]?.notices).toEqual([])
  }))

it('accepts signed aggregate receipts only from the active connection and limits access to the owner', async () => {
  const { review } = await fixture()
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const connect = { team: 'Service', publicKey: publicKey.export({ format: 'jwk' }).x as string }
  const setup = { review, connect, previous: null }
  expect(await invoke('changeFeed', setup, 'viewer')).toMatchObject({ ok: false })
  const feed = await ok('changeFeed', setup)
  if (!feed) throw Error('Connection missing')
  expect(await invoke('readFeed', { review }, 'viewer')).toMatchObject({ ok: false })
  expect(await invoke('changeFeed', setup)).toMatchObject({ ok: false, code: 'changed' })
  const target = pairing.parse(JSON.parse(Buffer.from(feed.pairing, 'base64url').toString()))
  const data = { source: 'gusto' as const, month: '2026-10', count: 2, gross: 121202, taxes: 204 }
  const issued = Date.now()
  const post = (body: string) => ingest({ method: 'POST', body })
  const body = signed(data, target, privateKey, issued)
  const rejected = { outputKey: 'rejected' }
  expect(await post(body.replace('121202', '131202'))).toEqual(rejected)
  expect(await post(signed(data, target, privateKey, issued - 360000))).toEqual(rejected)
  expect(await post('x'.repeat(2049))).toEqual(rejected)
  expect(await ingest({ method: 'GET', body })).toEqual(rejected)
  const extra = { ...data, employee: 'hidden' }
  expect(() => signed(extra, target, privateKey)).toThrow()
  expect(() => signed(data, target, generateKeyPairSync('ed25519').privateKey)).toThrow()
  expect(await post(body)).toMatchObject({ outputKey: 'accepted' })
  const stored = db.get(keyFor(review, 'operations')) as {
    receipts: { data: Record<string, unknown> }[]
  }
  for (const item of stored.receipts)
    item.data = Object.fromEntries(Object.entries(item.data).reverse())
  expect(await post(body)).toMatchObject({ outputKey: 'accepted' })
  expect(await post(signed(data, target, privateKey, issued - 1))).toEqual(rejected)
  expect(await post(signed({ ...data, gross: 1 }, target, privateKey, issued))).toEqual(rejected)
  expect((await ok('readFeed', { review }))?.receipts).toEqual([{ issued, data }])
  let firstDelivery: string | undefined
  await send(
    { source: 'timesheet', month: data.month, count: 2, hours: 12.5 },
    target,
    privateKey,
    async (url, req) => {
      expect(url).toBe(target.endpoint)
      expect(req?.redirect).toBe('error')
      expect(await post(String(req?.body))).toMatchObject({ outputKey: 'accepted' })
      if (!firstDelivery) {
        firstDelivery = String(req?.body)
        return Response.json({ accepted: false }, { status: 503 })
      }
      expect(String(req?.body)).toBe(firstDelivery)
      return Response.json({ accepted: true })
    },
  )
  expect((await ok('readFeed', { review }))?.receipts).toHaveLength(2)
  const rotated = await ok('changeFeed', { ...setup, previous: feed.connection })
  expect(rotated?.receipts).toHaveLength(0)
  expect(await post(body)).toEqual(rejected)
  await ok('changeFeed', { review, previous: rotated?.connection ?? null })
  expect(await ok('readFeed', { review })).toBeNull()
  expect(await post(body)).toEqual(rejected)
})

it('records verified missing replies in a separate immutable replay with source and reason', async () => {
  flags.empty = true
  const { review, run } = await fixture()
  const initial = await ok('result', { review, run })
  if (!initial) throw Error()
  const input = {
    review,
    run,
    snapshot: initial.analysis.snapshot.id,
    ticket: '100',
    reason: 'Checked the complete project record',
    reference: 'HELP-1',
  }
  expect((await invoke('correct', { ...input, event: '123' })).ok).toBe(false)
  expect((await invoke('correct', input, 'other')).ok).toBe(false)
  const corrected = await ok('correct', input)
  expect(corrected.id).not.toBe(run)
  expect((await ok('correct', input)).id).toBe(corrected.id)
  const next = await ok('result', { review, run: corrected.id })
  expect(next?.results[0]?.rows[0]?.status).toBe('missed')
  expect(next?.analysis.snapshot.tickets[0]?.confirmation?.reference).toBe('HELP-1')
  expect((await ok('result', { review, run }))?.results[0]?.rows[0]?.status).toBe('unknown')
})

it('extends private drafts only on owner activity and keeps the audit trail separate from content', async () => {
  vi.useFakeTimers()
  try {
    const day = 86400000
    const start = Date.now()
    const documents = [{ kind: 'text' as const, title: 'Customer A', text: 'Private wording' }]
    const { review } = await ok('intake', { documents })
    await ok('invite', { review, account: 'other', remove: false })
    vi.setSystemTime(start + 15 * day)
    await ok('welcome', {})
    expect((await ok('open', { review }, 'other')).review.expires).toBe(start + 30 * day)
    expect((await invoke('audit', { review }, 'other')).ok).toBe(false)
    const events = await ok('audit', { review })
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining(['Created review', 'Granted reader access']),
    )
    expect(JSON.stringify(events)).not.toMatch(/Private wording|Customer A|other|owner/)
    expect((await ok('open', { review })).review.expires).toBe(start + 45 * day)
    vi.setSystemTime(start + 31 * day)
    expect((await ok('open', { review }, 'other')).source.passages[0]?.text).toBe('Private wording')
    vi.setSystemTime(start + 45 * day)
    expect((await invoke('open', { review })).ok).toBe(false)
  } finally {
    vi.useRealTimers()
  }
})

it('requires the chosen delivery, even with other dates, to fall in the activation window', () =>
  fixedDate(async () => {
    const { review } = await ok('intake', {
      documents: [{ title: 'Supply', text: 'Delivery on 15 February 2027', kind: 'text' }],
    })
    const price = { amount: 5000, charge: 0, due: '2027-02-15' }
    const input: Input<'plan'> = {
      review,
      plan: {
        kind: 'delivery',
        months: 1,
        currency: 'USD',
        zone: 'UTC',
        passage: 'p1',
        proposal: { ...price, due: '2027-01-20' },
        offer: price,
        dates: [{ name: 'Inspection', date: '2027-01-12' }],
      },
      revision: 0,
      choice: 'revise',
      notify: true,
      reason: '',
    }
    expect((await invoke('plan', { ...input, plan: { ...input.plan, months: 2 } })).ok).toBe(false)
    const { id } = await ok('plan', input)
    const confirm = (until: string) =>
      invoke('confirmPlan', { review, id, enrollment: { policy: defaultPolicy(true), until } })
    expect(await confirm('2027-01-31')).toMatchObject({ ok: false, code: 'invalid' })
    expect(db.has('watch:' + review)).toBe(false)
    expect((await confirm(price.due)).ok).toBe(true)
  }))

async function activeExample(change: (s: string) => void) {
  const { review, run, args } = await savedTerms()
  await ok('decide', args)
  await activateTerms(args)
  flags.created = Date.parse('2026-12-15T04:00Z')
  flags.delay = 300
  flags.count = 3
  change('2026-12-15T12:00Z')
  await checkContract(review, undefined, 'scheduled')
  const live = await ok('live', { review })
  expect(live?.result.monthly[0]?.missed).toBe(3)
  if (!live) throw Error('Missing live result')
  return { review, run, live }
}
it('withholds a closed month when completed requests disappear, including same-size replacements', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    flags.created = Date.parse('2026-12-15T04:00Z')
    flags.count = 4
    flags.fastFirst = true
    flags.delay = 300
    const check = async (hour: number) => {
      change('2027-01-01T0' + hour + ':00Z')
      await checkContract(review, undefined, 'scheduled')
      return ok('live', { review })
    }
    expect((await check(1))?.result.monthly[0]).toMatchObject({ met: 1, covered: 4, passed: false })
    flags.count = 1
    expect(await check(2)).toBeNull()
    flags.count = 4
    flags.skip = 1
    expect(await check(3)).toBeNull()
    const row = (await ok('welcome', {})).recent[0]
    expect(row?.watch).toMatchObject({ issue: true, missing: true })
    expect(row?.notices?.filter((n) => n.event === 'health')).toHaveLength(1)
    flags.skip = 0
    flags.count = 5
    expect((await check(4))?.result.monthly[0]).toMatchObject({ met: 1, covered: 5, passed: false })
    expect((await ok('welcome', {})).recent[0]?.watch?.issue).toBe(false)
    expect(
      [...db.keys()].filter((key) => key.startsWith(keyFor(review, 'population:'))),
    ).toHaveLength(2)
  }))

it('recovers a complete legacy baseline and does not treat an empty replacement as healthy', () =>
  fixedDate(async (change) => {
    const { review } = await activeExample(change)
    const health = db.get(keyFor(review, 'health')) as { population?: string }
    delete health.population
    flags.count = 0
    change('2026-12-15T13:00Z')
    await checkContract(review, undefined, 'scheduled')
    expect(await ok('live', { review })).toBeNull()
    expect((await ok('welcome', {})).recent[0]?.watch?.missing).toBe(true)
    change('2026-12-18T13:00Z')
    await checkContract(review, undefined, 'scheduled')
    expect(await ok('live', { review })).toBeNull()
  }))

it('rechecks requests and notes for saved statements and inbox results even before the next check', () =>
  fixedDate(async (change) => {
    const { review, live } = await activeExample(change)
    const request = {
      review,
      month: '2026-12',
      operation: 'a'.repeat(32),
      snapshot: live.snapshot.id,
      settings: { audience: 'Operations' as const, detailed: true, charts: true, evidence: false },
    }
    const doc = await ok('saveStatement', request)
    const input = { review, month: request.month, report: doc.id }
    const details = await ok('alertDetails', { review })
    expect(details.find((n) => n.event === 'risk')?.detail).toContain('3 missed')
    expect(JSON.stringify(details)).not.toMatch(/"key"|"proof"|HELP-/)
    expect((await invoke('alertDetails', { review }, 'reader')).ok).toBe(false)
    flags.empty = true
    expect(await invoke('statement', input)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await invoke('alertDetails', { review })).toMatchObject({ ok: false, code: 'forbidden' })
    flags.empty = false
    flags.denied = true
    expect(await invoke('saveStatement', request)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await invoke('statement', input)).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await invoke('alertDetails', { review })).toMatchObject({ ok: false, code: 'forbidden' })
    const receipts = await ok('readAlerts', { review, ids: details.map((n) => n.id) })
    expect(receipts.every((n) => n.event === 'service' && n.read)).toBe(true)
    change('2026-12-15T13:00Z')
    await checkContract(review, undefined, 'scheduled')
    const inbox = (await ok('welcome', {})).recent[0]?.notices
    expect(JSON.stringify([inbox, receipts])).not.toMatch(/"key"|"proof"|3 missed|target at risk/)
    expect(inbox?.some((n) => n.event === 'health')).toBe(true)
    expect(await invoke('statement', input)).toMatchObject({ ok: false, code: 'forbidden' })
    flags.denied = false
    change('2026-12-18T12:00Z')
    const model = await ok('statement', input)
    expect(model.sections[0]?.chart?.rows[0]?.missed).toBe(3)
    expect(
      (await ok('alertDetails', { review })).find((n) => n.event === 'risk')?.detail,
    ).toContain('3 missed')
    await putBlob(keyFor(review, 'statement:' + doc.id), model, Date.parse('2027-02-01T00:00Z'))
    expect(await invoke('statement', input)).toMatchObject({ ok: false, code: 'invalid' })
  }))

it('requires access to the mapped Jira project even for an empty statement', () =>
  fixedDate(async (change) => {
    const { review, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    flags.count = 0
    change('2026-12-15T12:00Z')
    await checkContract(review, undefined, 'scheduled')
    const live = await ok('live', { review })
    if (!live) throw Error('Expected an empty service month')
    const month = '2026-12'
    const doc = await ok('saveStatement', {
      review,
      month,
      operation: 'b'.repeat(32),
      snapshot: live.snapshot.id,
      settings: { audience: 'Executive', detailed: false, charts: false, evidence: false },
    })
    flags.denied = true
    expect(await invoke('live', { review })).toMatchObject({ ok: false, code: 'forbidden' })
    expect(await invoke('statement', { review, month, report: doc.id })).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
  }))

it('removes revoked reader links and ignores a stale legacy link when a former reader closes', () =>
  fixedDate(async () => {
    const { review, run, args } = await savedTerms()
    await ok('decide', args)
    await activateTerms(args)
    const key = 'person:' + digest('reader') + ':' + review
    await ok('invite', { review, account: 'reader', remove: false })
    const legacy = db.get(key) as Record<string, unknown>
    expect(legacy).toBeDefined()
    await ok('invite', { review, account: 'reader', remove: true })
    expect(db.has(key)).toBe(false)
    delete legacy.rosterUntil
    db.set(key, legacy)
    flags.closedAccount = 'reader'
    await cleanup()
    expect(db.has(key)).toBe(false)
    expect(db.has('erase:' + review)).toBe(false)
    expect((await ok('open', { review })).watch?.run).toBe(run)
    expect((await ok('result', { review, run }))?.decisions).toHaveLength(2)
    expect(db.has('watch:' + review)).toBe(true)
  }))

it('revokes a closed reader without closing the owner’s agreement and erases their own review', () =>
  fixedDate(async () => {
    const { review } = await savedTerms()
    await ok('invite', { review, account: 'reader', remove: false })
    const own = await ok('create', { page: '42', version: 1 }, 'reader')
    flags.closedAccount = 'reader'
    await cleanup()
    expect(await invoke('open', { review }, 'reader')).toMatchObject({
      ok: false,
      code: 'forbidden',
    })
    expect(db.get(keyFor(review, 'info'))).toMatchObject({ viewers: [], permissions: [] })
    expect(db.has(keyFor(own.review, 'info'))).toBe(false)
    expect(db.has('actor:' + digest('reader') + ':' + own.review)).toBe(false)
  }))

it('removes closed support accounts from saved and active mappings after a separate reader grant is revoked', () =>
  fixedDate(async () => {
    const { review, run, args, snapshot } = await savedTerms({
      ...settings.scope,
      support: ['agent', 'other'],
    })
    await ok('decide', args)
    await activateTerms(args)
    await ok('invite', { review, account: 'agent', remove: false })
    await ok('invite', { review, account: 'agent', remove: true })
    const key = 'person:' + digest('agent') + ':' + review
    expect(db.has(key)).toBe(true)
    flags.closedAccount = 'agent'
    await cleanup()
    expect(db.has(key)).toBe(false)
    expect(db.get(keyFor(review, 'tracking'))).toMatchObject({ scope: { support: ['other'] } })
    expect(await getBlob(keyFor(review, 'evidence:' + snapshot.id))).toMatchObject({
      settings: { scope: { support: ['other'] } },
    })
    const result = await ok('result', { review, run })
    expect(result?.analysis.settings.scope.support).toEqual(['other'])
    expect(result?.results[0]?.monthly[0]?.met).toBe(1)
    expect(db.has('watch:' + review)).toBe(true)
  }))

it('keeps a signed result visible after day seven but requires fresh evidence for edits', () =>
  fixedDate(async (change) => {
    const { review, run, args, snapshot } = await savedTerms()
    await ok('decide', args)
    change('2026-12-21T11:59Z')
    const result = await ok('result', { review, run })
    expect(result?.editableUntil).toBe(Date.parse('2026-12-21T12:00Z'))
    expect((await ok('open', { review, history: true })).archivedRuns).toEqual([])
    change('2026-12-22T12:00Z')
    expect((await ok('open', { review, history: true })).archivedRuns).toContain(run)
    expect(
      (await ok('result', { review, run }))?.analysis.snapshot.tickets[0]?.events,
    ).toHaveLength(2)
    expect(
      await invoke('save', { review, snapshot: snapshot.id, scenarios: [confirmed] }),
    ).toMatchObject({ ok: false, code: 'expired' })
    expect(await invoke('decide', { ...args, revision: 1, reason: 'Changed' })).toMatchObject({
      ok: false,
      code: 'invalid',
    })
    const fresh = await ok('start', { review, settings })
    expect(fresh.snapshot?.id).not.toBe(snapshot.id)
    if (!fresh.snapshot) throw Error('Missing fresh snapshot')
    expect(
      (await ok('save', { review, snapshot: fresh.snapshot.id, scenarios: [confirmed] })).id,
    ).not.toBe(run)
    await activateTerms(args)
    expect((await ok('open', { review })).watch?.run).toBe(run)
  }))

it('uses the contract timezone and month-end payments for partial schedule coverage', () => {
  const price = { amount: 1000, charge: 0, due: '2027-01-31' }
  const record: Output<'plan'> = {
    id: 'lease',
    created: 0,
    choice: 'approve',
    revision: 1,
    reason: '',
    notify: true,
    plan: {
      kind: 'lease',
      zone: 'America/Los_Angeles',
      currency: 'USD',
      passage: 'p1',
      proposal: price,
      offer: price,
      months: 3,
      dates: [],
    },
  }
  const started = Date.parse('2027-02-01T02:00Z')
  expect(scheduleProblem(record, started, '2027-01-31')).toBeUndefined()
  expect(coverageLabel(record, started, '2027-02-28')).toBe(
    'Tracking 31 Jan 2027 – 28 Feb 2027 · 1 date outside this period',
  )
  const later = Date.parse('2027-02-01T12:00Z')
  expect(scheduleProblem(record, later, '2027-02-27')).toContain('28 Feb 2027')
  expect(scheduleProblem(record, later, '2027-02-28')).toBeUndefined()
  expect(scheduleProblem(record, Date.parse('2027-04-05T12:00Z'), '2027-12-01')).toContain(
    'no remaining payments',
  )
  expect(
    scheduleProblem(
      { ...record, plan: { ...record.plan, kind: 'delivery', months: 1 } },
      later,
      '2027-03-01',
    ),
  ).toContain('today or later')
})

it('loads a large portfolio in bounded pages and rechecks ownership on each page', async () => {
  const reviews = new Set<string>()
  for (let n = 0; n < 15; n++) reviews.add((await ok('create', { page: '42', version: 1 })).review)
  const page = await ok('welcome', {})
  expect(page.recent).toHaveLength(12)
  expect(page.next).toBeTruthy()
  const second = await ok('welcome', { cursor: page.next })
  expect(second.next).toBeUndefined()
  expect(new Set([...page.recent, ...second.recent].map((r) => r.id))).toEqual(reviews)
  expect((await ok('welcome', { cursor: page.next }, 'stranger')).recent).toEqual([])
  flags.closed = true
  expect((await ok('welcome', { cursor: page.next })).recent).toEqual([])
})

it('checks the whole clause for withdrawal before accepting a shorter quote', () => {
  const result = grounded(
    reading,
    [
      {
        id: 'p1',
        location: 'Terms',
        state: 'candidate',
        text: 'First reply within 2 hours is no longer guaranteed.',
      },
    ],
    [],
  )
  expect(result.terms).toEqual([])
  expect(result.summary).toMatch(/withdrawn/i)
})
it('prefills an explicitly cited whole project, never a project key alone or a restricted scope', () => {
  const text = 'We will reply within 2 hours to all requests in Jira project HELP.'
  const project = { key: 'HELP', name: 'Help desk' }
  const check = (source: string, scope?: string) =>
    grounded(
      { summary: 'Service', terms: [], projectScope: scope },
      [{ id: 'p1', state: 'candidate', text: source, location: 'Support' }],
      [project],
    )
  expect(check(text, text)).toMatchObject({ project: 'HELP', projectScope: text })
  expect(check(text)).toEqual({ summary: 'Service', terms: [], project: 'HELP' })
  expect(check(text + ' Except for VIP.', text).projectScope).toBeUndefined()
  expect(check('Only Core requests in HELP.', text).projectScope).toBeUndefined()
})
it('uses a paid AI action for natural chat after access checks and verifies deadlines locally', async () => {
  const { review, run } = await fixture()
  const input = { review, run, prompt: 'What if Core had three hours?' }
  expect(await invoke('chat', input)).toMatchObject({
    ok: false,
    message: expect.stringMatching(/AI is unavailable/),
  })
  flags.environment = 'PRODUCTION'
  flags.license = { active: true, isEvaluation: false }
  vi.stubEnv('TZU_AI', 'marketplace')
  expect((await invoke('chat', input, 'other')).ok).toEqual(false)
  expect(chat).not.toHaveBeenCalled()
  const change = { service: 'Core', minutes: 180, quote: 'Core had three hours' }
  mockTool('review_question', { intent: 'simulate', changes: [change] })
  expect(await ok('chat', input)).toEqual({
    tool: 'simulate',
    view: 'summary',
    changes: [{ service: 'Core', minutes: 180 }],
  })
  expect(chat).toHaveBeenCalledOnce()
  expect(JSON.stringify(vi.mocked(chat).mock.calls[0])).not.toContain('Do not retain')
  mockTool('review_question', { intent: 'simulate', changes: [{ ...change, minutes: 360 }] })
  expect((await invoke('chat', input)).ok).toBe(false)
  mockTool('review_question', { intent: 'missed' })
  expect(await ok('chat', { review, run, prompt: 'Which replies were late?' })).toMatchObject({
    view: 'changes',
    group: 'missed',
  })
  mockTool('review_question', { intent: 'simulate', answer: 'All requests passed.' })
  expect((await invoke('chat', input)).ok).toBe(false)
  expect((await invoke('chat', { ...input, prompt: 'Resolve within three hours' })).ok).toBe(false)
  expect(chat).toHaveBeenCalledTimes(4)
})
async function deliveryContract(
  quote: string,
  work: NonNullable<import('@/shared/insights').Obligation['work']>,
  extra: Record<string, unknown> = {},
) {
  vi.stubEnv('TZU_AI', 'development')
  const { review } = await ok('intake', {
    documents: [{ kind: 'file', title: 'Agreement.pdf', text: quote }],
  })
  mockTool('read_contract', {
    summary: 'Delivery window.',
    terms: [
      { kind: 'delivery', subject: 'Project delivery', passage: 'p1', quote, work, ...extra },
    ],
  })
  const result = await ok('interpret', { review, offset: 0 })
  expect(result.problem).toBeUndefined()
  const inquiry = result.reading?.terms[0]?.inquiry
  if (!inquiry) throw Error('Delivery inquiry missing')
  return { review, inquiry }
}
const workDay = 86400000
const today = () => Math.floor(Date.now() / workDay) * workDay
function projectFixture(
  mode = 'complete',
  progress?: { created: number; done?: number; blocked?: boolean },
) {
  const dates = [160, 118, 87, 74, 16, 2, 1]
  const readings: string[] = []
  workJira.mockImplementation((url, body) => {
    if (url.includes('/project/search'))
      return {
        isLast: true,
        startAt: 0,
        values: [
          { id: '1', key: 'APP', name: 'Product delivery', projectTypeKey: 'software' },
          { id: '3', key: 'OPS', name: 'Business operations', projectTypeKey: 'business' },
          { id: '9', key: 'HELP', name: 'Help desk', projectTypeKey: 'service_desk' },
        ],
      }
    if (url.includes('/issuetype/project?projectId=1'))
      return [
        { id: '8', name: mode === 'stories' ? 'Story' : 'Feature', subtask: false },
        { id: '9', name: 'Bug', subtask: false },
        { id: '10', name: 'Subtask', subtask: true },
      ]
    if (url.endsWith('/field'))
      return [
        { id: 'customfield_1', name: 'Story Points' },
        {
          id: 'customfield_2',
          name: 'Sprint',
          schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' },
        },
      ]
    if (!url.includes('/search/jql')) return
    const { jql, fields, nextPageToken } = JSON.parse(body ?? '{}')
    readings.push(jql)
    if (jql.startsWith('id in ('))
      return {
        isLast: true,
        issues: [1, 2, 3, 4, 5, 6, 7].map((i) => ({
          id: String(i),
          fields: { updated: '2026-12-16' },
        })),
      }
    if (
      fields.some((f: string) =>
        ['summary', 'description', 'assignee', 'reporter', 'comment'].includes(f),
      )
    )
      throw Error('Private Jira text requested')
    if (jql.includes('issuetype != 8'))
      return {
        isLast: true,
        issues: [
          {
            id: '117',
            key: 'APP-117',
            fields: {
              project: { key: 'APP' },
              issuetype: { id: '9', subtask: false },
              status: { statusCategory: { key: 'indeterminate' } },
              timeestimate: 14400,
            },
          },
        ],
      }
    if (jql.includes('development[')) return { issues: [{ id: '1', key: 'APP-1' }], isLast: true }
    const rows = dates.map((d, i) => {
      const completed =
        (progress ? Math.floor(progress.created / workDay) * workDay : today()) - d * workDay
      const at = (offset: number) => new Date(completed + offset * workDay).toISOString()
      return {
        id: String(i + 1),
        key: 'APP-' + (i + 1),
        fields: {
          project: { key: 'APP' },
          issuetype: { id: '8' },
          created: at(-10),
          status: {
            name: i === 5 ? 'Cancelled' : 'Closed',
            statusCategory: { key: i === 6 ? 'indeterminate' : 'done' },
          },
          resolutiondate: i === 6 ? null : at(0),
          timeoriginalestimate: 3600,
          timeestimate: 7200,
          customfield_1: 3,
          customfield_2: [{ id: i + 1, state: 'closed', startDate: at(-12), completeDate: at(1) }],
          assignee: { displayName: 'Secret staff' },
          summary: 'Private Jira story',
        },
      }
    })
    const ticket = rows[6]
    if (progress && ticket) {
      ticket.fields.created = new Date(progress.created).toISOString()
      ticket.fields.status = {
        name: progress.done ? 'Done' : progress.blocked ? 'Blocked' : 'In progress',
        statusCategory: { key: progress.done ? 'done' : 'indeterminate' },
      }
      ticket.fields.resolutiondate = progress.done ? new Date(progress.done).toISOString() : null
    }
    if (mode === 'incomplete') return { issues: rows, isLast: false }
    if (mode === 'wrong') return { issues: [{ ...rows[0], key: 'OTHER-1' }] }
    return nextPageToken
      ? { issues: rows.slice(3), isLast: true }
      : { issues: rows.slice(0, 3), isLast: false, nextPageToken: 'second' }
  })
  return readings
}
it('routes a contract to project history, sprint and code evidence, with a live permission check for Rovo and MCP', async () => {
  const input = await deliveryContract('Deliver 15 features in project APP within six weeks.', {
    unit: 'feature',
    days: 42,
    quantity: 15,
    project: 'APP',
    code: true,
  })
  expect(workJira).not.toHaveBeenCalled()
  const requests = projectFixture()
  const result = await ok('investigate', input)
  expect(result).toMatchObject({
    quantity: 15,
    days: 42,
    project: { key: 'APP' },
    type: { id: '8' },
    code: { linked: 1, open: 1 },
    cancelled: 1,
    result: {
      reserved: 1,
      completed: 5,
      met: 0,
      estimatedHours: 15,
      remainingHours: 2,
      velocity: { points: 3 },
      status: 'short',
    },
  })
  expect(result.result?.periods).toHaveLength(4)
  expect(result.samples).toHaveLength(5)
  expect(requests).toHaveLength(5)
  expect(result.other).toEqual({ count: 1, hours: 4 })
  expect(requests.every((q) => q.startsWith('project = "APP" AND issuetype '))).toBe(true)
  const who = { principal: { accountId: 'owner' } }
  const context = await gatherContext({ result_url: '/apps/123/reviews/' + input.review }, who)
  const mcp = await gatherContext({ result_url: '/apps/123/reviews/' + input.review }, who)
  expect(context).toMatchObject({ mode: 'delivery', unit: 'feature', quantity: 15, days: 42 })
  const link = { result_url: '/apps/123/reviews/' + input.review }
  const comparison = await simulate({ ...link, quantity: 1, days: 28 }, who)
  expect(comparison).toMatchObject({
    quantity: 15,
    days: 42,
    tested: { quantity: 1, days: 28, result: { reserved: 1 } },
  })
  expect(await optimize(link, who)).toHaveProperty('counteroffer')
  expect(await simulate({ ...link, quantity: 1, minutes: 55 }, who)).toMatchObject({
    status: 'invalid',
  })
  expect(await gatherContext(link, who)).toMatchObject({ quantity: 15, days: 42 })
  expect(JSON.stringify(comparison)).not.toMatch(
    /Private Jira story|APP-1|history":|Secret staff|payroll|accountId/,
  )
  const preview = await generateReport(link, who)
  if (!preview || !('operation_id' in preview)) throw Error('Missing delivery report confirmation')
  const confirmed = { ...link, confirmed: true, operation_id: preview.operation_id }
  const saved = await generateReport(confirmed, who)
  expect(saved).toMatchObject({ status: 'saved', revision: 1 })
  expect(await generateReport(confirmed, who)).toEqual(saved)
  expect((await ok('open', { review: input.review })).deliveryReports).toHaveLength(1)
  expect(mcp).toMatchObject({ mode: 'delivery', result: { status: 'short' } })
  expect(JSON.stringify([mcp, context])).not.toMatch(
    /APP-1|Product delivery|Secret staff|Private Jira story/,
  )
  expect(chat).toHaveBeenCalledTimes(1)
  expect(await invoke('investigate', input, 'someone')).toMatchObject({
    ok: false,
    code: 'forbidden',
  })
  expect(await invoke('investigate', { ...input, inquiry: 'c'.repeat(64) })).toMatchObject({
    ok: false,
  })
  expect(await invoke('investigate', { ...input, project: 'APP OR 1=1' })).toMatchObject({
    ok: false,
  })
  flags.denied = true
  expect(await invoke('investigate', input)).toMatchObject({ ok: false, code: 'forbidden' })
  expect(
    await gatherContext({ result_url: '/apps/123/reviews/' + input.review }, who),
  ).toMatchObject({
    status: 'forbidden',
  })
})
it('resolves duplicate readings of one checked clause in MCP and Rovo without guessing between scopes', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const quote = 'Deliver 15 features in project APP within six weeks.'
  const { review } = await ok('intake', {
    documents: [{ kind: 'file', title: 'Agreement.pdf', text: quote }],
  })
  const work = { unit: 'feature', days: 42, quantity: 15, project: 'APP' }
  const clause = { kind: 'delivery', subject: 'Delivery', passage: 'p1', quote }
  mockTool('read_contract', {
    summary: 'Delivery window.',
    terms: [
      { ...clause, work: { ...work, code: true, chart: 'bars' } },
      { ...clause, work: { ...work, chart: 'table' } },
    ],
  })
  const page = await ok('interpret', { review, offset: 0 })
  const [first, second] = page.reading?.terms.map((term) => term.inquiry) ?? []
  if (!first || !second || first === second) throw Error('Expected two delivery readings')
  projectFixture()
  await ok('investigate', { review, inquiry: first })
  await ok('investigate', { review, inquiry: second })
  const who = { principal: { accountId: 'owner' } }
  const link = { result_url: '/apps/123/reviews/' + review }
  const expected = {
    mode: 'delivery',
    quantity: 15,
    days: 42,
    linkedDevelopment: { linked: 1, open: 1 },
  }
  expect(await gatherContext(link, who)).toMatchObject(expected)
  expect(await gatherContext({ result_url: '/apps/123/reviews/' + review }, who)).toMatchObject(
    expected,
  )
  const choice = keyFor(review, 'investigated:' + second)
  db.set(choice, { project: 'APP', type: '9' })
  expect(await gatherContext(link, who)).toMatchObject({ status: 'needs_input' })
  db.delete(choice)
  expect(await gatherContext(link, who)).toMatchObject(expected)
  const key = keyFor(review, 'inquiry:' + second)
  const plan = await kvs.get<import('@/investigation/plan').Plan>(key)
  db.set(key, { ...plan, passage: 'p2' })
  expect(await gatherContext(link, who)).toMatchObject({ status: 'needs_input' })
})
it('resolves only necessary choices, remembers the scope and keeps alternatives out of the saved assessment', async () => {
  const input = await deliveryContract('Deliver fifteen features within six weeks.', {
    unit: 'feature',
    days: 42,
    quantity: 15,
    code: true,
  })
  const reads = projectFixture('stories')
  const select = await ok('investigate', input)
  expect(select.projects?.map((p) => p.key)).toEqual(['APP', 'OPS'])
  expect(select.result).toBeUndefined()
  const chooseType = await ok('investigate', { ...input, project: 'APP' })
  expect(chooseType.issue).toMatch(/work type/)
  expect(chooseType.types?.map((t) => t.id)).toEqual(['8', '9'])
  expect(reads).toHaveLength(0)
  const chosen = await ok('investigate', { ...input, project: 'APP', type: '8' })
  expect(chosen.result?.status).toBe('short')
  expect(
    (await ok('investigate', { ...input, quantity: 1, days: 40, preview: true })).quantity,
  ).toBe(1)
  expect(await ok('investigate', input)).toMatchObject({
    type: { id: '8' },
    project: { key: 'APP' },
    quantity: 15,
    days: 42,
  })
  projectFixture('wrong')
  expect((await invoke('investigate', input)).ok).toBe(false)
  projectFixture('incomplete')
  const partial = await ok('investigate', input)
  expect(partial).toMatchObject({
    quantity: 15,
    days: 42,
    issue: expect.stringMatching(/full history/),
  })
  expect(partial.history).toBeUndefined()
  expect(partial.result).toBeUndefined()
})
it('keeps signed Bitbucket evidence bound to the review, project and UTC date and separates payroll totals', async () => {
  const input = await deliveryContract('Merge 12 pull requests in project APP within six weeks.', {
    unit: 'pull request',
    quantity: 12,
    days: 42,
    project: 'APP',
  })
  const review = input.review
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const feed = await ok('changeFeed', {
    review,
    connect: { team: 'Engineering', publicKey: publicKey.export({ format: 'jwk' }).x as string },
    previous: null,
  })
  if (!feed) throw Error('Expected a connection')
  const target = pairing.parse(JSON.parse(Buffer.from(feed.pairing, 'base64url').toString()))
  const post = (body: string) => ingest({ method: 'POST', body })
  const data = {
    source: 'bitbucket' as const,
    counts: Array<number>(182).fill(1),
    through: today(),
    open: 2,
    project: 'APP',
  }
  const time = Date.now()
  expect(
    await post(signed({ ...data, through: today() - workDay }, target, privateKey, time)),
  ).toEqual({ outputKey: 'rejected' })
  expect(await post(signed(data, target, privateKey, time).replace('APP', 'OPS'))).toEqual({
    outputKey: 'rejected',
  })
  expect(await post(signed({ ...data, project: 'OTHER' }, target, privateKey, time))).toEqual({
    outputKey: 'accepted',
  })
  expect((await ok('investigate', input)).result).toBeUndefined()
  expect(await post(signed(data, target, privateKey, time + 1))).toEqual({ outputKey: 'accepted' })
  expect(
    await post(
      signed(
        { source: 'roster', month: '2027-01', count: 4, hours: 128 },
        target,
        privateKey,
        time,
      ),
    ),
  ).toEqual({ outputKey: 'accepted' })
  expect(await ok('investigate', input)).toMatchObject({
    result: { met: 4, status: 'consistent' },
    work: { team: 'Engineering', shifts: { hours: 128 } },
    repository: { merged: 182, open: 2 },
  })
  expect(workJira).not.toHaveBeenCalled()
  expect((await ok('readFeed', { review }))?.receipts).toHaveLength(1)
  await ok('changeFeed', { review, previous: feed.connection })
  expect((await ok('investigate', input)).result).toBeUndefined()
})
it('reads only an explicitly cited Confluence plan, rechecks its visibility and keeps its content out of model and tools', async () => {
  flags.namedPlan = true
  const input = await deliveryContract(
    'Deliver 15 features within six weeks per Confluence plan Roadmap.',
    { unit: 'feature', quantity: 15, days: 42, planTitle: 'Roadmap' },
  )
  projectFixture()
  const result = await ok('investigate', input)
  expect(result).toMatchObject({
    reference: { id: '82', title: 'Roadmap', version: 2 },
    project: { key: 'APP' },
    result: { completed: 5 },
  })
  expect(JSON.stringify([result, vi.mocked(chat).mock.calls])).not.toContain(
    'Confidential strategy',
  )
  flags.closed = true
  const locked = await ok('investigate', input)
  expect(locked.reference).toBeUndefined()
  expect(locked.result).toBeUndefined()
  expect(locked.issue).toContain('project')
})
it('skips invented project plans and refuses ambiguous or superseded delivery evidence', async () => {
  flags.namedPlan = true
  const input = await deliveryContract('Deliver 15 features within six weeks.', {
    unit: 'feature',
    quantity: 25,
    days: 42,
    planTitle: 'Roadmap',
  })
  const reply = await ok('investigate', input)
  expect(reply.days).toBe(42)
  expect(reply.quantity).toBeUndefined()
  expect(workJira).not.toHaveBeenCalled()
  projectFixture()
  const checked = await ok('investigate', { ...input, quantity: 15 })
  expect(checked.reference).toBeUndefined()
  expect(checked.result).toBeUndefined()
  const text = 'The supplier shall not deliver 15 features in six weeks.'
  expect(
    grounded(
      {
        summary: '',
        terms: [
          {
            kind: 'delivery',
            quote: text,
            subject: 'Delivery',
            passage: 'p1',
            work: { quantity: 15, unit: 'feature', days: 42 },
          },
        ],
      },
      [{ id: 'p1', text, location: 'contract', state: 'candidate' }],
      [],
    ).terms,
  ).toHaveLength(0)
})
it('pins the approved evidence, confirms matching Jira work and checks active delivery without a repository or payroll', async () => {
  const input = await deliveryContract('Deliver 15 features in project APP within six weeks.', {
    unit: 'feature',
    days: 42,
    quantity: 15,
    project: 'APP',
    chart: 'bars',
  })
  const { review } = input
  projectFixture()
  const evidence = await ok('investigate', input)
  const stamp = evidence.stamp ?? ''
  expect(evidence.history?.items).toHaveLength(6)
  expect(evidence.history?.excluded?.[0]).toMatchObject({ reason: 'cancelled' })
  expect(JSON.stringify(evidence)).not.toMatch(/Private Jira story|Secret staff/)
  const proposal = {
    ...input,
    stamp,
    revision: 0,
    offer: { days: 56, quantity: 2 },
    reason: '',
    notify: false,
  }
  expect((await invoke('recordDelivery', { ...proposal, stamp: 'a'.repeat(64) })).ok).toBe(false)
  const first = await ok('recordDelivery', proposal)
  expect(first.record.revision).toBe(1)
  const enrollment = {
    policy: defaultPolicy(true),
    until: new Date(today() + 90 * workDay).toISOString().slice(0, 10),
  }
  expect((await invoke('confirmDelivery', { review, id: first.record.id, enrollment })).ok).toBe(
    false,
  )
  const approved = await ok('recordDelivery', {
    ...proposal,
    revision: 1,
    choice: 'revise',
    notify: true,
  })
  const id = approved.record.id
  expect((await ok('open', { review })).delivery?.choice).toBe('revise')
  expect((await invoke('savedDelivery', { review, id }, 'other')).ok).toBe(false)
  const report = {
    ...input,
    stamp,
    revision: 2,
    settings: { audience: 'Executive' as const, charts: true, detailed: true, evidence: false },
    operation: 'd'.repeat(32),
    save: true,
  }
  const saved = await ok('deliveryReport', { ...report, selection: id })
  expect(saved.data.selection?.choice).toBe('revise')
  expect((await ok('open', { review })).deliveryReports).toHaveLength(1)
  expect(
    (
      await invoke('confirmDelivery', {
        review,
        id,
        enrollment,
        scope: { kind: 'label', value: 'x" OR 1=1' },
      })
    ).ok,
  ).toBe(false)
  expect(
    (
      await invoke('confirmDelivery', {
        review,
        id: first.record.id,
        enrollment,
        scope: { kind: 'project', value: '' },
      })
    ).ok,
  ).toBe(false)
  const watch = await ok('confirmDelivery', {
    review,
    id,
    enrollment,
    scope: { kind: 'new', value: '' },
  })
  expect(watch.delivery?.inquiry).toBe(input.inquiry)
  expect((await invoke('recordDelivery', { ...proposal, revision: 2 })).ok).toBe(false)
  expect(await ok('deliveryProgress', { review })).toMatchObject({
    done: 0,
    target: 2,
    open: 0,
    status: 'tracking',
  })
  await checkContract(review, undefined, 'scheduled')
  expect((await ok('welcome', {})).recent[0]?.watch?.scheduled).toBeTruthy()
  const base = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(base + workDay)
  try {
    projectFixture('complete', { created: base + 1000, blocked: true })
    await checkContract(review, undefined, 'scheduled')
    await checkContract(review, undefined, 'scheduled')
    expect(await ok('deliveryProgress', { review })).toMatchObject({
      open: 1,
      blocked: 1,
      status: 'risk',
    })
    const risk = (await ok('alertDetails', { review })).filter(
      (a) => a.message === 'Delivery at risk',
    )
    expect(risk).toHaveLength(1)
    expect(JSON.stringify((await ok('welcome', {})).recent[0]?.notices)).not.toContain(
      'Delivery at risk',
    )
    projectFixture('complete', { created: base + 1000, done: base + 2000 })
    expect(await ok('deliveryProgress', { review })).toMatchObject({
      done: 1,
      open: 0,
      status: 'tracking',
    })
    clock.mockReturnValue(base + 58 * workDay)
    await checkContract(review, undefined, 'scheduled')
    expect(await ok('deliveryProgress', { review })).toMatchObject({ done: 1, status: 'missed' })
    expect(
      (await ok('alertDetails', { review })).some((a) => a.message === 'Delivery target missed'),
    ).toBe(true)
    projectFixture('complete', { created: base - workDay })
    expect((await invoke('alertDetails', { review })).ok).toBe(false)
  } finally {
    clock.mockRestore()
    projectFixture()
  }
  expect(
    (await ok('deliveryReport', { ...report, record: saved.report.id, save: false })).report.id,
  ).toBe(saved.report.id)
  flags.denied = true
  expect((await invoke('savedDelivery', { review, id })).ok).toBe(false)
  expect((await invoke('deliveryProgress', { review })).ok).toBe(false)
  expect(
    (await invoke('deliveryReport', { ...report, record: saved.report.id, save: false })).ok,
  ).toBe(false)
})

it('compares a saved payment schedule without changing it and binds financial reports to the reviewed revision', async () => {
  const { review } = await ok('intake', {
    documents: [{ title: 'Lease', kind: 'text', text: 'Monthly rent including a service charge.' }],
  })
  const price = { amount: 140, charge: 10, due: '2027-01-01' }
  const schedule = {
    review,
    revision: 0,
    reason: '',
    notify: false,
    plan: {
      kind: 'lease' as const,
      months: 12,
      currency: 'USD',
      zone: 'UTC',
      passage: 'p1',
      current: { ...price, amount: 110 },
      proposal: price,
      offer: { ...price, amount: 130 },
      dates: [],
    },
  }
  await ok('plan', schedule)
  const who = { principal: { accountId: 'owner' } }
  const link = { result_url: '/apps/123/reviews/' + review + '/schedule' }
  expect(await gatherContext(link, who)).toMatchObject({
    mode: 'financial',
    months: 12,
    hasCounteroffer: true,
  })
  expect(await simulate({ ...link, amount: 120.5 }, who)).toMatchObject({
    currency: 'USD',
    current: { total: 1440 },
    proposal: { total: 1800 },
    proposalChangeFromCurrent: 360,
    counteroffer: { total: 1680 },
    tested: { total: 1566, changeFromProposal: -234 },
  })
  expect(await optimize(link, who)).toMatchObject({ lowerCost: 'counteroffer' })
  expect(await simulate({ ...link, amount: 0, days: 21 }, who)).toMatchObject({ status: 'invalid' })
  expect(await simulate({ ...link, amount: -1 }, who)).toMatchObject({ status: 'invalid' })
  expect(await simulate(link, { principal: { accountId: 'other' } })).toMatchObject({
    status: 'forbidden',
  })
  expect((await ok('open', { review })).plan?.revision).toBe(1)
  const preview = await generateReport(link, who)
  if (!preview || !('operation_id' in preview)) throw Error('Missing confirmation reference')
  const request = { ...link, operation_id: preview.operation_id, confirmed: true }
  expect(await generateReport(request, who)).toMatchObject({
    status: 'generated',
    report: { proposal: { total: 1800 } },
  })
  await ok('plan', {
    ...schedule,
    revision: 1,
    plan: { ...schedule.plan, proposal: { ...price, amount: 165 } },
  })
  expect(await generateReport(request, who)).toMatchObject({ status: 'changed' })
})

const agentOwner = { principal: { accountId: 'owner' } }
async function previewSource(source: object) {
  const preview = await readContract(source, agentOwner)
  expect(preview).toMatchObject({
    status: 'confirmation_required',
    operation_id: expect.any(String),
  })
  if (!('operation_id' in preview)) throw Error('Missing confirmation')
  return { ...source, operation_id: preview.operation_id, confirmed: true }
}
async function reviewFromChat(source: object) {
  const saved = await readContract(await previewSource(source), agentOwner)
  expect(saved).toMatchObject({
    status: 'saved',
    url: expect.stringContaining('/apps/123/reviews/'),
  })
  if (!('url' in saved)) throw Error('Missing review link')
  return { result_url: saved.url }
}
it('agent intake previews privately and binds approval to its caller and exact file contents', async () => {
  const source = {
    contract_text: 'Contact may@example.org. Fix 15 bugs in six weeks.',
    file_name: 'Delivery.pdf',
  }
  const preview = await readContract(source, agentOwner)
  expect(JSON.stringify(preview)).not.toContain('may@example.org')
  expect(JSON.stringify([...db.values()])).not.toContain('Fix 15 bugs')
  expect((await ok('welcome', {})).recent).toHaveLength(0)
  const input = await previewSource(source)
  expect(
    await readContract({ ...input, contract_text: 'Different terms' }, agentOwner),
  ).toMatchObject({ status: 'forbidden' })
  expect(await readContract({ ...input, file_name: 'Other.pdf' }, agentOwner)).toMatchObject({
    status: 'forbidden',
  })
  expect(await readContract(input, { principal: { accountId: 'other' } })).toMatchObject({
    status: 'forbidden',
  })
  expect(await readContract(input, {})).toMatchObject({ status: 'forbidden' })
  expect(await readContract({ ...source, confirmed: true }, agentOwner)).toMatchObject({
    status: 'forbidden',
  })
  expect((await ok('welcome', {})).recent).toHaveLength(0)
  const saved = await readContract(input, agentOwner)
  expect(saved).toMatchObject({
    status: 'saved',
    url: expect.stringMatching(/^https:\/\/team\.atlassian\.net\/apps\/123\/reviews\//),
  })
  expect(JSON.stringify(saved)).not.toContain('may@example.org')
  expect(await readContract(input, agentOwner)).toEqual(saved)
  const entries = (await ok('welcome', {})).recent
  expect(entries).toHaveLength(1)
  const review = entries[0]?.id ?? ''
  const data = await ok('open', { review })
  expect(data.source).toMatchObject({
    kind: 'file',
    title: 'Delivery.pdf',
    passages: [{ text: source.contract_text }],
  })
  expect((await invoke('open', { review }, 'other')).ok).toBe(false)
  expect(await ok('audit', { review })).toHaveLength(1)
  await ok('remove', { review })
  expect(await readContract(input, agentOwner)).toMatchObject({ status: 'forbidden' })
  expect((await ok('welcome', {})).recent).toHaveLength(0)
})
it('agent intake rejects invalid and ambiguous sources and expired confirmations', async () => {
  for (const invalid of [
    {},
    { contract_text: ' ' },
    { contract_text: 'x'.repeat(120001) },
    { contract_text: '%PDF-1.7' },
    { contract_text: 'https://example.org/file.pdf' },
    { contract_text: 'text', file_name: '../proposal.pdf' },
    { contract_text: 'text', offset: 0 },
    { contract_text: 'text', actor: 'other' },
    { contract_text: 'text', result_url: '/apps/123/reviews/' + 'f'.repeat(32) },
    { contract_text: 'text', confluence_url: 'https://team.atlassian.net/wiki/pages/42' },
    { confluence_url: 'https://team.atlassian.net.evil.test/wiki/pages/42' },
    { confluence_url: 'https://team.atlassian.net/wiki/pages/viewpage.action?pageId=42&pageId=55' },
  ])
    expect(await readContract(invalid, agentOwner)).toMatchObject({ status: 'invalid' })
  const input = await previewSource({ contract_text: 'Check these terms' })
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000)
  try {
    expect(await readContract(input, agentOwner)).toMatchObject({ status: 'expired' })
  } finally {
    now.mockRestore()
  }
  expect((await ok('welcome', {})).recent).toHaveLength(0)
})
it('agent intake verifies the Confluence tenant, page version and permission before saving', async () => {
  const link = {
    confluence_url: 'https://team.atlassian.net/wiki/spaces/DEV/pages/42/Terms?foo=bar',
  }
  expect(
    await readContract(
      { confluence_url: link.confluence_url.replace('team.', 'other.') },
      agentOwner,
    ),
  ).toMatchObject({ status: 'forbidden' })
  const input = await previewSource(link)
  flags.closed = true
  expect(await readContract(input, agentOwner)).toMatchObject({ status: 'forbidden' })
  flags.closed = false
  flags.version = 2
  expect(await readContract(input, agentOwner)).toMatchObject({ status: 'forbidden' })
  expect((await ok('welcome', {})).recent).toHaveLength(0)
  const args = await reviewFromChat({
    confluence_url: 'https://team.atlassian.net/wiki/pages/viewpage.action?pageId=42',
  })
  expect(await readContract(args, agentOwner)).toMatchObject({
    version: 2,
    passages: [{ minutes: 240 }],
  })
  flags.closed = true
  expect(await readContract(args, agentOwner)).toMatchObject({ status: 'forbidden' })
})
it('agent intake checks delivery without opening the dashboard or re-entering the review link', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const quote = 'Deliver 15 features in project APP within six weeks.'
  const input = await reviewFromChat({ contract_text: quote })
  expect(chat).not.toHaveBeenCalled()
  mockTool('read_contract', {
    summary: 'Delivery window.',
    terms: [
      {
        kind: 'delivery',
        subject: 'Project delivery',
        passage: 'p1',
        quote,
        work: { unit: 'feature', days: 42, quantity: 15, project: 'APP', code: true },
      },
    ],
  })
  projectFixture()
  const context = await gatherContext(input, agentOwner)
  expect(context).toMatchObject({
    mode: 'delivery',
    quantity: 15,
    days: 42,
    result: { completed: 5, reserved: 1 },
  })
  expect(JSON.stringify(context)).not.toMatch(/Private Jira story|Secret staff/)
  expect(await simulate({ ...input, quantity: 3, days: 56 }, agentOwner)).toMatchObject({
    tested: { quantity: 3, days: 56 },
  })
  expect(await optimize(input, agentOwner)).toMatchObject({ mode: 'delivery' })
  expect(await generateReport(input, agentOwner)).toMatchObject({ status: 'confirmation_required' })
  expect(chat).toHaveBeenCalledTimes(1)
})
it('agent intake prices an explicit rental period and keeps the calculation separate from a scheduled payment', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const quote = 'Monthly rent is USD 21000 for 12 months.'
  const input = await reviewFromChat({ contract_text: quote })
  mockTool('read_contract', {
    summary: 'Rent.',
    terms: [
      {
        kind: 'lease',
        subject: 'Rent',
        passage: 'p1',
        quote,
        months: 12,
        amount: 21000,
        currency: 'USD',
      },
    ],
  })
  expect(await gatherContext(input, agentOwner)).toMatchObject({
    mode: 'financial',
    proposal: { total: 252000 },
    preview: true,
  })
  expect(await simulate({ ...input, amount: 19000 }, agentOwner)).toMatchObject({
    tested: { total: 228000, changeFromProposal: -24000 },
  })
  const preview = await generateReport(input, agentOwner)
  if (!('operation_id' in preview)) throw Error('Missing confirmation')
  expect(
    await generateReport(
      { ...input, operation_id: preview.operation_id, confirmed: true },
      agentOwner,
    ),
  ).toMatchObject({ status: 'generated', report: { proposal: { total: 252000 } } })
  expect((await ok('welcome', {})).recent[0]?.plan).toBeFalsy()
  expect(chat).toHaveBeenCalledTimes(1)
})
it('waits for the rest of a document and asks which commitment to assess when two apply', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const first = 'Monthly rent for the office is USD 21000 for 12 months.'
  const second = 'Monthly rent for storage is USD 1200 for 12 months.'
  const page = 'The parties acknowledge receipt of this schedule. '.repeat(88)
  const args = await reviewFromChat({
    contract_text: [first, page, page, page, second].join('\n'),
    file_name: 'Rental schedule.pdf',
  })
  for (const [passage, quote, amount] of [
    ['p1', first, 21000],
    ['p5', second, 1200],
  ] as const) {
    mockTool('read_contract', {
      summary: 'Rent.',
      terms: [
        { kind: 'lease', subject: 'Rent', passage, quote, months: 12, amount, currency: 'USD' },
      ],
    })
  }
  expect(await gatherContext(args, agentOwner)).toMatchObject({ status: 'continue' })
  const result = await gatherContext(args, agentOwner)
  expect(result).toMatchObject({
    status: 'needs_input',
    next_step: expect.stringContaining('Several'),
  })
  expect(result).not.toHaveProperty('proposal')
  expect(chat).toHaveBeenCalledTimes(2)
})

it('keeps a separate fee out of recurring rent until its frequency is verified', async () => {
  vi.stubEnv('TZU_AI', 'development')
  const quote = 'Monthly rent is USD 21000 for 12 months, plus a fee of 105.'
  const args = await reviewFromChat({ contract_text: quote })
  mockTool('read_contract', {
    summary: 'Rent and fee.',
    terms: [
      {
        kind: 'lease',
        subject: 'Rent',
        passage: 'p1',
        quote,
        months: 12,
        amount: 21000,
        charge: 105,
        currency: 'USD',
      },
    ],
  })
  expect(await simulate({ ...args, amount: 19000 }, agentOwner)).toMatchObject({
    preview: true,
    proposal: { total: 252000 },
    tested: { total: 228000 },
    excludedCharge: 105,
    limitation: expect.stringContaining('Base rent only'),
  })
})

it('agent intake checks a scoped resolution target in Jira without exposing or inventing a support team', async () => {
  vi.stubEnv('TZU_AI', 'development')
  flags.anonymous = true
  const now = new Date()
  flags.created = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 5, 10)
  const quote = 'Resolve 90% within 24 hours each month for all requests in Jira project HELP.'
  const input = await reviewFromChat({ contract_text: quote })
  mockTool('read_contract', {
    summary: 'Resolution.',
    projectScope: quote,
    project: 'HELP',
    terms: [
      {
        kind: 'resolution',
        subject: 'All requests',
        passage: 'p1',
        quote,
        minutes: 1440,
        target: 9000,
      },
    ],
  })
  expect(await gatherContext(input, agentOwner)).toMatchObject({
    mode: 'service',
    metric: 'resolution',
    targetPercent: 90,
    observed: 1,
    preview: true,
  })
  expect(await simulate({ ...input, minutes: 60 }, agentOwner)).toMatchObject({ testedMinutes: 60 })
  expect(flags.commentCalls).toBe(0)
  flags.denied = true
  expect(await gatherContext(input, agentOwner)).toMatchObject({ status: 'forbidden' })
})
it('agent intake asks about incomplete evidence and never substitutes a text pattern for the AI reading', async () => {
  const quote = 'First reply within 1 hour for 90% of cases.'
  const args = await reviewFromChat({ contract_text: quote })
  expect(await gatherContext(args, agentOwner)).toMatchObject({
    status: 'needs_input',
    next_step: 'AI is off for this workspace.',
  })
  vi.stubEnv('TZU_AI', 'development')
  mockTool('read_contract', {
    summary: 'First reply.',
    terms: [{ kind: 'reply', subject: 'Cases', passage: 'p1', quote, minutes: 60, target: 9000 }],
  })
  expect(await gatherContext(args, agentOwner)).toMatchObject({
    status: 'needs_input',
    minutes: 60,
    next_step: expect.stringContaining('replies'),
  })
  expect(workJira).not.toHaveBeenCalledWith(
    expect.stringContaining('search/jql'),
    expect.anything(),
  )
})
