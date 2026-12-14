import { Temporal } from '@js-temporal/polyfill'

export type Shift = { days: number[]; start: number; end: number; people: number }
export type Schedule = {
  shifts: Shift[]
  extra?: Shift
  closed: string[]
  handling: { service: string; minutes?: number; backlog?: number }[]
  goal: number
}
type Interval = { start: number; end: number }
type Lane = Interval[]
export type Coverage = { lanes: Lane[]; hours: number; extra: number }

export function coverage(month: string, zone: string, plan: Schedule, until: number): Coverage[] {
  const first = Temporal.PlainDate.from(month + '-01')
  const finish = first.add({ months: 1 })
  const lanes = (shift: Shift, monthly: boolean) => {
    const lane: Lane = []
    for (let d = first; ; d = d.add({ days: 1 })) {
      if (monthly && d.equals(finish)) break
      if (d.toZonedDateTime(zone).epochMilliseconds >= until) break
      if (!shift.days.includes(d.dayOfWeek) || plan.closed.includes(d.toString())) continue
      const at = (m: number) =>
        d.toPlainDateTime().add({ minutes: m }).toZonedDateTime(zone).epochMilliseconds
      const start = at(shift.start),
        end = at(shift.end)
      if (end > start) lane.push({ start, end })
    }
    return lane
  }
  const regular = plan.shifts.flatMap((s) => Array<Lane>(s.people).fill(lanes(s, false)))
  const added = plan.extra ? lanes(plan.extra, true) : []
  const hours = added.reduce((sum, x) => sum + x.end - x.start, 0) / 3600000
  return Array.from({ length: hours && plan.extra ? plan.extra.people + 1 : 1 }, (_, extra) => ({
    lanes: regular.concat(Array<Lane>(extra).fill(added)),
    hours: Number((hours * extra).toFixed(2)),
    extra,
  }))
}

// Each worker serves one request at a time. Unfinished work resumes on
// their next shift. Overtime ends on the last day of the forecast month.
export function queue({ lanes }: Coverage) {
  const workers = lanes.map((slots) => ({ slots, pos: 0, free: 0 }))
  return (at: number, duration: number) => {
    let earliest = Infinity
    let selected: (typeof workers)[number] | undefined
    let finish = Infinity,
      position = 0
    for (const worker of workers) {
      const available = Math.max(at, worker.free)
      while (worker.pos < worker.slots.length && (worker.slots[worker.pos]?.end ?? 0) <= available)
        worker.pos++
      const start = Math.max(available, worker.slots[worker.pos]?.start ?? Infinity)
      if (start > earliest || !Number.isFinite(start)) continue
      let remaining = duration
      for (let i = worker.pos; i < worker.slots.length; i++) {
        const slot = worker.slots[i] as Interval
        const begin = Math.max(start, slot.start)
        if (begin + remaining <= slot.end) {
          if (start < earliest || begin + remaining < finish) {
            selected = worker
            position = i
            earliest = start
            finish = begin + remaining
          }
          break
        }
        remaining -= slot.end - begin
      }
    }
    if (!selected) return Infinity
    selected.pos = position
    selected.free = finish
    return finish
  }
}
