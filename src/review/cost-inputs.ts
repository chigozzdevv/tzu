import { monthAt } from '@/engine/clock'
import { extraCost } from '@/engine/options'
import type { Terms } from '@/engine/types'
import { shiftMonth } from '@/forecast/demand'
import { type CostPlan, estimates, hoursKey } from '@/review/estimates'
import { measures } from '@/review/receipts'
import type { Feed } from '@/shared/operations'
import { type Field, teamKey, validCurrency } from '@/shared/staffing'

export type Draft = Partial<Record<Field, string>>

export function costInputs(
  plan: CostPlan,
  team: string,
  feed: Feed | undefined,
  accepted: boolean,
) {
  const { runs, fixed, inputs, ratePeers } = plan
  const basis = estimates(runs, fixed, inputs, ratePeers, team)
  const { sources, values, conflicts } = basis
  const pool = teamKey(team)
  if (
    pool &&
    pool === teamKey(plan.basis.values.pool) &&
    !plan.teamIssue &&
    !conflicts.includes('capacity')
  ) {
    const match = plan.peers.find(
      ({ staff }) => teamKey(staff.pool) === pool && staff.capacity !== undefined,
    )
    if (values.capacity === undefined && match?.staff.capacity !== undefined) {
      values.capacity = match.staff.capacity
      sources.capacity = 'Active contracts'
    }
  }
  const current = inputs.connection ? monthAt(Date.now(), inputs.connection.zone) : undefined
  const imported =
    current && feed && pool && !conflicts.includes('pool')
      ? measures(feed, shiftMonth(current, -1), team, values.currency)
      : undefined
  const cost =
    !conflicts.includes('currency') && !conflicts.includes('base') && values.base === undefined
      ? imported?.cost
      : undefined
  const capacity =
    !conflicts.includes('capacity') && values.capacity === undefined
      ? imported?.capacity
      : undefined
  const worked =
    !fixed &&
    runs.some((r) => r.terms.label === 'Current') &&
    !conflicts.includes('current') &&
    values.current === undefined
      ? imported?.hours
      : undefined
  if (cost !== undefined && !values.currency) {
    values.currency = 'USD'
    sources.currency = 'Gusto'
  }
  if (accepted) {
    if (cost !== undefined) {
      values.base = cost
      sources.base = 'Gusto'
    }
    if (capacity !== undefined) {
      values.capacity = capacity
      sources.capacity = 'Deputy'
    }
    if (worked !== undefined) {
      values.current = worked
      sources.current = 'Deputy'
    }
  }
  return { basis, cost, capacity, worked, current }
}

export function priceInputs(plan: CostPlan, data: Draft, pool: string) {
  const currency = data.currency?.trim().toUpperCase()
  if (!currency || !validCurrency(currency)) return { error: 'Enter a valid currency code.' }
  const read = (field: Field) => {
    const input = data[field]
    if (!input?.trim()) return undefined
    const number = Number(input)
    return Number.isFinite(number) && number >= 0 && number <= 1e10 ? number : undefined
  }
  const hourly = read('hourly')
  const base = read('base')
  const capacity = read('capacity')
  if (hourly === undefined) return { error: 'Enter the cost per extra hour.' }
  if (data.base?.trim() && base === undefined) return { error: 'Check the monthly staffing cost.' }
  if (data.capacity?.trim() && capacity === undefined)
    return { error: 'Check the available hours.' }
  if (capacity !== undefined && !pool) return { error: 'Choose the team these hours belong to.' }
  const terms: Terms[] = []
  let priced: Terms | undefined
  for (const run of plan.runs) {
    if (plan.fixed && run.terms.label === 'Current') {
      terms.push(run.terms)
      continue
    }
    const field = hoursKey(run.terms.label)
    if (!data[field]?.trim()) {
      if (run.terms.staffing) return { error: 'Keep the saved hours or enter a new amount.' }
      terms.push(run.terms)
      continue
    }
    const hours = read(field)
    if (hours === undefined) return { error: 'Check the planned hours.' }
    const next = {
      ...run.terms,
      staffing: {
        currency,
        hourly,
        hours,
        ...(base !== undefined && { base }),
        ...(pool && { pool }),
        ...(capacity !== undefined && { capacity }),
      },
    }
    if (!priced || field === 'proposal') priced = next
    terms.push(next)
  }
  if (!priced?.staffing) return { error: 'Add planned hours for at least one option.' }
  const proposal = terms.find((t) => t.label === 'Proposal')?.staffing
  const counter = terms.find((t) => t.label === 'Counteroffer')?.staffing
  const extra = extraCost(priced.staffing)
  const saving =
    proposal && counter ? Math.round((extra - extraCost(counter)) * 100) / 100 : undefined
  return { terms, currency, extra, label: priced.label, saving }
}
