import type { Action, Request } from '@/agent/mcp'
import { reviewFilter } from '@/privacy/agent'
import { compare, labour, suggestion } from '@/reports/assessment'
import type { Investigation, Work } from '@/shared/investigation'
import { hasCounteroffer, type PlanRecord, type Price, planTotal } from '@/shared/portfolio'

export function financialResult(
  key: Action,
  args: Request,
  { plan, revision, choice }: PlanRecord,
) {
  const { kind, months, currency, current, proposal, offer } = plan
  const base = { mode: 'financial', url: args.url, kind, months, currency, revision }
  const alternative = hasCounteroffer(plan) || choice === 'revise'
  if (key === 'context') return { ...base, hasCurrent: !!current, hasCounteroffer: alternative }
  const total = (price: Price) => planTotal(plan, price)
  const row = (price: Price) => ({
    amount: price.amount,
    charge: price.charge,
    due: price.due,
    total: total(price),
    changeFromProposal: Math.round((total(price) - total(proposal)) * 100) / 100,
  })
  return {
    ...base,
    ...(current && {
      current: row(current),
      proposalChangeFromCurrent: Math.round((total(proposal) - total(current)) * 100) / 100,
    }),
    proposal: row(proposal),
    ...(alternative && { counteroffer: row(offer) }),
    ...(args.amount !== undefined && { tested: row({ ...proposal, amount: args.amount }) }),
    ...(key === 'optimize' && {
      lowerCost:
        !alternative || total(offer) === total(proposal)
          ? null
          : total(offer) < total(proposal)
            ? 'counteroffer'
            : 'proposal',
    }),
    limitation:
      'Uses saved amounts and charges. A lower total does not establish whether the terms are acceptable.',
  }
}

export function deliveryResult(key: Action, args: Request, work: Work, data: Investigation) {
  const { quantity, days, result, repository } = data
  const filter = reviewFilter(args.review)
  const base = {
    mode: 'delivery',
    url: args.url,
    unit: work.unit,
    quantity,
    days,
    result,
    checked: data.checked,
    gaps: data.gaps.map(filter.mask),
    linkedDevelopment: data.code,
    otherWork: data.other,
    ...(repository && {
      bitbucket: { merged: repository.merged, open: repository.open, through: repository.through },
    }),
    limitation:
      'Historical comparisons assume similar work and staffing. Code activity alone cannot establish feature delivery.',
  }
  if (!result || !quantity || !days)
    return {
      ...base,
      status: 'needs_input',
      next_step: filter.mask(data.issue ?? 'Check the delivery terms in Tzu.'),
    }
  if (key === 'context') return base
  const offer =
    key === 'optimize'
      ? suggestion(data)
      : args.quantity || args.days
        ? { quantity: args.quantity ?? quantity, days: args.days ?? days }
        : undefined
  const tested = offer && compare(data, offer)
  return {
    ...base,
    estimatedLabour: labour(data),
    ...(tested && { tested: { ...offer, result: tested.result, estimatedLabour: labour(tested) } }),
    ...(key === 'optimize' && {
      counteroffer: offer ?? null,
      search:
        'Tzu checks weekly extensions up to 60 days and available work after commitments. No alternative is recommended for insufficient or consistently met history.',
    }),
  }
}
