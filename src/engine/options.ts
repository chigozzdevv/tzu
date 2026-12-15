import { evaluateMonths } from '@/engine/evaluation'
import { negotiate } from '@/engine/negotiate'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { teamKey } from '@/engine/team'
import type { Snapshot, Staffing, Terms } from '@/engine/types'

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
  return negotiate(snapshot, replay(snapshot, terms))
}
export const extraCost = (s: Staffing) => Math.round(s.hourly * s.hours * 100) / 100
export const monthlyCost = (s: Staffing) =>
  s.base === undefined ? undefined : Math.round((s.base + s.hourly * s.hours) * 100) / 100
export function costGap(a?: Staffing, b?: Staffing) {
  if (!a || !b || a.currency !== b.currency) return null
  const next = monthlyCost(a),
    previous = monthlyCost(b)
  if (next === undefined && previous === undefined)
    return Math.round((extraCost(a) - extraCost(b)) * 100) / 100
  if (next === undefined || previous === undefined) return null
  return Math.round((next - previous) * 100) / 100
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
