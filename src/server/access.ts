import { getAppContext } from '@forge/api'
import { kvs } from '@forge/kvs'
import type { Ticket } from '@/engine/types'
import { verifyIssues } from '@/integrations/jira/search'
import { staffingScan } from '@/integrations/jira/staffing'
import { comments, request } from '@/integrations/jsm/request'
import { denied, expired, ReviewError } from '@/server/errors'
import { checkPages } from '@/server/transfer'
import type { ReaderAccess, Review } from '@/shared/review'
import type { JiraStaffing } from '@/shared/staffing'
import { keyFor } from '@/storage/records'
import { reviewSource } from '@/storage/source'

export function installation() {
  const { installationAri, installation } = getAppContext()
  const contexts = installation?.contexts ?? []
  return {
    installation: installationAri.installationId,
    jira: contexts.some((c) => c.toString().startsWith('ari:cloud:jira:')),
  }
}
export function checkMember(review: Review | undefined, actor: string, write: boolean) {
  if (!review || !actor || (review.owner !== actor && (write || !review.viewers.includes(actor))))
    denied()
  if (review.expires <= Date.now()) expired()
  return review
}
export async function access(id: string, actor: string, write = false, allowChanged = false) {
  const review = checkMember(await kvs.get<Review>(keyFor(id, 'info')), actor, write)
  const replaced = await kvs.get(keyFor(id, 'successor'))
  if (replaced && actor !== review.owner) denied()
  if (write && replaced)
    throw new ReviewError('These terms have been replaced. Open the current agreement.', 'changed')
  const source = await reviewSource(review)
  const changed = source.version !== review.version || source.digest !== review.digest
  if (changed && !allowChanged)
    throw new ReviewError(
      'The published page changed. Start a review of the new version.',
      'changed',
    )
  return { review, source, changed }
}
export function grantsFor(review: Review, actor: string): ReaderAccess[] {
  if (actor === review.owner) return ['contract', 'evidence', 'decisions', 'finance']
  if (!review.viewers.includes(actor)) denied()
  return review.permissions?.find((x) => x.account === actor)?.grants ?? ['contract', 'evidence']
}
export async function verifyTickets(
  tickets: Ticket[],
  requestTypes = false,
  costs = false,
  fresh = false,
) {
  if (!installation().jira) denied()
  const labels = await checkPages(tickets, async (t, names) => {
    const live = await request(t.id)
    if (live.issueId !== t.id || live.issueKey !== t.key) denied()
    // Older runs have only the request type ID. Resolve a display label without altering the saved matching key.
    if (
      requestTypes &&
      !t.serviceName &&
      live.requestType?.name &&
      live.requestTypeId === t.service
    )
      names[t.service] = live.requestType.name
    // Reading the request alone does not grant access to all of its internal notes.
    if (t.events.length) {
      const visible = new Map((await comments(t.id)).map((c) => [c.id, c]))
      for (const event of t.events) {
        const item = visible.get(event.id)
        if (
          !item ||
          item.created.epochMillis !== event.at ||
          item.public === (event.kind === 'internal')
        )
          denied()
      }
    }
  })
  const ids = tickets.map((t) => t.id)
  const scan = costs ? await staffingScan(tickets) : undefined
  let estimates: JiraStaffing | undefined
  try {
    const verified = await verifyIssues(ids, scan)
    estimates = scan?.result()
    const changed = tickets.some((t) => !t.updated || verified.get(t.id) !== t.updated)
    if (changed && fresh)
      throw new ReviewError(
        'Jira evidence changed. Review again before committing terms.',
        'changed',
      )
    if (changed && costs)
      estimates = { values: {}, conflicts: [], changed: true, unavailable: true }
  } catch (error) {
    if (!scan || !(error instanceof ReviewError) || error.code !== 'invalid') throw error
    // An optional field can be unavailable. Always verify all IDs before returning.
    const updates = await verifyIssues(ids)
    const changed = tickets.some((t) => !t.updated || updates.get(t.id) !== t.updated)
    if (changed && fresh)
      throw new ReviewError(
        'Jira evidence changed. Review again before committing terms.',
        'changed',
      )
    estimates = { values: {}, conflicts: [], unavailable: true, ...(changed && { changed }) }
  }
  if (requestTypes)
    for (const t of tickets)
      if (!t.serviceName && t.service && labels[t.service]) t.serviceName = labels[t.service]
  return estimates
}
