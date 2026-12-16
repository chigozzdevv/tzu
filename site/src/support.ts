import { replay } from '@/engine/replay'
import type { Snapshot } from '@/engine/types'
import { current, sample, terms } from '@/samples/renewal'
import type { Brief } from '@/shared/insights'

const minutes = (index: number) => {
  if (index < 76) return 90
  if (index < 87) return 180
  if (index < 90) return 270
  if (index < 98) return 225
  return 300
}

export const support: Snapshot = {
  ...sample,
  id: 'support-november',
  tickets: sample.tickets.map((ticket, index) => ({
    ...ticket,
    events: ticket.events.map((event) =>
      event.kind === 'support' ? { ...event, at: ticket.created + minutes(index) * 60_000 } : event,
    ),
  })),
}

export const baseline = replay(support, current)
export const proposal = replay(support, terms('Proposal', 120, 120))
export const trial = terms('Counteroffer', 180, 120)
const missed = proposal.rows.filter((row) => row.status === 'missed')
const lateIds = new Set(missed.map((row) => row.id))
const integrations = support.tickets.filter((ticket) => ticket.service === 'Integrations')
const late = integrations.filter((ticket) => lateIds.has(ticket.id)).length
const added = missed.length - baseline.rows.filter((row) => row.status === 'missed').length
const brief: Brief = {
  month: support.from,
  focus: 'missed',
  impact: `Moving from four hours to two would make ${added} more replies late. All ${integrations.length} Integrations requests took longer than two hours.`,
  evidence: `Of the ${missed.length} late replies, ${missed.length - late} were for Core and ${late} for Integrations. Only the first public reply from support counts.`,
  negotiation:
    'Core can move to three hours. Keeping four hours for Integrations brings the combined rate back to the target.',
  executive: `The two-hour deadline would add ${added} late replies. Separate deadlines for Core and Integrations would preserve coverage and meet the target.`,
  operations: `The two-hour deadline would affect both services. Review the ${missed.length - late} late Core replies and ${late} late Integrations replies before changing staffing.`,
}
export const renewal = {
  snapshot: support,
  active: baseline.terms,
  proposal: proposal.terms,
  brief,
}
