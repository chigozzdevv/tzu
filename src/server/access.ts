import { getAppContext } from '@forge/api'
import { kvs } from '@forge/kvs'
import type { Ticket } from '@/engine/types'
import { verifyProject } from '@/integrations/jira/projects'
import { verifyIssues } from '@/integrations/jira/search'
import { staffingScan } from '@/integrations/jira/staffing'
import { comments, request } from '@/integrations/jsm/request'
import { denied, expired, ReviewError } from '@/server/errors'
import { checkPages } from '@/server/transfer'
import type { ReaderAccess, Review } from '@/shared/review'
import type { JiraStaffing } from '@/shared/staffing'
import { digest } from '@/storage/digest'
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
// Saved aggregates need just enough information to recheck request and note visibility.
export type Visibility = { id: string; keyHash: string; comments: string[] }
export function visibility(ticket: Ticket): Visibility {
  return {
    id: ticket.id,
    keyHash: digest(ticket.key),
    comments: ticket.events.map((e) => digest([e.id, e.at, e.kind !== 'internal'])),
  }
}
async function verifyRequest(proof: Visibility) {
  const live = await request(proof.id)
  if (live.issueId !== proof.id || digest(live.issueKey) !== proof.keyHash) denied()
  if (proof.comments.length) {
    const visible = new Set(
      (await comments(proof.id)).map((c) => digest([c.id, c.created.epochMillis, c.public])),
    )
    if (proof.comments.some((hash) => !visible.has(hash))) denied()
  }
  return live
}
export async function verifyVisibility(project: string, proofs: Visibility[]) {
  if (!installation().jira) denied()
  if (!proofs.length) return verifyProject(project)
  await checkPages(proofs, async (proof) => {
    await verifyRequest(proof)
  })
  await verifyIssues([...new Set(proofs.map((p) => p.id))])
}

export async function verifyTickets(
  tickets: Ticket[],
  requestTypes = false,
  costs = false,
  fresh = false,
) {
  if (!installation().jira) denied()
  const labels = await checkPages(tickets, async (t, names) => {
    const live = await verifyRequest(visibility(t))
    // Older runs only saved request type IDs.
    if (
      requestTypes &&
      !t.serviceName &&
      live.requestType?.name &&
      live.requestTypeId === t.service
    )
      names[t.service] = live.requestType.name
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
