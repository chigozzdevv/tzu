import { describe, expect, it } from 'vitest'
import { reconcile } from '@/clauses/bind'
import { bindWork } from '@/clauses/work'
import { bitbucket } from '@/cli/bitbucket'
import { dayMs, deliveryForecast, historyDays, type WorkItem } from '@/engine/delivery'
import { deliveryReport, unitsOf } from '@/reports/delivery'
import type { Obligation } from '@/shared/insights'

const checked = Date.UTC(2026, 11, 15)
const ago = (days: number) => checked - dayMs * days
const completion = (n: number, points?: number): WorkItem => ({
  key: 'APP-' + n,
  created: ago(n + 8),
  done: ago(n),
  active: false,
  estimate: 7200,
  points,
  sprint: { id: n, start: ago(n + 9), end: ago(n - 1) },
})
const clause = 'Deliver 15 features for project APP within six weeks.'
const delivery: Obligation = {
  quote: clause,
  kind: 'delivery',
  passage: 'p1',
  subject: 'Features',
  work: { quantity: 15, unit: 'feature', days: 42, project: 'APP', code: true },
}
describe('Project commitments', () => {
  it('grounds the AI plan in the quoted quantity, unit, period and exact project key', () => {
    expect(bindWork(delivery, clause)).toEqual(delivery)
    for (const quote of [
      'Deliver 115 features in sixteen weeks.',
      'Deliver 15 tasks in six working weeks.',
      'Deliver 3 to 15 features in 43 days.',
    ]) {
      expect(bindWork({ ...delivery, quote }, quote).work).toEqual({ unit: 'feature', code: true })
    }
    expect(bindWork({ ...delivery, kind: 'reply' }, clause).work).toBeUndefined()
    expect(bindWork(delivery, clause + ' Subject to acceptance.').work?.days).toBeUndefined()
    expect(bindWork(delivery, clause + ' Subject to acceptance.').question).toBeTruthy()
    expect(
      reconcile([
        { ...delivery, inquiry: 'test' },
        { ...delivery, work: { unit: 'feature', quantity: 30 } },
      ]).every((t) => t.question && !t.inquiry),
    ).toBe(true)
  })
  it('includes empty periods, deduplicates due work already in progress and never counts the backlog as completed', () => {
    const items: WorkItem[] = [
      completion(161, 3),
      completion(110, 8),
      completion(1, 5),
      { key: 'APP-2', created: ago(1), due: '2026-12-20', active: true, remaining: 5400 },
      { key: 'APP-3', created: ago(15), active: false },
      { key: 'APP-4', created: ago(12), due: '2027-02-16', active: false },
    ]
    const result = deliveryForecast(1, 42, checked, { items, cancelled: 1, omitted: 0 })
    expect(result.periods.map((p) => p.completed)).toEqual([1, 1, 0, 1])
    expect(result).toMatchObject({
      status: 'short',
      typical: 1,
      reserved: 1,
      shortfall: 1,
      pending: 3,
      unscheduled: 1,
      met: 0,
      remainingHours: 2,
      estimatedHours: 2,
      medianDays: 8,
      velocity: { sprints: 3, points: 5 },
    })
  })
  it('keeps missing points and mismatched payroll periods out of the estimates', () => {
    const items = [completion(165, 5), completion(108, 2), completion(61), completion(4, 3)]
    const result = deliveryForecast(15, 42, checked, { items, omitted: 0, cancelled: 0 })
    expect(result.velocity).toBeUndefined()
    expect(unitsOf('story', 2)).toBe('2 stories')
    const estimate = (month: string, hours: number) =>
      deliveryReport(delivery, {
        checked,
        result,
        quantity: 15,
        days: 42,
        gaps: [],
        work: {
          team: 'Delivery',
          payroll: { cents: 500000, month: '2026-10' },
          worked: { month, hours },
        },
      })
        .sections.flatMap((s) => s.lines)
        .find((line) => line.startsWith('Estimated labour cost'))
    expect(estimate('2026-10', 100)).toContain('USD 1500.00')
    expect(estimate('2026-09', 100)).toBeUndefined()
    expect(estimate('2026-10', 0)).toBeUndefined()
  })
  it('withholds verdicts on incomplete evidence, short histories and missing activity', () => {
    for (const rows of [[], [completion(10)]])
      expect(
        deliveryForecast(1, 42, checked, { items: rows, omitted: 0, cancelled: 0 }).status,
      ).toBe('insufficient')
    expect(
      deliveryForecast(1, 42, checked, { items: [completion(150)], omitted: 1, cancelled: 0 })
        .shortfall,
    ).toBeUndefined()
    expect(
      deliveryForecast(1, 90, checked, { items: [completion(160)], omitted: 0, cancelled: 0 })
        .status,
    ).toBe('insufficient')
    expect(() => deliveryForecast(1, 0, checked, { through: checked, counts: [] })).toThrow()
    expect(() => deliveryForecast(1, 14, checked, { through: checked, counts: [1] })).toThrow()
  })
  it('uses full UTC windows, with no credit for work completed today', () => {
    const items = [completion(165), completion(108), completion(61), completion(4), completion(0)]
    const result = deliveryForecast(1, 42, checked + 12000, { items, omitted: 0, cancelled: 0 })
    expect(result).toMatchObject({ completed: 4, met: 4, status: 'consistent' })
    expect(result.periods.at(-1)?.through).toBe('2026-12-14')
    expect(
      deliveryForecast(1, 42, checked, { items: items.slice(0, 3), omitted: 0, cancelled: 0 })
        .status,
    ).toBe('mixed')
  })
})
describe('Bitbucket Cloud collection', () => {
  const env = { BITBUCKET_TOKEN: 'controlled-token', BITBUCKET_REPOSITORY: 'team/code' }
  it('follows pagination and transmits only aggregate counts, using the merge date', async () => {
    const visited: string[] = []
    const data = await bitbucket(
      'APP',
      env,
      async (input, init) => {
        const url = new URL(String(input))
        visited.push(url.href)
        expect(url.origin).toBe('https://api.bitbucket.org')
        expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer controlled-token')
        expect(init?.redirect).toBe('error')
        expect(url.searchParams.get('fields')).not.toMatch(/author|title|description/)
        if (url.searchParams.get('state') === 'OPEN')
          return Response.json({ values: [{ id: 1, state: 'OPEN', title: 'private' }] })
        expect(url.searchParams.get('q')).toContain('state = "MERGED" AND closed_on >= ')
        expect(url.searchParams.get('q')).toContain('AND closed_on < ')
        if (url.searchParams.has('page'))
          return Response.json({
            size: 2,
            values: [{ id: 3, state: 'MERGED', closed_on: new Date(ago(8)).toISOString() }],
          })
        return Response.json({
          size: 2,
          next: url.href + '&page=2',
          values: [
            {
              id: 2,
              state: 'MERGED',
              closed_on: new Date(ago(45)).toISOString(),
              author: 'secret',
            },
          ],
        })
      },
      checked,
    )
    expect(visited).toHaveLength(3)
    expect(data.counts).toHaveLength(historyDays)
    expect(data.counts.at(-8)).toBe(1)
    expect(data.counts.at(-45)).toBe(1)
    expect(data.open).toBe(1)
    expect(JSON.stringify(data)).not.toMatch(/secret|private|token|team|code/)
    expect(deliveryForecast(1, 42, checked, data).met).toBe(2)
  })
  it('rejects incomplete reads, duplicates, invalid and cross-repository pagination', async () => {
    for (const page of [
      { size: 3, values: [] },
      {
        values: [
          { id: 1, state: 'OPEN' },
          { id: 1, state: 'OPEN' },
        ],
      },
      { values: [], next: 'https://example.org/other' },
      { values: [], next: 'https://api.bitbucket.org/2.0/repositories/team/other/pullrequests' },
    ]) {
      let count = 0
      await expect(
        bitbucket(
          'APP',
          env,
          async () => {
            count++
            return Response.json(page)
          },
          checked,
        ),
      ).rejects.toThrow()
      expect(count).toBe(1)
    }
    await expect(
      bitbucket(
        'APP',
        env,
        async (url) =>
          Response.json({
            values: String(url).includes('MERGED') ? [{ id: 7, state: 'MERGED' }] : [],
          }),
        checked,
      ),
    ).rejects.toThrow(/merge date/)
  })
})
