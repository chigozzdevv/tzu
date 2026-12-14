import { Temporal } from '@js-temporal/polyfill'
import { monthAt, monthStart, months } from '@/engine/clock'
import type { Snapshot, Ticket } from '@/engine/types'

export const trials = 1000
export const version = 'weekday-1'
export type Range = { low: number; median: number; high: number }
export type Day = { date: string; weekday: number; count: number }
export type Demand = {
  month: string
  from: string
  through: string
  requests: Range
  tests: { month: string; predicted: number; actual: number }[]
  error: number
  window: number
}
export type Projection = { demand: Demand; draws: number[][] } | { problem: string }
export function range(values: number[]): Range {
  const sorted = values.slice().sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.ceil(sorted.length * q) - 1] as number
  return { low: at(0.1), median: at(0.5), high: at(0.9) }
}
export function calendarDays(month: string) {
  const first = Temporal.PlainDate.from(month + '-01')
  return Array.from({ length: first.daysInMonth }, (_, i) => first.add({ days: i }))
}
export const shiftMonth = (month: string, n: number) =>
  Temporal.PlainYearMonth.from(month).add({ months: n }).toString()

// An explicit zero belongs in the distribution. Absent or partial months never do.
export function dailyCounts(
  from: string,
  through: string,
  zone: string,
  tickets: Pick<Ticket, 'created'>[],
) {
  const counts = new Map<string, number>()
  const local = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short' })
  for (const { created } of tickets) {
    const date = local.format(created)
    counts.set(date, (counts.get(date) ?? 0) + 1)
  }
  return months(from, through).flatMap((month) =>
    calendarDays(month).map((day) => ({
      date: day.toString(),
      weekday: day.dayOfWeek,
      count: counts.get(day.toString()) ?? 0,
    })),
  )
}

function seed(month: string) {
  let n = Number(month.replace('-', ''))
  return () => {
    n ^= n << 13
    n ^= n >>> 17
    n ^= n << 5
    return (n >>> 0) / 4294967296
  }
}

function groups(history: Day[], before: string, window: number) {
  const from = shiftMonth(before, -window)
  const byDay = Array.from({ length: 8 }, (): number[] => [])
  history.forEach((d, i) => {
    const m = d.date.slice(0, 7)
    if (m >= from && m < before) byDay[d.weekday]?.push(i)
  })
  return byDay
}

// At each origin we know data only through the previous month. Simulate
// exactly the same lead time when measuring out-of-sample forecast error.
export function project(history: Day[], asOf: string): Projection {
  const month = shiftMonth(asOf, 1)
  const through = shiftMonth(asOf, -1)
  const from = history[0]?.date.slice(0, 7)
  const needed = 'Use at least six complete months of requests ending ' + through + '.'
  if (
    !from ||
    from > shiftMonth(asOf, -6) ||
    history.at(-1)?.date !==
      Temporal.PlainDate.from(asOf + '-01')
        .subtract({ days: 1 })
        .toString()
  )
    return { problem: needed }
  const expected = months(from, through)
  const days = expected.flatMap(calendarDays)
  if (
    days.length !== history.length ||
    days.some(
      (d, i) =>
        d.toString() !== history[i]?.date ||
        d.dayOfWeek !== history[i]?.weekday ||
        !Number.isSafeInteger(history[i]?.count) ||
        (history[i]?.count ?? -1) < 0,
    )
  )
    return { problem: needed }
  const recent = history.filter((d) => d.date.slice(0, 7) >= shiftMonth(asOf, -6))
  if (recent.filter((d) => d.count > 0).length < 30 || recent.reduce((s, d) => s + d.count, 0) < 60)
    return {
      problem:
        'Too few requests. Use at least 60 requests across 30 days in the last six complete months.',
    }
  const checks = expected.slice(-Math.min(6, expected.length - 3))
  const folds = [12, 3].map((window) => {
    const tests = checks.map((test) => {
      const data = groups(history, shiftMonth(test, -1), window)
      const average = data.map(
        (indexes) =>
          indexes.reduce((s, i) => s + (history[i]?.count ?? 0), 0) / Math.max(1, indexes.length),
      )
      const measured = history.filter((d) => d.date.startsWith(test))
      return {
        month: test,
        predicted: measured.reduce((s, d) => s + (average[d.weekday] ?? 0), 0),
        actual: measured.reduce((s, d) => s + d.count, 0),
      }
    })
    return { window, tests }
  })
  const error = (tests: Demand['tests']) =>
    tests.reduce((s, d) => s + Math.abs(d.predicted - d.actual), 0) /
    tests.reduce((s, d) => s + d.actual, 0)
  // Model selection must not peek at the month being scored.
  function select(length: number) {
    if (!length) return folds[0] as (typeof folds)[number]
    return folds.reduce((a, b) =>
      error(b.tests.slice(0, length)) < error(a.tests.slice(0, length)) ? b : a,
    )
  }
  const tests = checks.map((_, i) => select(i).tests[i] as Demand['tests'][number])
  const wape = error(tests)
  const last = tests.at(-1)
  if (
    !Number.isFinite(wape) ||
    wape > 0.3 ||
    !last?.actual ||
    Math.abs(last.predicted - last.actual) > last.actual * 0.5
  )
    return { problem: 'Recent demand was too unpredictable for a reliable forecast.' }
  const window = select(tests.length).window
  const data = groups(history, asOf, window)
  const dates = calendarDays(month)
  const random = seed(month)
  const draws = Array.from({ length: trials }, () =>
    dates.map((date) => {
      const pool = data[date.dayOfWeek] as number[]
      return pool[Math.floor(random() * pool.length)] as number
    }),
  )
  const requests = range(
    draws.map((trial) => trial.reduce((s, i) => s + (history[i]?.count ?? 0), 0)),
  )
  if (!requests.low) return { problem: 'Too few active days to estimate monthly demand.' }
  return {
    demand: {
      month,
      from,
      through,
      tests,
      error: wape,
      window: Math.min(window, expected.length),
      requests,
    },
    draws,
  }
}

export type Prepared =
  { demand: Demand; draws: number[][]; history: Day[]; tickets: Ticket[] } | { problem: string }
export function prepare(snapshot: Snapshot, now: number): Prepared {
  const { from, through, zone, gaps, cutoff } = snapshot
  const asOf = monthAt(now, zone)
  const end = monthStart(asOf, zone)
  const last = shiftMonth(asOf, -1)
  if (gaps.length) return { problem: 'Collect the full request history without gaps.' } as const
  if (through < last || cutoff < end || from > shiftMonth(asOf, -6))
    return { problem: 'Use at least six complete months of requests ending ' + last + '.' } as const
  const start = monthStart(from, zone)
  const tickets = snapshot.tickets.filter((t) => t.created < end)
  if (
    new Set(tickets.map((t) => t.id)).size !== tickets.length ||
    tickets.some((t) => t.created < start || !t.service || t.uncertainCustomer || !t.complete)
  )
    return {
      problem: 'Resolve incomplete requests and unknown services before forecasting.',
    } as const
  const history = dailyCounts(from, last, zone, tickets)
  const result = project(history, asOf)
  if ('problem' in result) return result
  return { ...result, history, tickets }
}
