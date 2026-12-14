import { randomUUID } from 'node:crypto'
import { type AsyncEvent, Queue } from '@forge/events'
import { kvs } from '@forge/kvs'
import { investigate } from '@/agent/analysis'
import { replay } from '@/engine/replay'
import { advanceBatch, type Batch, begin } from '@/evidence/collect'
import { asOwner } from '@/integrations/identity'
import { evaluate, todayAt } from '@/monitor/rules'
import { tracking } from '@/monitor/store'
import { access } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { LiveResult } from '@/shared/portfolio'
import type { Review, Scope } from '@/shared/review'
import { digest } from '@/storage/digest'
import { claim, day, getBlob, keyFor, list, putBlob, ttl } from '@/storage/records'

type Job = { id: string; cursor?: string }
const enqueue = async (id: string, cursor?: string) =>
  new Queue<Job>({ key: 'monitor' }).push({
    body: cursor ? { id, cursor } : { id },
    concurrency: { key: 'watch-' + id, limit: 1 },
  })
export async function schedule() {
  for (const { id } of await list<Job>('watch:')) {
    const state = await tracking(id)
    if (!state || state.expires <= Date.now()) {
      await kvs.delete('watch:' + id)
      continue
    }
    if (state.watch.policy.enabled) await enqueue(id)
  }
}
export async function refresh(actor: string, { review }: { review: string }) {
  await access(review, actor, true)
  const state = await tracking(review)
  if (!state?.watch.policy.enabled) throw new ReviewError('Enable alerts to check active terms.')
  await enqueue(review)
  return { queued: true }
}
function observation(scope: Scope, now: number, started: number) {
  const { zone } = scope
  const month = todayAt(now, zone).with({ day: 1 })
  const through = month.toString().slice(0, 7)
  const from = (
    started >= month.toZonedDateTime(zone).epochMilliseconds ? month : month.subtract({ months: 1 })
  )
    .toString()
    .slice(0, 7)
  const settings = {
    scope: { ...scope, from, through },
    passage: 'manual',
    assumption: 'Active terms',
  }
  return settings
}
export async function checkContract(id: string, cursor?: string) {
  const [review, state] = await Promise.all([kvs.get<Review>(keyFor(id, 'info')), tracking(id)])
  let now = Date.now()
  if (!review || !state?.watch.policy.enabled || state.expires <= now || review.expires <= now)
    return
  const { watch, scope, expires } = state
  const valid = async () => {
    const current = await tracking(id)
    return (
      current &&
      current.expires > Date.now() &&
      current.watch.id === watch.id &&
      digest(current.watch.policy) === digest(watch.policy) &&
      !!(await kvs.get(keyFor(id, 'info')))
    )
  }
  await asOwner(review.owner, async () => {
    let live: LiveResult | undefined
    let issue = false
    try {
      await access(id, review.owner, true)
      if (scope && watch.terms) {
        const binding = digest({ watch, scope })
        const pending = cursor
          ? await getBlob<{ batch: Batch; binding: string }>(keyFor(id, 'observe:' + cursor))
          : undefined
        if (pending && pending.binding !== binding) return
        const batch =
          pending?.batch ?? begin(id, review.owner, observation(scope, now, watch.started), now)
        if (batch.actor !== review.owner || batch.review !== id) return
        const latest = await kvs.get<{ checked: number }>(keyFor(id, 'health'))
        if (cursor && latest && latest.checked >= batch.cutoff) return
        if (!(await advanceBatch(batch, Date.now() + 450000, 180, watch.started))) {
          if (await valid()) {
            const next = randomUUID()
            await putBlob(
              keyFor(id, 'observe:' + next),
              { batch, binding },
              Math.min(expires, Date.now() + 3600000),
            )
            await enqueue(id, next)
          }
          return
        }
        now = batch.cutoff
        const { from, through, zone } = batch.settings.scope
        if (batch.tickets.length) {
          const snapshot = {
            id: randomUUID(),
            zone,
            from,
            through,
            cutoff: now,
            tickets: batch.tickets,
            gaps: [],
          }
          live = { snapshot, result: replay(snapshot, watch.terms) }
        }
      }
      await access(id, review.owner, true)
    } catch {
      issue = true
    }
    if (!(await valid())) return
    if (live && !issue) {
      const end = Math.min(expires, now + day)
      const notices = evaluate(watch, now, live)
      if (notices.some((n) => ['risk', 'breach', 'miss'].includes(n.event))) {
        const investigation = await investigate(id, live, end)
        if (investigation) live.investigation = investigation
      }
      if (!(await valid())) return
      await putBlob(keyFor(id, 'live'), live, end)
      await kvs.set(keyFor(id, 'observed'), { watch: watch.id, expires: end }, { ttl: ttl(end) })
    } else await kvs.delete(keyFor(id, 'observed'))
    const facts = issue ? [] : evaluate(watch, now, live)
    for (const event of facts) {
      const uuid = digest({ id, watch: watch.id, event: event.event, key: event.key })
      const end = Math.min(expires, now + 30 * day)
      await claim(
        keyFor(id, 'notice:' + uuid),
        { ...event, id: uuid, review: id, created: now, read: false, expires: end },
        end,
      )
    }
    if (await valid())
      await kvs.set(keyFor(id, 'health'), { checked: now, issue }, { ttl: ttl(expires) })
  })
}
export async function monitor(event: AsyncEvent<Job>) {
  await checkContract(event.body.id, event.body.cursor)
}
