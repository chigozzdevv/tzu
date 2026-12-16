import { route } from '@forge/api'
import { z } from 'zod'
import { monthStart } from '@/engine/clock'
import { caller } from '@/integrations/identity'
import type { StaffingScan } from '@/integrations/jira/staffing'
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

export async function jiraSearch(body: string) {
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

export async function searchPage(
  { scope, single }: Configuration,
  cutoff: number,
  nextPageToken?: string,
) {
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
    ...[customerField, serviceField].filter(
      (f) => f === 'priority' || f.startsWith('customfield_'),
    ),
  ]
  const page = batch.parse(
    await jiraSearch(JSON.stringify({ jql, fields, maxResults: 100, nextPageToken })),
  )
  const issues = page.issues.filter((row) => {
    const instant = Date.parse(row.fields.created)
    if (
      !Number.isFinite(instant) ||
      row.fields.project.key !== project ||
      (single && row.key !== single)
    )
      denied()
    return instant >= start && instant < end
  })
  return { issues, next: continuation(page) }
}

type Page = { nextPageToken?: string | null; isLast?: boolean }
function continuation(page: Page) {
  if (!page.nextPageToken && page.isLast === false)
    throw new ReviewError('Jira returned an incomplete page. Retry the import.', 'retry')
  return page.nextPageToken || undefined
}
export function remember(seen: Set<string>, next?: string) {
  if (!next) return
  if (seen.has(next)) throw new ReviewError('Jira repeated a page. Retry the import.', 'retry')
  seen.add(next)
}

const verified = z.object({
  issues: z.array(
    z.object({ id: z.string(), fields: z.object({ updated: z.string() }).catchall(z.unknown()) }),
  ),
  nextPageToken: z.string().nullish(),
  isLast: z.boolean().optional(),
})
export async function verifyIssues(ids: string[], scan?: StaffingScan) {
  if (!ids.length || ids.some((id) => !/^\d+$/.test(id))) denied()
  const found = new Map<string, string>()
  for (let start = 0; start < ids.length; start += 100) {
    const group = ids.slice(start, start + 100)
    const tokens = new Set<string>()
    let nextPageToken: string | undefined
    do {
      const body = JSON.stringify({
        jql: 'id in (' + group.join(',') + ')',
        fields: ['updated', ...(scan?.fields ?? [])],
        maxResults: 100,
        nextPageToken,
      })
      const page = verified.parse(await jiraSearch(body))
      for (const i of page.issues) {
        if (!group.includes(i.id)) continue
        if (found.has(i.id) && found.get(i.id) !== i.fields.updated)
          throw new ReviewError(
            'Jira changed during verification. Check the review again.',
            'changed',
          )
        found.set(i.id, i.fields.updated)
        scan?.inspect(i.id, i.fields)
      }
      nextPageToken = continuation(page)
      remember(tokens, nextPageToken)
    } while (nextPageToken)
    if (group.some((id) => !found.has(id))) denied()
  }
  return found
}
