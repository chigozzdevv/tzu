import { getAppContext } from '@forge/api'
import { kvs } from '@forge/kvs'
import type { Ticket } from '@/engine/types'
import { getPage } from '@/integrations/confluence/page'
import { verifyIssues } from '@/integrations/jira/search'
import { comments, request } from '@/integrations/jsm/request'
import { denied, expired, ReviewError } from '@/server/errors'
import type { Review } from '@/shared/review'
import { keyFor } from '@/storage/records'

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
  const source = await getPage(review.page)
  const changed = source.version !== review.version || source.digest !== review.digest
  if (changed && !allowChanged)
    throw new ReviewError(
      'The published page changed. Start a review of the new version.',
      'changed',
    )
  return { review, source, changed }
}
export async function verifyTickets(tickets: Ticket[]) {
  if (!installation().jira) denied()
  await verifyIssues(tickets.map((t) => t.id))
  for (let i = 0; i < tickets.length; i += 3) {
    await Promise.all(
      tickets.slice(i, i + 3).map(async (t) => {
        const live = await request(t.id)
        if (live.issueId !== t.id || live.issueKey !== t.key) denied()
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
      }),
    )
  }
}
