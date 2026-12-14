import { route } from '@forge/api'
import { z } from 'zod'
import { monthStart } from '@/engine/clock'
import { caller } from '@/integrations/identity'
import { read } from '@/integrations/request'
import { denied, ReviewError } from '@/server/errors'
import type { Configuration } from '@/shared/review'

const issue = z.object({
  id: z.string().regex(/^\d+$/),
  key: z.string(),
  fields: z
    .object({ created: z.string(), updated: z.string(), project: z.object({ key: z.string() }) })
    .catchall(z.unknown()),
})
const batch = z.object({
  issues: z.array(issue),
  nextPageToken: z.string().nullish(),
  isLast: z.boolean().optional(),
})
export type Issue = z.infer<typeof issue>
const date = (t: number) => new Date(t).toISOString().slice(0, 10)

async function jiraSearch(body: string) {
  return read(() =>
    caller().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }),
  )
}

export async function recentKeys(project: string) {
  const page = batch.parse(
    await jiraSearch(
      JSON.stringify({
        jql: `project = "${project}" ORDER BY created DESC, key DESC`,
        fields: ['project', 'created', 'updated'],
        maxResults: 6,
      }),
    ),
  )
  return page.issues.filter((row) => row.fields.project.key === project).slice(0, 6)
}

export async function search({ scope, single }: Configuration, cutoff: number, allowEmpty = false) {
  const { zone, from, through, project, customerField, serviceField } = scope
  const start = monthStart(from, zone)
  const end = Math.min(monthStart(through, zone, 1), cutoff + 1)
  const bounds = `created >= "${date(start - 86400000)}" AND created < "${date(end + 172800000)}"`
  const jql = `project = "${project}" AND ${single ? `key = "${single}"` : bounds} ORDER BY created ASC, key ASC`
  const fields = [
    'created',
    'updated',
    'resolutiondate',
    'project',
    ...[customerField, serviceField].filter((f) => f.startsWith('customfield_')),
  ]
  const pool = new Map<string, Issue>()
  const seen = new Set<string>()
  let nextPageToken: string | undefined
  for (let n = 0; n < 20; n++) {
    const body = JSON.stringify({ jql, fields, maxResults: 100, nextPageToken })
    const page = batch.parse(await jiraSearch(body))
    for (const row of page.issues) {
      const instant = Date.parse(row.fields.created)
      if (!Number.isFinite(instant) || row.fields.project.key !== project) denied()
      if (instant >= start && instant < end) pool.set(row.id, row)
    }
    if (pool.size > 100)
      throw new ReviewError(
        'More than 100 requests in the project window. Narrow the period or select one request.',
      )
    if (!page.nextPageToken && page.isLast !== false) {
      if (!pool.size && !allowEmpty)
        throw new ReviewError('No visible requests in this window. Verify Jira access and dates.')
      return [...pool.values()]
    }
    if (!page.nextPageToken || seen.has(page.nextPageToken) || !page.issues.length) break
    seen.add(page.nextPageToken)
    nextPageToken = page.nextPageToken
  }
  throw new ReviewError('The Jira search was incomplete. Choose a smaller window.')
}

export async function verifyIssues(ids: string[]) {
  if (!ids.length || ids.some((id) => !/^\d+$/.test(id))) denied()
  const body = JSON.stringify({
    jql: `id in (${ids.join(',')})`,
    fields: ['updated'],
    maxResults: 100,
  })
  const page = z
    .object({
      issues: z.array(z.object({ id: z.string(), fields: z.object({ updated: z.string() }) })),
    })
    .parse(await jiraSearch(body))
  const found = new Map(page.issues.map((i) => [i.id, i.fields.updated]))
  if (ids.some((id) => !found.has(id))) denied()
  return found
}
