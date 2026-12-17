import { route } from '@forge/api'
import { z } from 'zod'
import { dateOf, dayMs, type History, historyDays, utcDay, type WorkItem } from '@/engine/delivery'
import { caller } from '@/integrations/identity'
import { jiraSearch, remember } from '@/integrations/jira/search'
import { pages, read } from '@/integrations/request'
import { denied, ReviewError } from '@/server/errors'

const id = z.string().regex(/^\d{1,32}$/)
const projectKey = z.string().regex(/^[A-Z][A-Z0-9_]{0,30}$/)
const projectPage = z.object({
  startAt: z.int(),
  total: z.int().optional(),
  isLast: z.boolean().optional(),
  values: z.array(z.object({ key: projectKey, id, name: z.string(), projectTypeKey: z.string() })),
})
export async function deliveryProjects() {
  const projects = await pages(async (start) => {
    const page = projectPage.parse(
      await read(() =>
        caller().requestJira(
          route`/rest/api/3/project/search?maxResults=100&orderBy=name&startAt=${start}`,
        ),
      ),
    )
    if (page.startAt !== start) denied()
    return {
      items: page.values,
      last:
        page.isLast ??
        (page.total !== undefined
          ? start + page.values.length >= page.total
          : page.values.length < 100),
    }
  })
  if (new Set(projects.map((p) => p.key)).size !== projects.length) denied()
  return projects.filter((p) => ['software', 'business'].includes(p.projectTypeKey))
}
const types = z.array(z.object({ id, name: z.string().min(1), subtask: z.boolean() }))
export async function workTypes(project: string) {
  id.parse(project)
  return types
    .parse(
      await read(() =>
        caller().requestJira(route`/rest/api/3/issuetype/project?projectId=${project}`),
      ),
    )
    .filter((t) => !t.subtask)
    .map(({ id, name }) => ({ id, name }))
}
const catalog = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    schema: z.object({ custom: z.string().optional() }).nullish(),
  }),
)
async function deliveryFields() {
  const fields = catalog
    .parse(await read(() => caller().requestJira(route`/rest/api/3/field`)))
    .filter((f) => /^customfield_\d+$/.test(f.id))
  const sprint = fields.filter((f) => f.schema?.custom === 'com.pyxis.greenhopper.jira:gh-sprint')
  const points = fields.filter((f) => /^story point(s| estimate)?$/i.test(f.name))
  return {
    sprint: sprint.length === 1 ? sprint[0]?.id : undefined,
    points: points.length === 1 ? points[0]?.id : undefined,
  }
}
type Fields = Awaited<ReturnType<typeof deliveryFields>>
const item = z
  .object({
    created: z.string(),
    project: z.object({ key: projectKey }),
    issuetype: z.object({ id }),
    status: z.object({
      name: z.string(),
      statusCategory: z.object({ key: z.enum(['done', 'new', 'indeterminate']) }),
    }),
    resolution: z.object({ name: z.string() }).nullish(),
    resolutiondate: z.string().nullish(),
    statuscategorychangedate: z.string().nullish(),
    duedate: z.iso.date().nullish(),
    timeoriginalestimate: z.number().nonnegative().nullish(),
    timeestimate: z.number().nonnegative().nullish(),
  })
  .catchall(z.unknown())
