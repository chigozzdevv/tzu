import { serviceProjects } from '@/integrations/jira/projects'
import { recentKeys, verifyIssues } from '@/integrations/jira/search'
import { projectOrganizations } from '@/integrations/jsm/organizations'
import { comments, recentRequests, request } from '@/integrations/jsm/request'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Input, Output } from '@/shared/invoke'

async function verifyOwner(actor: string, review: string) {
  await access(review, actor, true)
  if (!installation().jira) throw new ReviewError('Connect Jira before checking service requests.')
}

export async function projects(actor: string, { review }: Input<'projects'>) {
  await verifyOwner(actor, review)
  return serviceProjects()
}

export async function organizations(actor: string, { review, project }: Input<'organizations'>) {
  await verifyOwner(actor, review)
  return projectOrganizations(project)
}

async function available(key: string) {
  try {
    return await request(key)
  } catch (error) {
    if (error instanceof ReviewError && error.code === 'forbidden') return undefined
    throw error
  }
}

export async function examples(actor: string, { review, project }: Input<'examples'>) {
  await verifyOwner(actor, review)
  if (!project) return recentRequests()
  const candidates = await recentKeys(project)
  const visible: Output<'examples'> = []
  for (let i = 0; i < candidates.length; i += 3) {
    const group = candidates.slice(i, i + 3)
    const requests = await Promise.all(group.map((issue) => available(issue.id)))
    for (const [j, item] of requests.entries()) {
      if (item && item.issueKey === group[j]?.key && item.issueId === group[j]?.id)
        visible.push({ key: item.issueKey, created: item.createdDate.epochMillis })
    }
  }
  return visible
}

export async function probe(actor: string, { review, key }: Input<'probe'>) {
  await verifyOwner(actor, review)
  const item = await available(key)
  if (!item)
    throw new ReviewError('Unable to open that service request. Check the key and your JSM access.')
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
export async function authors(actor: string, { review, project }: Input<'authors'>) {
  await verifyOwner(actor, review)
  const rows = await recentKeys(project)
  const candidates = new Map<string, { id: string; name: string; automated: boolean }>()
  for (let i = 0; i < rows.length; i += 3) {
    await Promise.all(
      rows.slice(i, i + 3).map(async (row) => {
        const ticket = await available(row.id)
        if (!ticket || ticket.issueKey !== row.key) return
        for (const item of await comments(ticket.issueId)) {
          const id = item.author?.accountId
          if (!item.public || !id || id === ticket.reporter?.accountId) continue
          candidates.set(id, {
            id,
            name: item.author?.displayName ?? id,
            automated: item.author?.accountType === 'app',
          })
        }
      }),
    )
  }
  return [...candidates.values()].sort((a, b) => a.name.localeCompare(b.name))
}
