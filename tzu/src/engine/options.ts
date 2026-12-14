import { changeLimit, optimize } from '@/engine/optimize'
import { replay } from '@/engine/replay'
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
  return replay(snapshot, terms).monthly.every((m) => m.passed === true)
}
export function suggest(snapshot: Snapshot, terms: Terms) {
  const tested = replay(snapshot, terms)
  if (tested.monthly.some((m) => m.passed === null) || tested.monthly.every((m) => m.passed))
    return undefined
  // Only offer a change which preserves coverage and passes every observed month.
  const candidates: { terms: Terms; delta: number }[] = []
  for (const l of terms.limits) {
    const limit = l.minutes
    if (!limit) continue
    const cap = terms.calendar ? 60 * (terms.calendar.end - terms.calendar.start) : 525600
    const choices = [
      15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 720, 1440, 2880, 4320, 10080, 20160, 43200,
    ].filter((n) => n > limit && n <= cap)
    if (!choices.length) continue
    const best = optimize(snapshot, terms, l.service, choices).best
    if (best) candidates.push({ terms: best.terms, delta: best.minutes - limit })
  }
  return candidates.sort((a, b) => a.delta - b.delta)[0]?.terms
}
export const monthlyCost = (s: Staffing) => Math.round((s.base + s.hourly * s.hours) * 100) / 100
export function costGap(a?: Staffing, b?: Staffing) {
  if (!a || !b || a.currency !== b.currency) return null
  return Math.round((monthlyCost(a) - monthlyCost(b)) * 100) / 100
}
export function availableHours(staff: Staffing, peering: { title: string; staff: Staffing }[]) {
  const pool = staff.pool?.trim().toLowerCase()
  if (!pool || staff.capacity === undefined) return
  const others = peering.filter((p) => p.staff.pool?.trim().toLowerCase() === pool)
  const committed = others.reduce((sum, p) => sum + p.staff.hours, 0)
  return { others, committed, remaining: staff.capacity - committed - staff.hours }
}