const sprintInfo = z.object({
  state: z.literal('closed'),
  id: z.int(),
  startDate: z.string(),
  completeDate: z.string(),
})
function sprintAt(value: unknown, done: number) {
  if (!Array.isArray(value)) return
  const matches = value.flatMap((entry) => {
    const s = sprintInfo.safeParse(entry).data
    if (!s) return []
    const start = Date.parse(s.startDate),
      end = Date.parse(s.completeDate)
    return start <= done && done <= end ? [{ id: s.id, start, end }] : []
  })
  return matches.length === 1 ? matches[0] : undefined
}
const result = z.object({
  issues: z.array(
    z.object({
      id,
      key: z.string().regex(/^[A-Z][A-Z0-9_]*-\d+$/),
      fields: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
  nextPageToken: z.string().nullish(),
  isLast: z.boolean().optional(),
  warningMessages: z.array(z.string()).optional(),
})
async function search(project: string, jql: string, fields: string[], before: number) {
  const found = new Map<string, z.infer<typeof result>['issues'][number]>()
  const seen = new Set<string>()
  let nextPageToken: string | undefined
  for (let n = 0; n < 25 && Date.now() < before; n++) {
    const page = result.parse(
      await jiraSearch(JSON.stringify({ jql, fields, maxResults: 100, nextPageToken })),
    )
    if (page.warningMessages?.length || (!page.nextPageToken && page.isLast === false)) break
    for (const row of page.issues) {
      if (!row.key.startsWith(project + '-') || found.has(row.id)) denied()
      found.set(row.id, row)
    }
    if (!page.nextPageToken) return [...found.values()]
    nextPageToken = page.nextPageToken
    remember(seen, nextPageToken)
  }
  throw new ReviewError(
    'Jira did not return the full history. Choose a narrower work type or try again.',
    'retry',
  )
}
const excluded =
  /\b(cancelled|canceled|rejected|duplicate|declined|abandoned|invalid|incomplete|obsolete|won['’]?t (?:do|fix)|could not reproduce|cannot reproduce|not a bug|out of scope)\b/i

export async function projectHistory(
  project: string,
  type: string,
  now: number,
  code: boolean,
  scope?: { since: number; clause: string },
): Promise<History> {
  projectKey.parse(project)
  id.parse(type)
  const start = scope?.since ?? utcDay(now) - historyDays * dayMs
  const fields: Partial<Fields> = await deliveryFields().catch(() => ({}))
  const names = [
    'project',
    'issuetype',
    'status',
    'created',
    'duedate',
    'resolution',
    'resolutiondate',
    'statuscategorychangedate',
    'timeoriginalestimate',
    'timeestimate',
  ]
  if (fields.sprint && fields.points) names.push(fields.sprint, fields.points)
  const where =
    'project = "' +
    project +
    '" AND issuetype = ' +
    type +
    (scope?.clause ?? '') +
    ' AND (statusCategory != Done OR updated >= "' +
    dateOf(start - 2 * dayMs) +
    '")'
  const order = ' ORDER BY key ASC'
  const rows = await search(project, where + order, names, now + 12000)
  const history: History = { items: [], cancelled: 0, omitted: 0 }
  const keys = new Set<string>()
  for (const { id, key, fields: raw } of rows) {
    const data = item.parse(raw)
    if (data.project.key !== project || data.issuetype.id !== type || keys.has(key)) denied()
    keys.add(key)
    const created = Date.parse(data.created)
    const state = data.status.statusCategory.key
    const done =
      state === 'done'
        ? Date.parse(data.resolutiondate || data.statuscategorychangedate || '')
        : undefined
    if (
      state === 'done' &&
      (excluded.test(data.status.name) || excluded.test(data.resolution?.name ?? ''))
    ) {
      history.excluded ??= []
      history.excluded.push({ id, key, status: data.status.name, reason: 'cancelled' })
      history.cancelled++
      continue
    }
    if (
      !Number.isFinite(created) ||
      created > now ||
      (done !== undefined && (!Number.isFinite(done) || done < created || done > now)) ||
      (state !== 'done' && data.resolutiondate)
    ) {
      history.excluded ??= []
      history.excluded.push({ id, key, status: data.status.name, reason: 'unverified' })
      history.omitted++
      continue
    }
    if (done !== undefined && done < start) continue
    const entry: WorkItem = {
      id,
      status: data.status.name,
      key,
      created,
      active: state === 'indeterminate',
      done,
      due: data.duedate ?? undefined,
    }
    if (data.timeoriginalestimate) entry.estimate = data.timeoriginalestimate
    if (data.timeestimate != null) entry.remaining = data.timeestimate
    if (done !== undefined && fields.sprint && fields.points) {
      entry.sprint = sprintAt(data[fields.sprint], done)
      entry.points = z.number().nonnegative().safeParse(data[fields.points]).data
    }
    history.items.push(entry)
  }
  if (code && history.items.length && Date.now() < now + 11500) {
    const matching = async (field: 'all' | 'open') => {
      const linked = await search(
        project,
        where + ' AND development[pullrequests].' + field + ' > 0' + order,
        ['key'],
        now + 16000,
      )
      const visible = new Set(history.items.map((i) => i.key))
      return new Set(linked.filter((r) => visible.has(r.key)).map((r) => r.key))
    }
    const counts = await Promise.all([matching('all'), matching('open')]).catch(() => undefined)
    if (counts && [...counts[1]].every((key) => counts[0].has(key))) {
      history.code = { linked: counts[0].size, open: counts[1].size }
      for (const work of history.items) {
        work.linked = counts[0].has(work.key)
        work.openPull = counts[1].has(work.key)
      }
    }
  }
  return history
}
const competing = z.object({
  project: z.object({ key: projectKey }),
  issuetype: z.object({ id, subtask: z.boolean() }),
  status: z.object({ statusCategory: z.object({ key: z.enum(['indeterminate', 'new']) }) }),
  duedate: z.iso.date().nullish(),
  timeestimate: z.number().nonnegative().nullish(),
})
export async function otherWork(project: string, type: string, now: number, days: number) {
  projectKey.parse(project)
  id.parse(type)
  const due = dateOf(utcDay(now) + (days - 1) * dayMs)
  const jql =
    'project = "' +
    project +
    '" AND issuetype != ' +
    type +
    ' AND statusCategory != Done AND (statusCategory = "In Progress" OR due <= "' +
    due +
    '") ORDER BY key ASC'
  const rows = await search(
    project,
    jql,
    ['project', 'issuetype', 'status', 'duedate', 'timeestimate'],
    now + 14000,
  )
  const work = rows
    .map((row) => competing.parse(row.fields))
    .filter((row) => {
      if (row.project.key !== project || row.issuetype.id === type) denied()
      return (
        !row.issuetype.subtask &&
        (row.status.statusCategory.key === 'indeterminate' || (row.duedate && row.duedate <= due))
      )
    })
  return {
    count: work.length,
    ...(work.length > 0 &&
      work.every((row) => row.timeestimate != null) && {
        hours: Math.ceil(work.reduce((sum, row) => sum + (row.timeestimate ?? 0), 0) / 3600),
      }),
  }
}
