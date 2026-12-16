import { Temporal } from '@js-temporal/polyfill'
import { monthAt, monthStart } from '@/engine/clock'
import { dueAt } from '@/engine/schedule'
import type { Snapshot, Terms, Ticket } from '@/engine/types'
import {
  calendarDays,
  type Demand,
  prepare,
  type Range,
  range,
  trials,
  version,
} from '@/forecast/demand'
import { coverage, queue, type Schedule } from '@/forecast/roster'
import { shiftRisk } from '@/forecast/stability'

export type Effort = { id: string; reply?: number; resolution?: number }
export type Trial = { extra: number; hours: number; successes: number; rate: Range }
export type Forecast = {
  version: string
  demand: Demand
  backlog?: number
  goal: number
  trials: number
  rows: { label: string; options: Trial[] }[]
}
export type Prediction = { result: Forecast } | { problem: string }
export function recommended(options: Trial[], goal: number) {
  return options.find((option) => option.successes * 100 >= trials * goal)
}

export function recordedEffort(tickets: Ticket[], readings: Effort[], metric?: Terms['metric']) {
  const records = new Map(readings.map((r) => [r.id, r[metric ?? 'reply']]))
  const totals = new Map<string, { sum: number; count: number }>()
  const missing = new Set<string>()
  for (const ticket of tickets) {
    if (!ticket.service) continue
    const minutes = records.get(ticket.id)
    if (!minutes || !Number.isFinite(minutes) || minutes < 0 || minutes > 43200)
      missing.add(ticket.service)
    else {
      const t = totals.get(ticket.service) ?? { sum: 0, count: 0 }
      t.sum += minutes
      t.count++
      totals.set(ticket.service, t)
    }
  }
  for (const service of missing) totals.delete(service)
  return { totals, records }
}

