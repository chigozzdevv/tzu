import { evaluateMonths } from '@/engine/evaluation'
import { firstReply } from '@/engine/first-reply'
import { replay } from '@/engine/replay'
import { maximumDeadline } from '@/engine/schedule'
import type { Run, Snapshot, Terms, Ticket } from '@/engine/types'

type Change = { service: string; minutes: number }
type Choice = Change & { gain: number[]; cost: number }
type State = { remaining: number[]; changes: Change[]; cost: number; short: number }
const sum = (a: number[]) => a.reduce((n, v) => n + v, 0)
const compare = (a: State, b: State) => a.cost - b.cost || a.changes.length - b.changes.length
function combine(current: State[], choices: Choice[]) {
  const states = new Map(current.map((s) => [s.remaining.join(','), s]))
  for (const base of current) {
    if (!base.short) continue
    for (const { service, minutes, gain, cost } of choices) {
      const remaining = base.remaining.map((n, i) => Math.max(0, n - (gain[i] ?? 0)))
      const short = sum(remaining)
      if (short >= base.short) continue
      const key = remaining.join(',')
      const next = {
        remaining,
        short,
        changes: [...base.changes, { service, minutes }],
        cost: base.cost + cost,
      }
      const existing = states.get(key)
      if (!existing || compare(next, existing) < 0) states.set(key, next)
    }
  }
  const all = [...states.values()]
  if (all.length <= 512) return all
  const preferred = all.sort((a, b) => a.short - b.short || compare(a, b)).slice(0, 256)
  return [...new Set([...preferred, ...all.sort(compare).slice(0, 256)])]
}
function alternatives(
  snapshot: Snapshot,
  terms: Terms,
  service: string,
  base: number,
  tickets: Ticket[],
  months: Map<string, number>,
) {
  const cap = maximumDeadline(terms.calendar)
  const choices = [
    15,
    30,
    45,
    60,
    90,
    120,
    150,
    180,
    210,
    240,
    300,
    360,
    480,
    720,
    1440,
    2880,
    4320,
    10080,
    20160,
    43200,
    cap,
  ]
  if (!terms.calendar) {
    const observed = new Set<number>()
    for (const t of tickets) {
      const end =
        terms.metric === 'resolution'
          ? t.resolved
          : t.events
              .filter((e) => e.kind === 'support' && e.at >= t.created && e.at <= snapshot.cutoff)
              .reduce((n, e) => Math.min(n, e.at), Infinity)
      if (end && Number.isFinite(end)) observed.add(Math.ceil((end - t.created) / 60000))
    }
    const ordered = [...observed].sort((a, b) => a - b)
    for (let i = 0; i < ordered.length; i += Math.max(1, Math.ceil(ordered.length / 40)))
      choices.push(ordered[i] as number)
    const last = ordered.at(-1)
    if (last) choices.push(last)
  }
  let top = 0
  const options: Choice[] = []
  for (const minutes of [...new Set(choices)].sort((a, b) => a - b)) {
    if (minutes <= base || minutes > cap) continue
    const trial = { ...terms, limits: [{ service, minutes }] }
    const gain = Array<number>(months.size).fill(0)
    const complete = tickets.every((ticket) => {
      const row = firstReply(ticket, trial, snapshot.cutoff, snapshot.zone)
      const index = months.get(row.month)
      if (row.status === 'met' && index !== undefined) gain[index] = (gain[index] ?? 0) + 1
      return row.status === 'met' || row.status === 'missed'
    })
    const gained = sum(gain)
    if (!complete || gained <= top) continue
    top = gained
    options.push({ service, minutes, gain, cost: minutes - base })
    if (top === tickets.length) break
  }
  return options
}
export function negotiate(snapshot: Snapshot, tested: Run): Terms | undefined {
  const { terms } = tested
  const verdict = evaluateMonths(tested.monthly)
  if (verdict.unresolved || verdict.meets) return
  const failed = verdict.tested.filter((m) => m.passed === false)
  const remaining = failed.map((m) =>
    Math.max(0, Math.ceil((m.covered * terms.target) / 10000) - m.met),
  )
  const months = new Map(failed.map((m, i) => [m.month, i]))
  const missed = new Set(tested.rows.filter((r) => r.status === 'missed').map((r) => r.id))
  const byService = new Map<string, Ticket[]>()
  for (const t of snapshot.tickets) {
    if (!t.service || !missed.has(t.id)) continue
    const rows = byService.get(t.service) ?? []
    rows.push(t)
    byService.set(t.service, rows)
  }
  let states: State[] = [{ remaining, short: sum(remaining), cost: 0, changes: [] }]
  for (const { service, minutes } of terms.limits) {
    const tickets = byService.get(service)
    if (!tickets || !minutes) continue
    const changes = alternatives(snapshot, terms, service, minutes, tickets, months)
    if (changes.length) states = combine(states, changes)
  }
  const winner = states.filter((s) => s.short === 0).sort(compare)[0]
  if (!winner) return
  const byName = new Map(winner.changes.map((c) => [c.service, c]))
  const { staffing: _, ...source } = terms
  const result = { ...source, limits: terms.limits.map((l) => byName.get(l.service) ?? l) }
  return evaluateMonths(replay(snapshot, result).monthly).meets ? result : undefined
}
