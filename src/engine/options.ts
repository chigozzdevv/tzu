import { evaluateMonths } from '@/engine/evaluation'
import { firstReply } from '@/engine/first-reply'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { teamKey } from '@/engine/team'
import type { Snapshot, Staffing, Terms, Ticket } from '@/engine/types'

export function scenariosFor(scenarios: Terms[]) {
  const end = scenarios.findIndex((t) => t.label === 'Counteroffer')
  const proposal = scenarios[end > 0 ? Math.min(1, end - 1) : Math.min(1, scenarios.length - 1)]
  if (!proposal) throw Error('A proposal is required.')
  const baseline = scenarios[0] !== proposal ? scenarios[0] : undefined
  return { proposal, baseline, offer: end > 0 ? scenarios[end] : undefined }
}

export function restoreCoverage(proposal: Terms, baseline?: Terms) {
  if (proposal.metric !== baseline?.metric) return proposal
  let terms = proposal
  for (const limit of proposal.limits) {
    const original = baseline?.limits.find((l) => l.service === limit.service)
    if (limit.minutes === null && original?.minutes)
      terms = changeLimit(terms, limit.service, original.minutes)
  }
  return terms
}
export function fits(snapshot: Snapshot, terms: Terms) {
  return evaluateMonths(replay(snapshot, terms).monthly).meets
}
export function suggest(snapshot: Snapshot, terms: Terms) {
  const tested = replay(snapshot, terms)
  const verdict = evaluateMonths(tested.monthly)
  if (verdict.unresolved || verdict.meets) return undefined
  // Extending one clock cannot change an on-time or excluded request. Recheck
  // its misses, including ones that become pending or ambiguous with more time.
  const missed = new Set(tested.rows.filter((r) => r.status === 'missed').map((r) => r.id))
  const byService = new Map<string, Ticket[]>()
  for (const t of snapshot.tickets) {
    if (!t.service || !missed.has(t.id)) continue
    const requests = byService.get(t.service) ?? []
    requests.push(t)
    byService.set(t.service, requests)
  }
  const needed = new Map(
    tested.monthly.map((m) => [m.month, Math.ceil((m.covered * terms.target) / 10000) - m.met]),
  )
  const minimum = [...needed.values()].reduce((sum, n) => sum + Math.max(0, n), 0)
  const cap = terms.calendar ? 60 * (terms.calendar.end - terms.calendar.start) : 525600
  const choices = [
    15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 720, 1440, 2880, 4320, 10080, 20160, 43200,
  ]
  let best: Terms | undefined
  let increase = Number.POSITIVE_INFINITY
  for (const { service, minutes: base } of terms.limits) {
    const tickets = byService.get(service)
    if (!base || !tickets || tickets.length < minimum) continue
    for (const minutes of choices) {
      if (minutes <= base) continue
      if (minutes > cap || minutes - base >= increase) break
      const remaining = new Map(needed)
      const trial = { ...terms, limits: [{ service, minutes }] }
      const complete = tickets.every((ticket) => {
        const row = firstReply(ticket, trial, snapshot.cutoff, snapshot.zone)
        if (row.status === 'met') remaining.set(row.month, (remaining.get(row.month) ?? 0) - 1)
        return row.status === 'met' || row.status === 'missed'
      })
      if (!complete || [...remaining.values()].some((n) => n > 0)) continue
      best = changeLimit(terms, service, minutes)
      increase = minutes - base
      break
    }
  }
  // A final whole-window replay independently verifies the winning change.
  return best && fits(snapshot, best) ? best : undefined
}
export const monthlyCost = (s: Staffing) => Math.round((s.base + s.hourly * s.hours) * 100) / 100
export function costGap(a?: Staffing, b?: Staffing) {
  if (!a || !b || a.currency !== b.currency) return null
  return Math.round((monthlyCost(a) - monthlyCost(b)) * 100) / 100
}
export function availableHours(
  staff: Pick<Staffing, 'pool' | 'capacity' | 'hours'>,
  peering: { title: string; staff: Pick<Staffing, 'pool' | 'hours'> }[],
) {
  const pool = teamKey(staff.pool)
  if (!pool || staff.capacity === undefined) return
  const others = peering.filter((p) => teamKey(p.staff.pool) === pool)
  const committed = Number(others.reduce((sum, p) => sum + p.staff.hours, 0).toFixed(2))
  return {
    others,
    committed,
    remaining: Number((staff.capacity - committed - staff.hours).toFixed(2)),
  }
}
