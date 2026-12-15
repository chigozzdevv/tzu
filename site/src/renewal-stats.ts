import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import type { Run } from '@/engine/types'
import { counter } from '@/samples/renewal'
import { proposal, support } from '@/site/support'
import { clockName, goal, periodRange } from '@/ui/format'

function summarize({ terms, monthly }: Run) {
  const month = monthly[0]
  if (monthly.length !== 1 || !month || month.provisional || month.rate === null) {
    throw Error('The support renewal needs one complete month of replies.')
  }
  return {
    label: terms.label,
    met: month.met,
    covered: month.covered,
    rate: Math.round(month.rate * 100) + '%',
  }
}

const trial = changeLimit(proposal.terms, 'Core', 180)
export const stats = {
  period: periodRange(support.from, support.through),
  target: goal(proposal.terms.target),
  clock: clockName(proposal.terms),
  total: support.tickets.length,
  gaps: support.gaps.length,
  proposed: summarize(proposal),
  trial: summarize(replay(support, { ...trial, label: 'Core at 3h' })),
  offer: summarize(replay(support, counter)),
}
