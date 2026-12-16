import { expect, it } from 'vitest'
import { monthStart } from '@/engine/clock'
import type { Snapshot, Terms } from '@/engine/types'
import { collision, scheduledHours } from '@/forecast/allocation'
import { dailyCounts, prepare, project } from '@/forecast/demand'
import { coverage, queue, type Schedule } from '@/forecast/roster'
import { recommended, recordedEffort, simulate } from '@/forecast/simulate'
import { initialize, roll } from '@/forecast/tracking'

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
it('checks the right evidence for resolution and reply forecasts', () => {
  const tickets = history.tickets.map((t) => ({
    ...t,
    complete: false,
    resolved: t.created + 60000,
  }))
  const snapshot = { ...history, tickets }
  const resolution = { ...strict, metric: 'resolution' as const }
  expect(prepare(snapshot, now)).toHaveProperty('problem')
  expect(simulate(snapshot, now, [strict], plan, [])).toHaveProperty('problem')
  expect(simulate(snapshot, now, [resolution], plan, [])).toHaveProperty('result')
  const open = tickets.map((t) => ({ ...t, resolved: null }))
  expect(prepare({ ...snapshot, tickets: open }, now, true)).toHaveProperty('demand')
  for (const change of [
    { resolved: undefined },
    { resolved: first - 1 },
    { resolved: now + 1 },
    { resolved: Number.NaN },
    { uncertainCustomer: true },
    { service: null },
  ]) {
    const changed = tickets.map((t, i) => (i === 0 ? { ...t, ...change } : t))
    expect(prepare({ ...snapshot, tickets: changed }, now, true)).toHaveProperty('problem')
  }
  expect(prepare({ ...snapshot, gaps: ['page missing'] }, now, true)).toHaveProperty('problem')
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
it('keeps date blocks contiguous, aligns local weekdays and never sees the holdout when training', () => {
  const data = prepare(history, now)
  if ('problem' in data) throw Error(data.problem)
  for (const trial of data.draws.slice(0, 10)) {
    expect(trial.every((index, i) => data.history[index]?.weekday === ((i + 4) % 7) + 1)).toBe(true)
    expect(trial.filter((index, i) => i && trial[i - 1] !== index - 1).length).toBeLessThanOrEqual(
      5,
    )
  }
  const perturbed = project(
    data.history.map((d) =>
      d.date.startsWith('2026-11') && d.weekday === 3 ? { ...d, count: 4 } : d,
    ),
    '2026-12',
  )
  if ('problem' in perturbed) throw Error(perturbed.problem)
  expect(perturbed.demand.tests.at(-1)?.predicted).toBe(data.demand.tests.at(-1)?.predicted)
  expect(perturbed.demand.error).toBeGreaterThan(0)
})
it('withholds on a new service, impossible inputs or exhausted processing time', () => {
  const tickets = history.tickets.map((t, i) => (i < 4 ? { ...t, service: 'New' } : t))
  expect(simulate({ ...history, tickets }, now, [strict], plan, [])).toMatchObject({
    problem: expect.stringContaining('three recent'),
  })
  expect(
    simulate(
      history,
      now,
      [strict],
      { ...plan, handling: plan.handling.map((h) => ({ ...h, minutes: 0 })) },
      [],
    ),
  ).toHaveProperty('problem')
  expect(simulate(history, now, [strict], plan, [], () => true)).toHaveProperty('problem')
})
it('resets after a monitoring gap and keeps duplicate and older observations from rewriting a forecast', () => {
  const ledger = initialize(history, now)
  if (!ledger) throw Error('No forecast')
  const interrupted = roll(ledger, '2027-02', 'UTC', [], [])
  expect(interrupted.problem).toBeDefined()
  expect(interrupted.history).toHaveLength(31)
  expect(roll(interrupted, '2027-02', 'UTC', [], ['failed'])).toBe(interrupted)
  expect(roll(interrupted, '2027-01', 'UTC', [], [])).toBe(interrupted)
  expect(roll(ledger, '2027-01', 'UTC', [], ['unverified']).history).toEqual([])
})
it('uses the full history above ten thousand tickets without sampling away concurrent arrivals', () => {
  const tickets = Array.from({ length: 30 }, (_, i) =>
    history.tickets.map((t) => ({ ...t, id: i + '-' + t.id })),
  ).flat()
  const result = simulate({ ...history, tickets }, now, [strict], { ...plan, extra: undefined }, [])
  if ('problem' in result) throw Error(result.problem)
  expect(result.result.demand.requests.median).toBe(1860)
  expect(result.result.rows[0]?.options[0]?.successes).toBe(0)
}, 15000)

it('withholds staffing even at zero volume error when the latest month moves to evenings', () => {
  const shifted = {
    ...history,
    tickets: history.tickets.map((t) => ({
      ...t,
      created: t.created + (t.created >= Date.parse('2026-11-01T00:00Z') ? 36000000 : 0),
    })),
  }
  const counts = prepare(shifted, now)
  expect('demand' in counts && counts.demand.error).toBe(0)
  expect(simulate(shifted, now, [strict], plan, [])).toMatchObject({
    problem: expect.stringContaining('times shifted'),
  })
  const effort = history.tickets.map((t) => ({
    id: t.id,
    reply: t.created >= Date.parse('2026-11-01T00:00Z') ? 40 : 15,
  }))
  expect(simulate(history, now, [strict], plan, effort)).toMatchObject({
    problem: expect.stringContaining('handling time changed'),
  })
})
it('queues confirmed opening work before new requests and keeps it out of the denominator', () => {
  const extra = {
    ...plan,
    handling: plan.handling.map((h) => ({ ...h, backlog: h.service === 'Core' ? 20 : 0 })),
  }
  const loaded = simulate(history, now, [loose], extra, [])
  if ('problem' in loaded) throw Error(loaded.problem)
  expect(loaded.result.backlog).toBe(20)
  expect(loaded.result.rows[0]?.options[0]?.successes).toBe(0)
  expect(loaded.result.demand.requests.median).toBe(62)
})
it('uses last year only if earlier matching months win on held-out demand', () => {
  const days = dailyCounts('2025-01', '2026-12', 'UTC', []).map((day) => ({
    ...day,
    count: 1 + (Number(day.date.slice(5, 7)) % 4),
  }))
  const projected = project(days, '2027-01')
  if ('problem' in projected) throw Error(projected.problem)
  expect(projected.demand.seasonal).toBe(true)
  expect(projected.demand.requests.median).toBe(28 * 3)
})

it('compares booked shifts across time zones, holidays, adjacent periods and DST transitions', () => {
  const template = {
    month: '2027-03',
    zone: 'America/New_York',
    shift: { days: [7], start: 60, end: 240, people: 1 },
    closed: [],
    limit: 1,
  }
  const other = { ...template, zone: 'UTC', shift: { ...template.shift, start: 330, end: 360 } }
  expect(scheduledHours(template)).toBe(11)
  expect(collision(template, [other])).toMatchObject({
    at: Date.parse('2027-03-21T05:30:00Z'),
    short: 1,
  })
  expect(collision(template, [{ ...other, closed: ['2027-03-21', '2027-03-28'] }])).toBeUndefined()
  expect(collision(template, [{ ...other, limit: 2 }])?.conflict).toBe(true)
  expect(
    collision(template, [{ ...other, shift: { ...other.shift, start: 540, end: 600 } }]),
  ).toBeUndefined()
})

it('keeps a short, non-exact demand comparison out of the staffing simulation', () => {
  const trimmed = { ...history, tickets: history.tickets.slice(0, -1) }
  const result = prepare(trimmed, now)
  if ('problem' in result) throw Error(result.problem)
  expect(result.demand.repeat).toBe(true)
  expect(result.draws).toEqual([])
  expect(result.demand.requests.median).toBe(59)
  expect(simulate(trimmed, now, [strict], plan, [])).toHaveProperty('problem')
})
