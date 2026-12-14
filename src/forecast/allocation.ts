import { monthStart } from '@/engine/clock'
import { coverage, type Schedule, type Shift } from '@/forecast/roster'
import type { Forecast } from '@/forecast/simulate'

export type Window = { month: string; zone: string; shift: Shift; closed: string[] }
export type Allocation = Window & { limit: number }
export function allocationFor(
  zone: string,
  hours?: number,
  roster?: Schedule,
  forecast?: Forecast,
  index?: number,
): Window | undefined {
  if (!hours || !roster?.extra || !forecast || index === undefined) return
  const matches =
    forecast.rows[index]?.options.filter((x) => x.extra > 0 && x.hours === hours) ?? []
  if (matches.length !== 1 || !matches[0]) return
  return {
    month: forecast.demand.month,
    zone,
    shift: { ...roster.extra, people: matches[0].extra },
    closed: roster.closed,
  }
}
function intervals({ month, zone, shift, closed }: Window) {
  const plan = { extra: { ...shift, people: 1 }, shifts: [], goal: 100, handling: [], closed }
  return coverage(month, zone, plan, monthStart(month, zone, 1))[1]?.lanes[0] ?? []
}
export function scheduledHours(slot: Window) {
  const elapsed = intervals(slot).reduce((sum, s) => sum + s.end - s.start, 0)
  return Number(((elapsed * slot.shift.people) / 3600000).toFixed(2))
}
export function collision(candidate: Allocation, others: Allocation[]) {
  const events = new Map<number, { start: Allocation[]; end: Allocation[] }>()
  for (const entry of [candidate, ...others]) {
    for (const slot of intervals(entry)) {
      for (const [key, t] of [
        ['start', slot.start],
        ['end', slot.end],
      ] as const) {
        const event = events.get(t) ?? { start: [], end: [] }
        event[key].push(entry)
        events.set(t, event)
      }
    }
  }
  const active = new Set<Allocation>()
  for (const [at, event] of [...events.entries()].sort(([a], [b]) => a - b)) {
    for (const a of event.end) active.delete(a)
    for (const a of event.start) active.add(a)
    if (!active.has(candidate)) continue
    let required = 0
    for (const a of active) {
      if (a.limit !== candidate.limit) return { at, conflict: true, short: 0 }
      required += a.shift.people
    }
    if (required > candidate.limit)
      return { at, conflict: false, short: required - candidate.limit }
  }
}
