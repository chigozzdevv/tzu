import { replay } from '@/engine/replay'
import type { Snapshot } from '@/engine/types'
import { selectedMonth } from '@/review/summary'
import { current, sample, terms } from '@/samples/renewal'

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
export const performance = selectedMonth(baseline, support.from)
export const late = baseline.rows.flatMap((row) => {
  const ticket = support.tickets.find((item) => item.id === row.id)
  return row.status === 'missed' && ticket && row.deadline && row.reply
    ? [{ ticket, delay: row.reply.at - row.deadline }]
    : []
})
