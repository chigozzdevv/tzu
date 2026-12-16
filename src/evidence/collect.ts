import { randomUUID } from 'node:crypto'
import { monthAt } from '@/engine/clock'
import type { Ticket } from '@/engine/types'
import { atCreation, changedField, organizationAtCreation } from '@/evidence/history'
import { timeline } from '@/evidence/timeline'
import { changes } from '@/integrations/jira/history'
import { type Issue, remember, searchPage, verifyIssues } from '@/integrations/jira/search'
import { verifyOrganization } from '@/integrations/jsm/organizations'
import { comments, request } from '@/integrations/jsm/request'
import { registerPeople } from '@/privacy/cleanup'
import { access, installation } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { Evidence } from '@/shared/invoke'
import type { Configuration, Progress } from '@/shared/review'
import { digest } from '@/storage/digest'
import { verifyRule } from '@/storage/effective'
import { getBlob, keyFor, putBlob, replayUntil } from '@/storage/records'

export type Batch = {
  pages?: string[]
  scanning?: boolean
  verified?: number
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
      : scope.organization
        ? organizationAtCreation(
            scope.customerField,
            fields[scope.customerField],
            history,
            scope.organization,
          )
        : atCreation(scope.customerField, fields[scope.customerField], history)
  if (customer !== null && customer !== (scope.organization ?? scope.customer)) return null
  const item = await request(id)
  if (item.createdDate.epochMillis !== Date.parse(fields.created) || item.issueKey !== key)
    throw new ReviewError('A request changed during import. Restart collection.', 'changed')
  const service =
    scope.serviceField === 'requestType'
      ? changedField(history, ['requestType', 'Request Type', 'Customer Request Type'])
        ? null
        : item.requestTypeId
      : atCreation(scope.serviceField, fields[scope.serviceField], history)
  const raw = state.settings.resolutionOnly ? [] : await comments(id)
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
    ...(scope.serviceField === 'priority' && service
      ? { serviceName: priorityLabel(service, fields.priority, history) }
      : {}),
    events,
    complete: complete && raw.length > 0,
    uncertainCustomer: customer === null,
  }
}

export function begin(
  review: string,
  actor: string,
  settings: Configuration,
  cutoff: number,
): Batch {
  return {
    review,
    actor,
    settings,
    cutoff,
    issues: [],
    scanning: true,
    next: 0,
    tickets: [],
    gaps: [],
  }
}

// Jira pages can overlap during a scan.
export async function advanceBatch(state: Batch, deadline: number, limit: number, started = 0) {
  if (state.scanning) {
    const seen = new Set(state.pages)
    const known = new Map(state.issues.map((i) => [i.id, i.fields.updated]))
    while (state.scanning && Date.now() < deadline) {
      const page = await searchPage(state.settings, state.cutoff, state.pages?.at(-1))
      for (const issue of page.issues) {
        if (Date.parse(issue.fields.created) < started) continue
        if (known.has(issue.id)) {
          if (known.get(issue.id) !== issue.fields.updated)
            throw new ReviewError('Jira changed during collection. Start again.', 'changed')
          continue
        }
        state.issues.push(issue)
        known.set(issue.id, issue.fields.updated)
      }
      remember(seen, page.next)
      state.scanning = !!page.next
      state.pages = [...seen]
    }
    if (state.scanning) return false
    delete state.pages
  }
  const end = Math.min(state.next + limit, state.issues.length)
  while (state.next < end && Date.now() < deadline) {
    const count = Math.min(3, end - state.next)
    const rows = await Promise.all(
      state.issues.slice(state.next, state.next + count).map((i) => collectOne(i, state)),
    )
    state.tickets.push(...rows.filter((row): row is Ticket => row !== null))
    state.next += count
  }
  if (state.next < state.issues.length) return false
  let pos = state.verified ?? 0
  while (pos < state.issues.length && Date.now() < deadline) {
    const group = state.issues.slice(pos, pos + 100)
    const updates = await verifyIssues(group.map((i) => i.id))
    if (group.some((i) => updates.get(i.id) !== i.fields.updated))
      throw new ReviewError('Jira changed during collection. Start again.', 'changed')
    pos += group.length
    state.verified = pos
  }
  return pos === state.issues.length
}

export async function collect(
  review: string,
  actor: string,
  options: { collection: string } | { settings: Configuration },
): Promise<Progress> {
  const { source } = await access(review, actor, true)
  if (!installation().jira) throw new ReviewError('Connect Jira on this site to collect requests.')
  if ('settings' in options) {
    await verifyRule(review, options.settings)
    await verifyOrganization(options.settings.scope)
  }
  const collection = 'collection' in options ? options.collection : randomUUID()
  const key = keyFor(review, `batch:${collection}`)
  const cutoff = Date.now()
  const state: Batch =
    'collection' in options
      ? await getBlob<Batch>(key)
      : begin(review, actor, options.settings, cutoff)
  if (state.actor !== actor || state.review !== review) denied()
  const { scope, passage } = state.settings
  if (
    passage !== 'manual' &&
    !source.passages.some(
      (p) => p.id === passage && !p.blocked && p.text !== 'Embedded content requires review.',
    )
  )
    throw new ReviewError('Choose a source passage or enter a manual scenario.')
  if ('settings' in options)
    await registerPeople(review, [...scope.support, ...scope.bots], replayUntil(state.cutoff), true)
  const done = await advanceBatch(state, cutoff + 12500, state.next ? 18 : 5)
  const progress = { collection, total: state.issues.length, done: state.next, gaps: state.gaps }
  if (!done) {
    await putBlob(key, state, Math.min(Date.now() + 3600000, replayUntil(state.cutoff)))
    return progress
  }
  if (!state.tickets.length)
    throw new ReviewError('No matching requests. Check the historical customer mapping.')
  await access(review, actor, true)
  const first = state.tickets[0]
  if (!first) throw new ReviewError('No matching requests.')
  const from = state.settings.single ? monthAt(first.created, scope.zone) : scope.from
  const snapshot = {
    id: collection,
    population: digest(Object.fromEntries(state.issues.map((i) => [i.id, i.fields.updated]))),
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
    expires: replayUntil(state.cutoff),
  }
  await putBlob(keyFor(review, `evidence:${collection}`), evidence, evidence.expires)
  return { ...progress, snapshot, settings: state.settings }
}

function priorityLabel(
  service: string,
  current: unknown,
  history: import('@/evidence/history').Change[],
) {
  const label = history
    .flatMap((h) => h.items)
    .find(
      (i) =>
        (i.fieldId === 'priority' || i.field?.toLowerCase() === 'priority') && i.from === service,
    )?.fromString
  if (label) return label
  if (
    current &&
    typeof current === 'object' &&
    'name' in current &&
    typeof current.name === 'string'
  )
    return current.name
  return 'Priority ' + service
}