type Arrival = { at: number; duration: number; deadlines: (number | null)[] }
export function simulate(
  snapshot: Snapshot,
  now: number,
  terms: Terms[],
  plan: Schedule,
  readings: Effort[],
  stop: () => boolean = () => false,
): Prediction {
  const timeout = {
    problem: 'This simulation exceeded the processing window. Test a smaller roster.',
  }
  const input = prepare(
    snapshot,
    now,
    terms.every((t) => t.metric === 'resolution'),
  )
  if ('problem' in input) return { problem: input.problem }
  const { demand, draws, history, tickets } = input
  if (demand.repeat)
    return { problem: 'The last monthly total cannot establish intraday staffing needs.' }
  const { zone } = snapshot
  const metric = terms[0]?.metric
  if (!terms.length || terms.some((t) => t.metric !== metric))
    return { problem: 'Compare one service metric at a time.' }
  const services = new Set(tickets.map((t) => t.service))
  const represented = new Map<string, Set<string>>()
  const recent = monthStart(demand.through, zone, 1 - Math.min(6, demand.window))
  for (const { created, service } of tickets) {
    if (!service || created < recent) continue
    const periods = represented.get(service) ?? new Set<string>()
    periods.add(monthAt(created, zone))
    represented.set(service, periods)
  }
  if (represented.size !== services.size || [...represented.values()].some((set) => set.size < 3))
    return {
      problem: 'Staffing needs at least three recent months of activity for each request type.',
    }
  const handling = new Map(plan.handling.map((h) => [h.service, h.minutes]))
  const { totals, records } = recordedEffort(tickets, readings, metric)
  if (
    handling.size !== services.size ||
    plan.handling.length !== services.size ||
    plan.handling.some(
      (h) =>
        !services.has(h.service) ||
        (h.minutes === undefined
          ? !totals.has(h.service)
          : !Number.isFinite(h.minutes) || h.minutes <= 0 || h.minutes > 43200),
    )
  )
    return { problem: 'Confirm handling minutes for every request type.' }
  const problem = shiftRisk(tickets, demand.through, zone, records)
  if (problem) return { problem }
  const backlog = plan.handling.reduce((n, h) => n + (h.backlog ?? 0), 0)
  if (
    plan.handling.some(
      (h) => h.backlog !== undefined && (!Number.isSafeInteger(h.backlog) || h.backlog < 0),
    )
  )
    return { problem: 'Confirm the backlog for each service.' }
  const limits = terms.map((t) => new Map(t.limits.map((l) => [l.service, l.minutes])))
  if (
    limits.some(
      (map) =>
        Array.from(services).some((s) => !s || !map.has(s)) ||
        [...map].some(([s, m]) => m && !services.has(s)),
    )
  )
    return { problem: 'Each covered service needs a recorded request history.' }
  const start = monthStart(demand.month, zone)
  const end = monthStart(demand.month, zone, 1)
  let until = end
  const days = new Map<string, { ticket: Ticket; time: Temporal.PlainTime }[]>()
  const patterns = new Map<number, Arrival[]>()
  const dates = calendarDays(demand.month)
  const budget = 120_000_000
  const width = plan.shifts.reduce((s, x) => s + x.people, 0) + (plan.extra?.people ?? 0)
  const factor = width * ((plan.extra?.people ?? 0) + 1)
  let work = backlog * trials * factor
  for (const draw of draws) {
    for (const i of draw) work += (history[i]?.count ?? 0) * factor
    if (work > budget)
      return {
        problem: 'This roster and workload exceed the simulation budget. Test fewer extra shifts.',
      }
  }
  for (const ticket of tickets) {
    if (stop()) return timeout
    const date = Temporal.Instant.fromEpochMilliseconds(ticket.created).toZonedDateTimeISO(zone)
    const key = date.toPlainDate().toString()
    const rows = days.get(key) ?? []
    rows.push({ ticket, time: date.toPlainTime() })
    days.set(key, rows)
  }
  // Reuse the same arrivals and work across all scenarios.
  function arrivals(index: number, day: number) {
    const key = index * 32 + day
    const cached = patterns.get(key)
    if (cached) return cached
    const date = dates[day] as Temporal.PlainDate
    const result = (days.get(history[index]?.date ?? '') ?? [])
      .map(({ ticket, time }) => {
        const at = date.toPlainDateTime(time).toZonedDateTime(zone).epochMilliseconds
        const service = ticket.service as string
        const duration = (handling.get(service) ?? (records.get(ticket.id) as number)) * 60000
        const deadlines = terms.map((t, i) => {
          const minutes = limits[i]?.get(service)
          if (!minutes) return null
          const due = dueAt(at, minutes, zone, t.calendar)
          until = Math.max(until, due)
          return due
        })
        return { at, duration, deadlines }
      })
      .sort((a, b) => a.at - b.at)
    patterns.set(key, result)
    return result
  }
  const calendar: Arrival[][][] = []
  for (const draw of draws) {
    if (stop()) return timeout
    calendar.push(draw.map(arrivals))
  }
  if (until < start || until > end + 370 * 86400000)
    return { problem: 'The deadline is outside the supported forecast horizon.' }
  const schedules = coverage(demand.month, zone, plan, until)
  if (plan.extra && schedules.length === 1)
    return { problem: 'No extra shift falls within this month.' }
  const rows = terms.map((t) => ({ label: t.label, options: [] as Trial[] }))
  for (const schedule of schedules) {
    const scores = terms.map(() => ({ rates: [] as number[], successes: 0 }))
    for (const sample of calendar) {
      if (stop()) return timeout
      const finish = queue(schedule)
      for (const h of plan.handling) {
        if (!h.backlog) continue
        const recorded = totals.get(h.service)
        const minutes = h.minutes ?? (recorded ? recorded.sum / recorded.count : 0)
        if (!minutes) return { problem: 'Confirm handling time for outstanding requests.' }
        for (let i = 0; i < h.backlog; i++) {
          if (!Number.isFinite(finish(start, minutes * 60000)))
            return {
              problem:
                'The opening backlog exceeds shift coverage. Check the roster before making a commitment.',
            }
        }
      }
      const counts = terms.map(() => ({ covered: 0, met: 0 }))
      for (const date of sample)
        for (const job of date) {
          // Removing a contractual deadline does not make a request disappear.
          const done = finish(job.at, job.duration)
          job.deadlines.forEach((due, i) => {
            const tally = counts[i]
            if (due === null || !tally) return
            tally.covered++
            if (done <= due) tally.met++
          })
        }
      for (const [i, tally] of counts.entries()) {
        const score = scores[i],
          t = terms[i]
        if (!score || !t || !tally.covered)
          return {
            problem: 'Some simulated months have no covered requests. More history is needed.',
          }
        score.rates.push(tally.met / tally.covered)
        if (tally.met * 10000 >= t.target * tally.covered) score.successes++
      }
    }
    scores.forEach((score, i) => {
      rows[i]?.options.push({
        extra: schedule.extra,
        hours: schedule.hours,
        successes: score.successes,
        rate: range(score.rates),
      })
    })
  }
  return { result: { version, demand, rows, trials, goal: plan.goal, ...(backlog && { backlog }) } }
}
