import { randomUUID } from 'node:crypto'
import { monthAt } from '@/engine/clock'
import type { Ticket } from '@/engine/types'
import { atCreation, changedField } from '@/evidence/history'
import { timeline } from '@/evidence/timeline'
import { changes } from '@/integrations/jira/history'
import { type Issue, search, verifyIssues } from '@/integrations/jira/search'
import { comments, request } from '@/integrations/jsm/request'
import { registerPeople } from '@/privacy/cleanup'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Evidence } from '@/shared/invoke'
import type { Configuration, Progress } from '@/shared/review'
import { verifyRule } from '@/storage/effective'
import { day, getBlob, keyFor, putBlob } from '@/storage/records'

type Batch = {
  review: string
  actor: string
  settings: Configuration
  cutoff: number
  issues: Issue[]
  next: number
  tickets: Ticket[]
  gaps: string[]
}

export async function collectOne(
  issue: Issue,
  state: Pick<Batch, 'settings' | 'cutoff'>,
): Promise<Ticket | null> {
  const { scope } = state.settings
  const { id, key, fields } = issue
  const history = await changes(id)
  const customer =
    scope.customerField === 'project'
      ? changedField(history, ['project'])
        ? null
        : scope.customer
      : atCreation(scope.customerField, fields[scope.customerField], history)
  if (customer !== null && customer !== scope.customer) return null
  const item = await request(id)
  if (item.createdDate.epochMillis !== Date.parse(fields.created) || item.issueKey !== key)
    throw new ReviewError('A request changed during import. Restart collection.', 'changed')
  const service =
    scope.serviceField === 'requestType'
      ? changedField(history, ['requestType', 'Request Type', 'Customer Request Type'])
        ? null
        : item.requestTypeId
      : atCreation(scope.serviceField, fields[scope.serviceField], history)
  const raw = await comments(id)
  const { events, complete } = timeline(raw, scope, item.reporter?.accountId, state.cutoff)
  return {
    id,
    key,
    created: item.createdDate.epochMillis,
    updated: fields.updated,
    ...(fields.resolutiondate === null
      ? { resolved: null }
      : typeof fields.resolutiondate === 'string' &&
          Number.isFinite(Date.parse(fields.resolutiondate))
        ? { resolved: Date.parse(fields.resolutiondate) }
        : {}),
    service,
    ...(scope.serviceField === 'requestType' && service && item.requestType?.name
      ? { serviceName: item.requestType.name }
      : {}),
    events,
    complete: complete && raw.length > 0,
    uncertainCustomer: customer === null,
  }
}

export async function collect(
  review: string,
  actor: string,
  options: { collection: string } | { settings: Configuration },
): Promise<Progress> {
  const { source } = await access(review, actor, true)
  if (!installation().jira) throw new ReviewError('Connect Jira on this site to collect requests.')
  if ('settings' in options) await verifyRule(review, options.settings)
  const collection = 'collection' in options ? options.collection : randomUUID()
  const key = keyFor(review, `batch:${collection}`)
  const cutoff = Date.now()
  const state: Batch =
    'collection' in options
      ? await getBlob<Batch>(key)
      : {
          review,
          actor,
          settings: options.settings,
          cutoff,
          issues: await search(options.settings, cutoff),
          next: 0,
          tickets: [],
          gaps: [],
        }
  if (state.actor !== actor || state.review !== review) denied()
  const { scope, passage } = state.settings
  if (
    passage !== 'manual' &&
    !source.passages.some((p) => p.id === passage && p.state === 'candidate')
  )
    throw new ReviewError('Confirm a supported passage or use a manual scenario.')
  if (!state.next)
    await registerPeople(review, [...scope.support, ...scope.bots], state.cutoff + 7 * day)
  const start = Date.now()
  const end = Math.min(state.next + 5, state.issues.length)
  while (state.next < end && Date.now() - start < 13000) {
    const count = Math.min(3, end - state.next)
    const rows = await Promise.all(
      state.issues.slice(state.next, state.next + count).map((issue) => collectOne(issue, state)),
    )
    state.tickets.push(...rows.filter((row): row is Ticket => row !== null))
    state.next += count
  }
  const progress = { collection, total: state.issues.length, done: state.next, gaps: state.gaps }
  if (state.next < state.issues.length) {
    await putBlob(key, state, state.cutoff + 3600000)
    return progress
  }
  if (!state.tickets.length)
    throw new ReviewError('No matching requests. Check the historical customer mapping.')
  const updates = await verifyIssues(state.issues.map((i) => i.id))
  if (state.issues.some((i) => updates.get(i.id) !== i.fields.updated))
    throw new ReviewError('Jira changed during collection. Start again.', 'changed')
  await access(review, actor, true)
  const first = state.tickets[0]
  if (!first) throw new ReviewError('No matching requests.')
  const from = state.settings.single ? monthAt(first.created, scope.zone) : scope.from
  const snapshot = {
    id: collection,
    cutoff: state.cutoff,
    zone: scope.zone,
    from,
    through: state.settings.single ? from : scope.through,
    tickets: state.tickets
      .slice()
      .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)),
    gaps: state.settings.single
      ? ['Single request preview. No monthly recommendation.']
      : state.gaps,
  }
  const evidence: Evidence = {
    review,
    settings: state.settings,
    snapshot,
    expires: state.cutoff + 7 * day,
  }
  await putBlob(keyFor(review, `evidence:${collection}`), evidence, evidence.expires)
  return { ...progress, snapshot, settings: state.settings }
}
