import { Temporal } from '@js-temporal/polyfill'
import { replay } from '@/engine/replay'
import type { Run } from '@/engine/types'
import { compare } from '@/reports/assessment'
import type { Investigation } from '@/shared/investigation'
import { money, planTotal } from '@/shared/portfolio'
import { alternative, delivery, deliveryTrial, lease } from '@/site/scenarios'
import { offer, offerDays, proposal, support, trial } from '@/site/support'

function performance({ monthly }: Run) {
  const m = monthly[0]
  if (!m || monthly.length !== 1 || m.rate === null || m.provisional)
    throw Error('Incomplete service benchmark.')
  return { met: m.met, total: m.covered, missed: m.missed, rate: Number((m.rate * 100).toFixed(1)) }
}
function workload({ result, quantity, days }: Investigation) {
  if (!result || !quantity || !days || result.status === 'insufficient')
    throw Error('Incomplete project benchmark.')
  const counts = result.periods.map((p) => p.completed)
  return {
    quantity,
    days,
    weeks: days / 7,
    required: quantity + result.reserved,
    best: Math.max(...counts),
    reserved: result.reserved,
    met: result.met,
    periods: counts.length,
    counts,
  }
}
const minutes = proposal.terms.limits[0]?.minutes
if (!minutes) throw Error('Missing service deadline.')
// The public incident timestamps match the records imported into the Jira demo.
const weekendMisses = proposal.rows.filter(({ status, deadline }) => {
  if (status !== 'missed') return false
  if (deadline === undefined) throw Error('Missing ticket deadline.')
  const due = Temporal.Instant.fromEpochMilliseconds(deadline).toZonedDateTimeISO(support.zone)
  return due.dayOfWeek >= 6
}).length
if (!lease.current) throw Error('A previous rent is needed.')
const usd = (value: number) => money(value, 'USD')
const annual = planTotal(lease, lease.proposal)
const previous = planTotal(lease, lease.current)
const tested = planTotal(lease, lease.offer)
export const stats = {
  delivery: {
    ...workload(delivery),
    total: delivery.history?.items.length,
    trial: workload(compare(delivery, deliveryTrial)),
    offer: workload(compare(delivery, alternative)),
  },
  service: {
    ...performance(proposal),
    target: proposal.terms.target / 100,
    hours: minutes / 60,
    weekendMisses,
    trial: performance(replay(support, trial)),
    offer: performance(replay(support, offer)),
    offerDays,
  },
  lease: {
    monthly: usd(lease.proposal.amount),
    previousMonthly: usd(lease.current.amount),
    offer: usd(lease.offer.amount),
    previous: usd(previous),
    annual: usd(annual),
    tested: usd(tested),
    increase: usd(annual - previous),
    saving: usd(annual - tested),
  },
}
