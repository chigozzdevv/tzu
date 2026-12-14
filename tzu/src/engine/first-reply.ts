import { monthAt } from '@/engine/clock'
import type { Terms, Ticket, Verdict } from '@/engine/types'

export function firstReply(ticket: Ticket, terms: Terms, cutoff: number, zone: string): Verdict {
  const { id, created, service } = ticket
  const month = monthAt(created, zone)
  if (!service || ticket.uncertainCustomer)
    return { id, month, status: 'scope', reason: 'Customer or service at creation is unverified.' }
  const rule = terms.limits.find((x) => x.service === service)
  if (!rule)
    return { id, month, status: 'scope', reason: 'These terms have no rule for this service.' }
  if (rule.minutes === null)
    return { id, month, status: 'excluded', reason: 'This service is explicitly excluded.' }
  const deadline = created + rule.minutes * 60000
  const ordered = ticket.events
    .filter((e) => e.at >= created && e.at <= cutoff)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  const reply = ordered.find((e) => e.kind === 'support')
  const details = { id, month, deadline, ...(reply ? { reply, elapsed: reply.at - created } : {}) }
  // A timely verified reply proves the outcome even if an earlier actor is unidentified.
  if (reply && reply.at <= deadline)
    return { ...details, status: 'met', reason: 'Verified public reply on or before the deadline.' }
  const ambiguous = ordered.some((e) => e.kind === 'unknown' && e.at <= deadline)
  if (!ticket.complete || ambiguous)
    return {
      ...details,
      status: 'unknown',
      reason: ambiguous
        ? 'An unverified author could change this result.'
        : 'The comment history could be incomplete.',
    }
  if (reply)
    return {
      ...details,
      status: 'missed',
      reason: 'First verified public support reply arrived late.',
    }
  if (cutoff <= deadline)
    return { ...details, status: 'pending', reason: 'The deadline was still open at the cutoff.' }
  return {
    ...details,
    status: 'missed',
    reason: 'No qualifying reply by the deadline in the verified history.',
  }
}
