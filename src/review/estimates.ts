import { availableHours } from '@/engine/options'
import type { Run, Staffing, Terms } from '@/engine/types'
import { type Forecast, recommended } from '@/forecast/simulate'
import { sameTerms, visibleRuns } from '@/review/summary'
import {
  collectFigures,
  type Field,
  type Figures,
  type Findings,
  fields,
  type JiraStaffing,
  teamKey,
} from '@/shared/staffing'

export type Inputs = {
  connection?: { review: string; zone: string }
  document: Findings
  jira?: JiraStaffing
  forecast?: Forecast
  forecasting?: boolean
  savedOffer?: Terms
}
export type Team = { title: string; staff: Partial<Staffing> & Pick<Staffing, 'hours'> }
export type Basis = {
  values: Figures
  sources: Partial<
    Record<
      Field,
      'Saved review' | 'Jira' | 'Contract' | 'Active contracts' | 'Forecast' | 'Gusto' | 'Deputy'
    >
  >
  conflicts: Field[]
}
const reusable = ['currency', 'base', 'hourly', 'capacity'] as const
export function hoursKey(label: string): 'current' | 'proposal' | 'counteroffer' {
  if (label === 'Current') return 'current'
  if (label === 'Counteroffer') return 'counteroffer'
  return 'proposal'
}

export function estimates(
  runs: Run[],
  fixed: boolean,
  inputs: Inputs,
  peers: Team[],
  team?: string,
): Basis {
  const current = runs.find((r) => r.terms.label === 'Current')?.terms
  const baseline = current?.staffing
  const saved =
    runs.find((r) => r.terms.label === 'Proposal')?.terms.staffing ??
    runs.find((r) => r.terms.staffing && r.terms.label !== 'Current')?.terms.staffing
  const found = collectFigures()
  const sources: Basis['sources'] = {}
  found.merge(inputs.document)
  if (inputs.jira) found.merge(inputs.jira)
  const imported = found.result()
  const initial =
    saved?.pool ??
    imported.values.pool ??
    (imported.conflicts.includes('pool') ? undefined : baseline?.pool)
  const pool = team === undefined ? initial : team.trim() || undefined
  const switched = !!initial && teamKey(pool) !== teamKey(initial)
  const combined = collectFigures()
  if (
    !switched &&
    !(pool && imported.conflicts.includes('pool')) &&
    (!saved?.pool || !imported.values.pool || teamKey(saved.pool) === teamKey(imported.values.pool))
  ) {
    combined.merge(imported)
    for (const key of fields) {
      if (imported.values[key] === undefined) continue
      sources[key] = inputs.jira?.values[key] !== undefined ? 'Jira' : 'Contract'
    }
  }
  const sameTeam =
    !switched &&
    teamKey(baseline ? baseline.pool : imported.values.pool) === teamKey(pool) &&
    !imported.conflicts.includes('pool')
  if (baseline && sameTeam) {
    for (const key of [...reusable, 'pool'] as const) {
      combined.add(key, baseline[key])
      if (baseline[key] !== undefined) sources[key] ??= 'Saved review'
    }
  }
  if (pool) {
    // Reuse team rates only. Extra hours depend on the terms.
    for (const { staff } of peers) {
      if (teamKey(staff.pool) !== teamKey(pool)) continue
      for (const key of reusable) {
        combined.add(key, staff[key])
        if (staff[key] !== undefined) sources[key] ??= 'Active contracts'
      }
    }
  }
  const result = combined.result()
  const values = result.values
  if (pool) values.pool = pool
  if (saved && !switched) {
    for (const key of [...reusable, 'pool'] as const) {
      if (saved[key] === undefined) continue
      sources[key] = 'Saved review'
      Object.assign(values, { [key]: saved[key] })
    }
  }
  const applicable = new Set<Field>()
  for (const { terms } of runs) {
    const key = hoursKey(terms.label)
    if (key === 'current' && fixed) continue
    applicable.add(key)
    if (terms.staffing && !switched && (key !== 'current' || !terms.staffing.pool || sameTeam)) {
      values[key] = terms.staffing.hours
      sources[key] = 'Saved review'
    } else if (
      key === 'counteroffer' &&
      (!inputs.savedOffer || !sameTerms(terms, inputs.savedOffer))
    ) {
      delete values.counteroffer
    }
    const forecast = inputs.forecast
    if (forecast && !switched && !result.conflicts.includes(key) && values[key] === undefined) {
      const row = forecast.rows.find((r) => r.label === terms.label)
      const choice = row && recommended(row.options, forecast.goal)
      if (choice) {
        values[key] = choice.hours
        sources[key] = 'Forecast'
      }
    }
    // A different deadline can change the shift requirement even for the same team.
    if (
      key !== 'current' &&
      current &&
      sameTeam &&
      !forecast &&
      !inputs.forecasting &&
      values[key] === undefined &&
      !result.conflicts.includes(key) &&
      sameTerms(current, terms)
    ) {
      const hours = baseline?.hours ?? (!fixed ? values.current : undefined)
      if (hours !== undefined) {
        values[key] = hours
        sources[key] = baseline ? 'Saved review' : sources.current
      }
    }
  }
  for (const key of ['current', 'proposal', 'counteroffer'] as const)
    if (!applicable.has(key)) delete values[key]
  const conflicts = result.conflicts.filter(
    (k) =>
      values[k] === undefined &&
      (applicable.has(k) || k === 'pool' || reusable.some((f) => f === k)),
  )
  for (const key of fields) if (values[key] === undefined) delete sources[key]
  return { values, sources, conflicts }
}

export function projectCosts(runs: Run[], values: Figures, fixed: boolean) {
  return runs.map((run) => {
    if (run.terms.staffing || (fixed && run.terms.label === 'Current')) return run
    const { currency, base, hourly, pool, capacity } = values
    const hours = values[hoursKey(run.terms.label)]
    if (!currency || hourly === undefined || hours === undefined) return run
    const staffing: Staffing = {
      currency,
      ...(base !== undefined && { base }),
      hourly,
      hours,
      ...(pool && { pool, ...(capacity !== undefined && { capacity }) }),
    }
    return { ...run, terms: { ...run.terms, staffing } }
  })
}

export function costPlan(
  all: Run[],
  inputs: Inputs,
  peers: Team[],
  fixed: boolean,
  locked: boolean,
) {
  const runs = visibleRuns(all)
  const basis = estimates(runs, fixed, inputs, peers)
  const projected = locked ? runs : projectCosts(runs, basis.values, fixed)
  const capacities = projected.map(({ terms }) => {
    const known = terms.staffing
    if (known) return availableHours(known, peers)
    const { pool, capacity } = basis.values
    const hours = basis.values[hoursKey(terms.label)]
    if (locked || hours === undefined || (fixed && terms.label === 'Current')) return undefined
    return availableHours({ pool, capacity, hours }, peers)
  })
  const pending = projected.some((r, index) => r !== runs[index])
  const missingTeam = basis.values.capacity !== undefined && !basis.values.pool
  const complete =
    !(pending && missingTeam) &&
    projected.every((r) => r.terms.staffing || (fixed && r.terms.label === 'Current'))
  const hasEstimate =
    !missingTeam &&
    projected.some((r) => r.terms.staffing && !(fixed && r.terms.label === 'Current'))
  return {
    teamIssue: '',
    runs,
    projected,
    capacities,
    inputs,
    peers,
    ratePeers: peers,
    fixed,
    locked,
    basis,
    pending,
    complete,
    hasEstimate,
    hasOffer: runs.length === all.length,
  }
}
export type CostPlan = ReturnType<typeof costPlan>
