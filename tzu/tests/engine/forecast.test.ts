import { expect, it } from 'vitest'
import { monthStart } from '@/engine/clock'
import type { Snapshot, Terms } from '@/engine/types'
import { dailyCounts, prepare, project } from '@/forecast/demand'
import { coverage, queue, type Schedule } from '@/forecast/roster'
import { recommended, recordedEffort, simulate } from '@/forecast/simulate'

const now = Date.parse('2026-12-14T00:00Z')
const time = (s: string) => Date.parse(s + 'Z')
const first = time('2026-06-01T09:00')
const history: Snapshot = {
  id: 'history',
  from: '2026-06',
  through: '2026-11',
  cutoff: now,
  zone: 'UTC',
  gaps: [],
  tickets: Array.from({ length: 366 }, (_, i) => ({
    id: String(i),
    key: 'A-' + i,
    created: first + Math.floor(i / 2) * 86400000,
    service: i % 2 ? 'Core' : 'Other',
    events: [],
    complete: true,
  })),
}
const shift = { start: 540, end: 600, days: [1, 2, 3, 4, 5, 6, 7], people: 1 }
const plan: Schedule = {
  goal: 90,
  shifts: [shift],
  extra: shift,
  closed: [],
  handling: [
    { service: 'Core', minutes: 25 },
    { service: 'Other', minutes: 25 },
  ],
}
const strict: Terms = {
  label: 'Proposal',
  limits: [
    { service: 'Core', minutes: 30 },
    { service: 'Other', minutes: null },
  ],
  target: 9500,
}
const loose: Terms = {
  ...strict,
  label: 'Counteroffer',
  limits: [
    { service: 'Core', minutes: 50 },
    { service: 'Other', minutes: 50 },
  ],
}

it('uses local dates, preserves zero days and never trains on an incomplete month', () => {
  const a = prepare(history, now)
  if ('problem' in a) throw Error(a.problem)
  expect(a.demand.requests).toEqual({ low: 62, median: 62, high: 62 })
  expect(a.demand.tests).toHaveLength(3)
  expect(a.demand.error).toBe(0)
  const open = history.tickets.map((t) => ({ ...t, id: 'open' + t.id, created: now - 1 }))
  const b = prepare({ ...history, through: '2026-12', tickets: [...history.tickets, ...open] }, now)
  if ('problem' in b) throw Error(b.problem)
  expect(b.demand).toEqual(a.demand)
  expect(b.draws).toEqual(a.draws)
  const days = dailyCounts('2026-10', '2026-10', 'America/New_York', [
    { created: time('2026-10-02T01:00') },
  ])
  expect(days.slice(0, 2).map((d) => d.count)).toEqual([1, 0])
})
it('withholds a forecast on gaps, duplicates, sparse, stale or incomplete data', () => {
  for (const changes of [
    { gaps: ['single'] },
    { from: '2026-09' },
    { through: '2026-10' },
    { cutoff: now - 30 * 86400000 },
    { tickets: history.tickets.slice(0, 59) },
    { tickets: history.tickets.concat(history.tickets) },
    { tickets: history.tickets.map((t) => ({ ...t, complete: false })) },
  ]) {
    expect(prepare({ ...history, ...changes }, now)).toHaveProperty('problem')
  }
  const days = dailyCounts('2026-06', '2026-11', 'UTC', history.tickets)
  expect(project(days.slice(1), '2026-12')).toHaveProperty('problem')
  expect(
    project(
      days.map((d) => (d.date.startsWith('2026-11') ? { ...d, count: 10 } : d)),
      '2026-12',
    ),
  ).toMatchObject({ problem: expect.stringContaining('unpredictable') })
})
it('pairs burst arrivals across offers, keeps excluded work, and counts paid shifts', () => {
  const forecast = simulate(history, now, [strict, loose], plan, [])
  if ('problem' in forecast) throw Error(forecast.problem)
  const { rows, goal } = forecast.result
  expect(rows[0]?.options.map((o) => o.successes)).toEqual([0, 1000])
  expect(recommended(rows[0]?.options ?? [], goal)?.hours).toBe(31)
  expect(recommended(rows[1]?.options ?? [], goal)?.hours).toBe(0)
  expect(recommended(rows[0]?.options.slice(0, 1) ?? [], goal)).toBeUndefined()
})
it('requires complete, stage-specific evidence for every service', () => {
  const readings = history.tickets.map((t) => ({ id: t.id, reply: 25 }))
  const automatic = { ...plan, handling: plan.handling.map(({ service }) => ({ service })) }
  expect(recordedEffort(history.tickets, readings.slice(1)).totals.has('Other')).toBe(false)
  expect(simulate(history, now, [strict], automatic, readings.slice(1))).toHaveProperty('problem')
  expect(
    simulate(history, now, [{ ...strict, metric: 'resolution' }], automatic, readings),
  ).toHaveProperty('problem')
  expect(simulate(history, now, [strict], automatic, readings)).toHaveProperty('result')
})
it('counts elapsed shift hours across DST, holidays and unfinished work', () => {
  const extra = { ...shift, start: 0, end: 240, days: [7] }
  const schedules = coverage(
    '2026-03',
    'America/New_York',
    { ...plan, extra, closed: ['2026-03-01'] },
    monthStart('2026-04', 'America/New_York'),
  )
  expect(schedules[1]?.hours).toBe(15)
  const serve = queue({
    hours: 0,
    extra: 0,
    lanes: [
      [
        { start: 0, end: 10 },
        { start: 20, end: 30 },
      ],
    ],
  })
  expect(serve(5, 7)).toBe(22)
  expect(serve(6, 8)).toBe(30)
  expect(serve(9, 1)).toBe(Infinity)
})
it('compares the exact working calendar, including the deadline boundary', () => {
  const calendar = { start: 540, end: 600, holidays: ['2027-01-01'] }
  const result = simulate(
    history,
    now,
    [{ ...loose, calendar }],
    { ...plan, closed: calendar.holidays },
    [],
  )
  if ('problem' in result) throw Error(result.problem)
  expect(result.result.rows[0]?.options[1]?.successes).toBe(1000)
})
