import { randomUUID } from 'node:crypto'
import { type AsyncEvent, Queue } from '@forge/events'
import { kvs } from '@forge/kvs'
import { replay } from '@/engine/replay'
import { collectOne } from '@/evidence/collect'
import { asOwner } from '@/integrations/identity'
import { search, verifyIssues } from '@/integrations/jira/search'
import { evaluate, todayAt } from '@/monitor/rules'
import { tracking } from '@/monitor/store'
import { access } from '@/server/access'
import { denied, ReviewError } from '@/server/errors'
import type { LiveResult } from '@/shared/portfolio'
import type { Review, Scope } from '@/shared/review'
import { digest } from '@/storage/digest'
import { claim, day, keyFor, list, putBlob, ttl } from '@/storage/records'

type Job = { id: string }
const enqueue = async (id: string) =>
  new Queue<Job>({ key: 'monitor' }).push({
    body: { id },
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
async function observe(scope: Scope, now: number, started: number) {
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
  const matching = await search(settings, now, true)
  const issues = matching.filter((i) => Date.parse(i.fields.created) >= started)
  if (!issues.length) return
  const tickets = []
  for (let i = 0; i < issues.length; i += 3) {
    const group = await Promise.all(
      issues.slice(i, i + 3).map((issue) => collectOne(issue, { settings, cutoff: now })),
    )
    for (const item of group) if (item) tickets.push(item)
  }
  if (!tickets.length) return
  const verified = await verifyIssues(issues.map((i) => i.id))
  if (issues.some((i) => verified.get(i.id) !== i.fields.updated)) denied()
  return { id: randomUUID(), zone, from, through, cutoff: now, tickets, gaps: [] }
}
export async function checkContract(id: string) {
  const [review, state] = await Promise.all([kvs.get<Review>(keyFor(id, 'info')), tracking(id)])
  const now = Date.now()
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
        const snapshot = await observe(scope, now, watch.started)
        if (snapshot) live = { snapshot, result: replay(snapshot, watch.terms) }
      }
      await access(id, review.owner, true)
    } catch {
      issue = true
    }
    if (!(await valid())) return
    if (live && !issue) {
      const end = Math.min(expires, now + day)
      await putBlob(keyFor(id, 'live'), live, end)
      await kvs.set(keyFor(id, 'observed'), { watch: watch.id, expires: end }, { ttl: ttl(end) })
    } else await kvs.delete(keyFor(id, 'observed'))
    const facts = evaluate(watch, now, issue ? undefined : live)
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
  await checkContract(event.body.id)
}
