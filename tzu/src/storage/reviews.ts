import { randomUUID } from 'node:crypto'
import { kvs } from '@forge/kvs'
import { getPage } from '@/integrations/confluence/page'
import { planFor, statusFor, tracking } from '@/monitor/store'
import { registerPeople } from '@/privacy/cleanup'
import { access, checkMember, installation } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { IndexItem, Output } from '@/shared/invoke'
import type { Intake, Review, ReviewData, Source } from '@/shared/review'
import { digest } from '@/storage/digest'
import { activeRules } from '@/storage/effective'
import { createOnce, day, keyFor, list, putBlob, ttl } from '@/storage/records'

import { composeSource, reviewSource } from '@/storage/source'

export const actorKey = (actor: string) => `actor:${digest(actor)}:`
const index = (r: Review): IndexItem => ({
  id: r.id,
  page: r.page,
  version: r.version,
  created: r.created,
})

export async function welcome(actor: string) {
  const recent: Output<'welcome'>['recent'] = []
  const entries = await list<IndexItem>(actorKey(actor))
  for (const item of entries.sort((a, b) => b.created - a.created)) {
    const review = await kvs.get<Review>(keyFor(item.id, 'info'))
    if (review?.owner !== actor || review.expires <= Date.now()) continue
    try {
      const current = await reviewSource(review)
      const changed = review.digest !== current.digest || review.version !== current.version
      recent.push({
        ...(!changed ? await statusFor(item.id) : {}),
        ...item,
        title: current.title,
        changed,
      })
    } catch {
      /* No title or identifier if the source cannot be verified. */
    }
  }
  return { ...installation(), recent }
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
async function storeReview(
  actor: string,
  source: Source,
  page: string,
  documents?: Intake['documents'],
) {
  const id = randomUUID()
  const created = Date.now()
  const review: Review = {
    id,
    page,
    version: source.version,
    ...(documents ? { direct: true } : {}),
    digest: source.digest,
    owner: actor,
    viewers: [],
    created,
    expires: created + 30 * day,
  }
  if (documents) await putBlob(keyFor(id, 'source'), documents, review.expires)
  await registerPeople(id, [actor], review.expires)
  await createOnce(keyFor(id, 'info'), review, review.expires)
  await kvs.set(actorKey(actor) + id, index(review), { ttl: ttl(review.expires) })
  return { review: id, installation: installation().installation }
}
export async function open(id: string, actor: string): Promise<ReviewData> {
  const { review, source, changed } = await access(id, actor, false, true)
  const { owner, viewers: _, created: __, ...ref } = review
  const records = changed
    ? []
    : await list<{ id: string; created: number; expires: number }>(keyFor(id, 'run:'))
  return {
    source,
    ...installation(),
    review: ref,
    canEdit: owner === actor,
    ...(!changed && owner === actor
      ? { watch: (await tracking(id))?.watch, plan: await planFor(id) }
      : {}),
    changed,
    rules: !changed && owner === actor ? await activeRules(id) : [],
    runs: records
      .filter((r) => r.expires > Date.now())
      .sort((a, b) => b.created - a.created)
      .map((r) => r.id),
    reports: [],
    decisions: [],
  }
}
export async function invite(id: string, actor: string, account: string, remove: boolean) {
  const { review } = await access(id, actor, true)
  const viewers = review.viewers.filter((v) => v !== account)
  if (!remove && account !== actor) viewers.push(account)
  if (!remove) await registerPeople(id, [account], review.expires)
  if (viewers.length > 10) throw new ReviewError('A review can have up to ten invited readers.')
  await kvs.set(keyFor(id, 'info'), { ...review, viewers }, { ttl: ttl(review.expires) })
  return { saved: true }
}
export async function remove(id: string, actor: string) {
  checkMember(await kvs.get<Review>(keyFor(id, 'info')), actor, true)
  await kvs.delete(keyFor(id, 'info'))
  await kvs.delete(actorKey(actor) + id)
  await kvs.delete('watch:' + id)
  await kvs.set(`erase:${id}`, { id })
  return { removed: true }
}
