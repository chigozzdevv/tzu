import { Temporal } from '@js-temporal/polyfill'
import { monthAt, monthStart, months } from '@/engine/clock'
import type { Snapshot, Ticket } from '@/engine/types'

export const trials = 1000
export const version = 'workload-2'
export type Range = { low: number; median: number; high: number }
export type Day = { date: string; weekday: number; count: number }
export type Demand = {
  month: string
  from: string
  through: string
  requests: Range
  tests: { month: string; predicted: number; actual: number }[]
  error: number
  seasonal?: boolean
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

// Sample contiguous blocks, preserving busy stretches, quiet days and
// intraday bursts. Randomize the first cut so the same weekday is not
// always a boundary. No block can cross the information cutoff.
function sample(history: Day[], month: string, window: number) {
  const seasonal = window === 0
  const before = shiftMonth(month, seasonal ? -11 : -1)
  const from = shiftMonth(before, seasonal ? -1 : -window)
  const dates = calendarDays(month)
  const weekdays = dates.map((d) => d.dayOfWeek)
  const pools = new Map<number, number[]>()
  const random = seed(month)
  function pick(offset: number, size: number) {
    const weekday = weekdays[offset] as number
    const key = weekday * 8 + size
    let pool = pools.get(key)
    if (!pool) {
      pool = []
      for (const [i, d] of history.entries()) {
        const last = history[i + size - 1]
        if (d.weekday === weekday && d.date >= from && last && last.date < before) pool.push(i)
      }
      pools.set(key, pool)
    }
    return pool[Math.floor(random() * pool.length)] as number
  }
  const totals: number[] = []
  const draws = Array.from({ length: trials }, () => {
    const draw: number[] = []
    let count = 0
    while (draw.length < dates.length) {
      const size = draw.length
        ? Math.min(7, dates.length - draw.length)
        : 1 + Math.floor(random() * 7)
      const start = pick(draw.length, size)
      for (let i = start; i < start + size; i++) {
        draw.push(i)
        count += (history[i] as Day).count
      }
    }
    totals.push(count)
    return draw
  })
  return { requests: range(totals), draws }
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
  const folds = (expected.length >= 18 ? [12, 3, 0] : [12, 3]).map((window) => {
    const tests = checks.map((test) => {
      const { requests } = sample(history, test, window)
      const measured = history.filter((d) => d.date.startsWith(test))
      return {
        month: test,
        predicted: requests.median,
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
    return folds
      .filter((f) => f.window !== 0 || length >= 3)
      .reduce((a, b) => (error(b.tests.slice(0, length)) < error(a.tests.slice(0, length)) ? b : a))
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
  const { draws, requests } = sample(history, month, window)
  if (!requests.low) return { problem: 'Too few active days to estimate monthly demand.' }
  return {
    demand: {
      month,
      from,
      through,
      tests,
      error: wape,
      window: Math.min(window || 12, expected.length),
      ...(window === 0 && { seasonal: true }),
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
