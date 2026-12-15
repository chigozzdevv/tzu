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
  }
  return { basis, cost, capacity, current }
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
  if (capacity !== undefined && !pool) return { error: 'Choose the team these hours belong to.' }
  const terms: Terms[] = []
  for (const run of plan.runs) {
    if (plan.fixed && run.terms.label === 'Current') {
      terms.push(run.terms)
      continue
    }
    const hours = read(hoursKey(run.terms.label))
    if (hours === undefined) return { error: 'Enter extra hours for the terms being compared.' }
    terms.push({
      ...run.terms,
      staffing: {
        currency,
        hourly,
        hours,
        ...(base !== undefined && { base }),
        ...(pool && { pool }),
        ...(capacity !== undefined && { capacity }),
      },
    })
  }
  const proposal = terms.find((t) => t.label === 'Proposal')?.staffing
  const counter = terms.find((t) => t.label === 'Counteroffer')?.staffing
  const extra = proposal && extraCost(proposal)
  const saving =
    extra !== undefined && counter
      ? Math.round((extra - extraCost(counter)) * 100) / 100
      : undefined
  return { terms, currency, extra, saving }
}
