import { randomUUID } from 'node:crypto'
import { kvs, WhereConditions } from '@forge/kvs'
import { enabled } from '@/agent/model'
import { getPage } from '@/integrations/confluence/page'
import { planFor, statusFor, tracking } from '@/monitor/store'
import { registerPeople, revokeReader } from '@/privacy/cleanup'
import { reportEntries } from '@/reports/history'
import { access, checkMember, grantsFor, installation } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { IndexItem, Input, Output } from '@/shared/invoke'
import type { Intake, Link, ReaderAccess, Review, ReviewData, Source } from '@/shared/review'
import { digest } from '@/storage/digest'
import { activeRules } from '@/storage/effective'
import { serialized } from '@/storage/lock'
import {
  claim,
  day,
  getBlob,
  keyFor,
  list,
  putBlob,
  replayUntil,
  retainBlob,
  ttl,
} from '@/storage/records'
import { composeSource, reviewSource } from '@/storage/source'

export const actorKey = (actor: string) => `actor:${digest(actor)}:`
const index = (r: Review): IndexItem => ({
  id: r.id,
  page: r.page,
  version: r.version,
  created: r.created,
})

export async function welcome(actor: string, { cursor }: Input<'welcome'> = {}) {
  type Entry = Output<'welcome'>['recent'][number]
  async function entry(item: IndexItem): Promise<Entry | undefined> {
    const review = await kvs.get<Review>(keyFor(item.id, 'info'))
    if (review?.owner !== actor || review.expires <= Date.now()) return
    const replacement = await kvs.get<{ id: string }>(keyFor(item.id, 'successor'))
    if (replacement) return
    let current: Source
    try {
      current = await reviewSource(review)
    } catch {
      const state = await statusFor(item.id)
      if (!state.watch) return
      return {
        id: item.id,
        created: item.created,
        page: '',
        version: 0,
        title: 'Restricted contract',
        changed: true,
        unavailable: true,
        active: true,
        notices: state.notices.filter((n) => n.event === 'health'),
      }
    }
    const changed = review.digest !== current.digest || review.version !== current.version
    const row = {
      ...item,
      title: current.title,
      changed,
      ...(review.link && { link: review.link }),
    }
    const state = await statusFor(item.id)
    if (changed)
      return {
        ...row,
        active: !!state.watch,
        notices: state.notices.filter((n) => n.event === 'health'),
      }
    if (!state.watch && !state.latest && !state.plan) {
      // Runs saved before dashboard activity records were introduced.
      const [latest] = await visibleRuns(item.id)
      if (latest) state.latest = latest.id
    }
    return { ...row, ...state }
  }
  const recent: Entry[] = []
  const query = kvs
    .query()
    .where('key', WhereConditions.beginsWith(actorKey(actor)))
    .limit(12)
  const page = await (cursor ? query.cursor(cursor) : query).getMany<IndexItem>()
  const entries = page.results.map((row) => row.value).sort((a, b) => b.created - a.created)
  for (let i = 0; i < entries.length; i += 4) {
    const rows = await Promise.all(entries.slice(i, i + 4).map(entry))
    for (const row of rows) if (row) recent.push(row)
  }
  return { ...installation(), recent, ...(page.nextCursor && { next: page.nextCursor }) }
}
export async function create(actor: string, page: string, version: number) {
  const source = await getPage(page)
  if (source.version !== version)
    throw new ReviewError('The source has changed. Check the latest version.', 'changed')
  return storeReview(actor, source, page)
}
export async function intake(actor: string, input: Intake) {
  const page = input.page ? await getPage(input.page.id) : undefined
  if (page && page.version !== input.page?.version)
    throw new ReviewError('The Confluence page changed. Select it again.')
  const source = composeSource(input.documents, page)
  return storeReview(actor, source, page?.id ?? 'direct', input.documents)
}
export async function linkReview(actor: string, input: Input<'linkReview'>) {
  const { review, source, changed } = await access(input.review, actor, true, true)
  const state = await tracking(review.id)
  if (
    !state ||
    state.expires <= Date.now() ||
    source.version !== input.version ||
    source.digest !== input.digest
  )
    throw new ReviewError('Reopen the active terms before starting a linked review.', 'changed')
  if (input.kind === 'obligation' && (changed || input.text))
    throw new ReviewError('Review the updated contract before adding obligations.')
  if (input.kind === 'amendment' && review.page === 'direct' && !input.text)
    throw new ReviewError('Provide the revised contract wording.')
  if (input.text && review.page !== 'direct')
    throw new ReviewError('Use the published Confluence page for this agreement.')
  const documents: Intake['documents'] | undefined = input.text
    ? [{ title: source.title, text: input.text, kind: 'text' }]
    : review.direct
      ? await getBlob<Intake['documents']>(keyFor(review.id, 'source'))
      : undefined
  const updated = input.text && documents ? composeSource(documents) : source
  const link: Link = {
    agreement: review.link?.agreement ?? review.id,
    parent: review.id,
    kind: input.kind,
    watch: state.watch.id,
  }
  return storeReview(actor, updated, review.page, documents, { link, id: digest({ actor, input }) })
}
async function storeReview(
  actor: string,
  source: Source,
  page: string,
  documents?: Intake['documents'],
  linked?: { link: Link; id: string },
) {
  const id = linked?.id ?? randomUUID()
  const created = Date.now()
  const review: Review = {
    id,
    page,
    version: source.version,
    ...(linked && { link: linked.link }),
    ...(documents ? { direct: true } : {}),
    digest: source.digest,
    owner: actor,
    viewers: [],
    created,
    expires: created + 30 * day,
  }
  const prior = linked ? await kvs.get<Review>(keyFor(id, 'info')) : undefined
  if (
    prior &&
    (prior.owner !== actor || prior.expires <= created || prior.digest !== source.digest)
  )
    throw new ReviewError('Start a new linked review.')
  if (prior) return { review: id, installation: installation().installation }
  if (documents) await putBlob(keyFor(id, 'source'), documents, review.expires)
  await registerPeople(id, [actor], review.expires)
  const saved = prior ?? (await claim(keyFor(id, 'info'), review, review.expires)).value
  if (saved.owner !== actor || saved.digest !== source.digest)
    throw new ReviewError('Reopen your review.', 'changed')
  await kvs.set(actorKey(actor) + id, index(saved), { ttl: ttl(saved.expires) })
  return { review: id, installation: installation().installation }
}
async function visibleRuns(id: string) {
  const records = await list<{
    id: string
    created: number
    expires: number
    editableUntil?: number
  }>(keyFor(id, 'run:'))
  return records.filter((r) => r.expires > Date.now()).sort((a, b) => b.created - a.created)
}
// Read-only actions may resolve a review link to its only unexpired result.
// The result still goes through the usual Jira and evidence permission checks.
export async function onlyRun(id: string, actor: string) {
  const { review } = await access(id, actor)
  if (!grantsFor(review, actor).includes('evidence')) return
  const history = await visibleRuns(id)
  return history.length === 1 ? history[0]?.id : undefined
}
export async function updatedPage(actor: string, input: Input<'updatedPage'>) {
  const { review, source, changed } = await access(input.review, actor, true, true)
  if (
    !changed ||
    source.version !== input.version ||
    source.digest !== input.digest ||
    (await tracking(input.review))
  )
    throw new ReviewError('Reopen the current terms before starting a review.', 'changed')
  const documents = review.direct
    ? await getBlob<Intake['documents']>(keyFor(review.id, 'source'))
    : undefined
  return storeReview(actor, source, review.page, documents)
}
async function previousVersion(review: Review) {
  try {
    const previous = await reviewSource(review, review.version)
    return previous.version === review.version && previous.digest === review.digest
      ? previous
      : undefined
  } catch {
    return undefined
  }
}
const renewalWindow = 30 * day
export async function retain(id: string, actor: string, current: Review) {
  const expires = Date.now() + renewalWindow
  if (current.owner !== actor || current.expires + 60000 > expires) return current
  return serialized(
    id,
    async () => {
      const key = keyFor(id, 'info')
      const latest = checkMember(await kvs.get<Review>(key), actor, true)
      if (
        latest.expires + 60000 > expires ||
        (await kvs.get(keyFor(id, 'successor'))) ||
        (await tracking(id))
      )
        return latest
      const next = { ...latest, expires }
      const options = { ttl: ttl(expires) }
      if (latest.direct) await retainBlob(keyFor(id, 'source'), expires)
      await registerPeople(id, [actor, ...latest.viewers], expires)
      const plan = await planFor(id)
      if (plan) {
        await kvs.set(keyFor(id, 'plan:' + plan.revision), plan, options)
        const state = await kvs.get<{ plan?: boolean; expires: number }>(keyFor(id, 'activity'))
        if (state?.plan && state.expires > Date.now())
          await kvs.set(keyFor(id, 'activity'), { ...state, expires }, options)
      }
      await kvs.set(actorKey(actor) + id, index(next), options)
      await kvs.set(key, next, options)
      return next
    },
    actor,
  )
}
async function amendmentDefaults(link: Link, actor: string) {
  // Never pull data from a different owner, a replaced agreement or a stale link.
  try {
    await access(link.parent, actor, true, true)
    const previous = await tracking(link.parent)
    if (!previous || previous.watch.id !== link.watch) return
    const { terms, plan } = previous.watch
    return { scope: previous.scope, terms, plan }
  } catch {
    // Revoked access to the original cannot block a separate review.
    return undefined
  }
}
export async function open(id: string, actor: string, includeHistory = false): Promise<ReviewData> {
  const { review: current, source, changed } = await access(id, actor, false, true)
  const review = changed ? current : await retain(id, actor, current)
  const { owner, viewers: _, created: __, permissions: ___, link, ...ref } = review
  const successor =
    owner === actor ? await kvs.get<{ id: string }>(keyFor(id, 'successor')) : undefined
  const grants = grantsFor(review, actor)
  const history = changed || !grants.includes('evidence') ? [] : await visibleRuns(id)
  const runs = history.map((r) => r.id)
  const state = owner === actor ? await tracking(id) : undefined
  const watch = state?.watch
  const amendment =
    owner === actor && !successor && !watch && !changed && link?.kind === 'amendment'
      ? await amendmentDefaults(link, actor)
      : undefined
  return {
    source,
    ...installation(),
    ...(changed && owner === actor && review.page !== 'direct'
      ? { previous: await previousVersion(review) }
      : {}),
    review: ref,
    grants,
    ai: enabled() && owner === actor && !successor,
    canEdit: owner === actor && !successor,
    ...(owner === actor && link && { link }),
    ...(amendment && { amendment }),
    ...(!changed && state?.scope && { activeScope: state.scope }),
    ...(successor && { replacedBy: successor.id }),
    ...(changed && owner === actor && !successor && watch ? { activeSource: true } : {}),
    ...(!changed && owner === actor
      ? {
          watch,
          plan: await planFor(id),
          deliveryReports: await list<import('@/shared/review').Report>(
            keyFor(id, 'delivery-report:'),
          ),
          delivery: await kvs.get<import('@/shared/investigation').DeliveryRecord>(
            keyFor(id, 'delivery-head'),
          ),
        }
      : {}),
    changed,
    rules: !changed && owner === actor ? await activeRules(id) : [],
    runs,
    runDates: Object.fromEntries(history.map((r) => [r.id, r.created])),
    archivedRuns: history
      .filter((r) => (r.editableUntil ?? replayUntil(r.created)) <= Date.now())
      .map((r) => r.id),
    reports:
      includeHistory && !changed && owner === actor
        ? await reportEntries(id, actor, runs, successor ? undefined : watch?.id)
        : [],
    decisions: [],
  }
}
export async function invite(
  id: string,
  actor: string,
  account: string,
  remove: boolean,
  grants: ReaderAccess[] = ['contract', 'evidence'],
) {
  const { review } = await access(id, actor, true)
  const viewers = review.viewers.filter((v) => v !== account)
  const permissions = (review.permissions ?? []).filter((p) => p.account !== account)
  if (!remove && account !== actor) {
    if (
      !grants.includes('contract') ||
      (!grants.includes('evidence') && grants.some((x) => x !== 'contract'))
    )
      throw new ReviewError('Select contract and evidence access first.')
    viewers.push(account)
    permissions.push({ account, grants })
  }
  if (viewers.length > 10) throw new ReviewError('A review can have up to ten invited readers.')
  if (!remove) await registerPeople(id, [account], review.expires)
  await kvs.set(
    keyFor(id, 'info'),
    { ...review, viewers, permissions },
    { ttl: ttl(review.expires) },
  )
  if (remove && account !== review.owner) await revokeReader(id, account)
  return { saved: true }
}
export async function remove(id: string, actor: string) {
  checkMember(await kvs.get<Review>(keyFor(id, 'info')), actor, true)
  await kvs.delete(keyFor(id, 'info'))
  await kvs.delete(actorKey(actor) + id)
  await kvs.delete('watch:' + id)
  const existing = await tracking(id)
  if (existing) await kvs.delete(keyFor(id, 'capacity:' + existing.watch.id))
  await kvs.delete(keyFor(id, 'tracking'))
  await kvs.set(`erase:${id}`, { id })
  return { removed: true }
}
