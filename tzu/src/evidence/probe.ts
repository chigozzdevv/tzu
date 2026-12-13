import { verifyIssues } from '@/integrations/jira/search'
import { comments, recentRequests, request } from '@/integrations/jsm/request'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'

async function verifyOwner(actor: string, review: string) {
  await access(review, actor, true)
  if (!installation().jira) throw new ReviewError('Connect Jira before checking service requests.')
}

export async function examples(actor: string, { review }: { review: string }) {
  await verifyOwner(actor, review)
  return recentRequests()
}

export async function probe(actor: string, { review, key }: { review: string; key: string }) {
  await verifyOwner(actor, review)
  const item = await request(key)
  if (item.issueKey !== key) denied()
  const [, rows] = await Promise.all([verifyIssues([item.issueId]), comments(item.issueId)])
  const authors = new Set<string>()
  let publicReplies = 0,
    customer = 0,
    internal = 0,
    unidentified = 0
  for (const row of rows) {
    if (!row.public) {
      internal++
      continue
    }
    const author = row.author?.accountId
    if (author && author === item.reporter?.accountId) {
      customer++
      continue
    }
    publicReplies++
    if (author) authors.add(author)
    else unidentified++
  }
  return {
    key,
    service: item.requestTypeId,
    created: item.createdDate.epochMillis,
    publicReplies,
    customer,
    internal,
    unidentified,
    authors: [...authors].slice(0, 50),
  }
}
