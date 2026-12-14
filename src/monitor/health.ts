import { kvs } from '@forge/kvs'
import { monthAt } from '@/engine/clock'
import type { LiveResult, Notice, Watch } from '@/shared/portfolio'
import { digest } from '@/storage/digest'
import { claim, day, getBlob, keyFor, putBlob, ttl } from '@/storage/records'

export type Health = {
  checked: number
  origin?: 'manual' | 'scheduled'
  scheduled?: number
  issue: boolean
  since?: number
  lastComplete?: number
  openFrom?: string
  pending?: string
}
export type Alert = Pick<Notice, 'event' | 'message' | 'detail'> & { key: string }
export const healthFor = (id: string) => kvs.get<Health>(keyFor(id, 'health'))
export async function publish(
  id: string,
  watch: Watch,
  event: Alert,
  now: number,
  expires: number,
) {
  const uuid = digest({ id, watch: watch.id, event: event.event, key: event.key })
  const first = await claim(keyFor(id, 'notified:' + uuid), { created: now }, expires)
  const created = first.value.created
  const end = Math.min(expires, created + 30 * day)
  if (end <= Date.now()) return
  await claim(
    keyFor(id, 'notice:' + uuid),
    { ...event, id: uuid, review: id, created, read: false, expires: end },
    end,
  )
}
export async function recordCheck(
  id: string,
  watch: Watch,
  expires: number,
  now: number,
  previous: Health | undefined,
  live: LiveResult | undefined,
  failed: boolean,
  origin?: Health['origin'],
) {
  const unresolved = live?.result.monthly.filter((m) => m.scope || m.unknown || m.pending)
  const gaps = !!live?.snapshot.gaps.length
  const unknown = !!unresolved?.some((m) => m.scope || m.unknown)
  const issue = failed || gaps || unknown
  const since = previous?.since ?? now
  const scheduled = origin === 'scheduled' ? now : previous?.scheduled
  const health: Health = {
    checked: now,
    issue,
    ...(origin && { origin }),
    ...(scheduled && { scheduled }),
  }
  if (!failed && !gaps) {
    health.lastComplete = now
    const earliest = live?.result.rows.find(
      (r) =>
        r.status === 'unknown' ||
        r.status === 'pending' ||
        r.status === 'scope' ||
        (r.status === 'missed' && r.deadline && r.deadline >= now - 30 * day),
    )
    if (earliest) health.openFrom = earliest.month
    if (unresolved?.length && live) {
      const ids = live.result.rows
        .filter((r) => r.status === 'pending' || r.status === 'unknown' || r.status === 'scope')
        .map((r) => digest(r.id))
      if (ids.length) {
        health.pending = 'pending:' + watch.id + ':' + digest(ids.sort())
        if (health.pending !== previous?.pending)
          await putBlob(keyFor(id, health.pending), ids, expires)
      }
    }
  } else {
    health.openFrom =
      previous?.openFrom ?? monthAt(previous?.lastComplete ?? watch.started, watch.zone)
    if (previous?.pending) health.pending = previous.pending
    if (previous?.lastComplete) health.lastComplete = previous.lastComplete
  }
  if (issue) {
    health.since = since
    await publish(
      id,
      watch,
      {
        event: 'health',
        key: (failed ? 'access:' : 'evidence:') + since,
        message: failed ? 'Monitoring interrupted' : 'Incomplete evidence',
        detail: failed
          ? 'Check access and the contract version. Retry the check.'
          : 'Some requests could not be verified. Check the evidence.',
      },
      now,
      expires,
    )
  }
  await kvs.set(keyFor(id, 'health'), health, { ttl: ttl(expires) })
}

export async function missingPending(
  id: string,
  health: Health | undefined,
  tickets: { id: string }[],
) {
  if (!health?.pending) return false
  const expected = await getBlob<string[]>(keyFor(id, health.pending))
  const seen = new Set(tickets.map((t) => digest(t.id)))
  return expected.some((hash) => !seen.has(hash))
}
