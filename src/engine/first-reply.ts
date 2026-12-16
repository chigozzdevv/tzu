import { monthAt } from '@/engine/clock'
import { dueAt } from '@/engine/schedule'
import type { Terms, Ticket, Verdict } from '@/engine/types'

export function verifiedResolution(
  ticket: Ticket,
  cutoff: number,
): ticket is Ticket & { resolved: number | null } {
  const { resolved, created } = ticket
  return (
    resolved === null ||
    (resolved !== undefined &&
      Number.isFinite(resolved) &&
      resolved >= created &&
      resolved <= cutoff)
  )
}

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
  const deadline = dueAt(created, rule.minutes, zone, terms.calendar)
  if (terms.metric === 'resolution') {
    const base = { id, month, deadline }
    if (!verifiedResolution(ticket, cutoff))
      return { ...base, status: 'unknown', reason: 'Resolution time is unverified.' }
    const { resolved } = ticket
    if (resolved === null)
      return cutoff <= deadline
        ? { ...base, status: 'pending', reason: 'Resolution is still due.' }
        : { ...base, status: 'missed', reason: 'Unresolved at the deadline.' }
    return {
      ...base,
      resolved,
      elapsed: resolved - created,
      status: resolved <= deadline ? 'met' : 'missed',
      reason: resolved <= deadline ? 'Resolved by the deadline.' : 'Resolved after the deadline.',
    }
  }
  const ordered = ticket.events
    .filter((e) => e.at >= created && e.at <= cutoff)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  const reply = ordered.find(
    (e) => e.kind === 'support' || (e.kind === 'unknown' && e.id === ticket.confirmation?.event),
  )
  const details = { id, month, deadline, ...(reply ? { reply, elapsed: reply.at - created } : {}) }
  // A timely verified reply proves the outcome even if an earlier actor is unidentified.
  if (reply && reply.at <= deadline)
    return { ...details, status: 'met', reason: 'Verified public reply on or before the deadline.' }
  const ambiguous = ordered.some(
    (e) =>
      e.kind === 'unknown' &&
      e.at <= deadline &&
      (!ticket.confirmation || e.at > ticket.confirmation.through),
  )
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
