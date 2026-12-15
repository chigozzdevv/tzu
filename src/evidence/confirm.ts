import type { Ticket } from '@/engine/types'
import { digest } from '@/storage/digest'
import { keyFor, list } from '@/storage/records'
export type Correction = {
  stamp: string
  id: string
  watch: string
  record: NonNullable<Ticket['confirmation']>
  expires: number
}
export function stamp(t: Ticket) {
  return digest({
    id: t.id,
    updated: t.updated,
    events: t.events,
    service: t.service,
    created: t.created,
  })
}
export async function applyConfirmations(review: string, watch: string, tickets: Ticket[]) {
  const rows = await list<Correction>(keyFor(review, 'verified:'))
  const byStamp = new Map(
    rows
      .filter((row) => row.watch === watch && row.expires > Date.now())
      .map((row) => [row.stamp, row.record]),
  )
  for (const ticket of tickets) {
    if (!ticket.complete || ticket.events.some((e) => e.kind === 'unknown')) {
      const record = byStamp.get(stamp(ticket))
      if (record) {
        ticket.confirmation = record
        ticket.complete = true
      }
    }
  }
}
