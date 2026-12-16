import { kvs } from '@forge/kvs'
import { monthAt } from '@/engine/clock'
import { visibility } from '@/server/access'
import type { LiveResult, Notice, Watch } from '@/shared/portfolio'
import { digest } from '@/storage/digest'
import { claim, day, deleteBlob, getBlob, keyFor, putBlob, ttl } from '@/storage/records'

export type Health = {
  checked: number
  origin?: 'manual' | 'scheduled'
  scheduled?: number
  issue: boolean
  since?: number
  lastComplete?: number
  openFrom?: string
  missing?: boolean
  population?: string
  pending?: string // Older checks only retained unresolved request IDs.
}
export type Alert = Pick<Notice, 'event' | 'message' | 'detail'> & { key: string }
export const needsJira = (event: Notice['event']) =>
  ['risk', 'miss', 'breach', 'forecast'].includes(event)
export const healthFor = (id: string) => kvs.get<Health>(keyFor(id, 'health'))
export async function publish(
  id: string,
  watch: Watch,
  event: Alert,
  now: number,
  expires: number,
  live?: LiveResult,
) {
  const uuid = digest({ id, watch: watch.id, event: event.event, key: event.key })
  const first = await claim(keyFor(id, 'notified:' + uuid), { created: now }, expires)
  const created = first.value.created
  const end = Math.min(expires, created + 30 * day)
  const key = keyFor(id, 'notice:' + uuid)
  if (end <= Date.now() || (!first.created && (await kvs.get(key)))) return
  const { event: kind, message, detail } = event
  const proof = needsJira(kind) && live ? 'alert-checks:' + live.snapshot.id : undefined
  if (live && proof && !(await kvs.get(keyFor(id, proof))))
    await putBlob(keyFor(id, proof), live.snapshot.tickets.map(visibility), end)
  await claim(
    key,
    {
      event: kind,
      message,
      detail,
      ...(proof && { proof }),
      id: uuid,
      review: id,
      created,
      read: false,
      expires: end,
    },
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
  missing = false,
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
    if (live) health.population = await rememberPopulation(id, live, expires, previous?.population)
  } else {
    health.openFrom =
      previous?.openFrom ?? monthAt(previous?.lastComplete ?? watch.started, watch.zone)
    if (missing) health.missing = true
    if (previous?.population) health.population = previous.population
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
        key: (missing ? 'missing:' : failed ? 'access:' : 'evidence:') + since,
        message: failed ? 'Monitoring interrupted' : 'Incomplete evidence',
        detail: missing
          ? 'Previously checked requests are missing. Check Jira access and retry.'
          : failed
            ? 'Check access and the contract version. Retry the check.'
            : 'Some requests could not be verified. Check the evidence.',
      },
      now,
      expires,
    )
  }
  await kvs.set(keyFor(id, 'health'), health, { ttl: ttl(expires) })
  if (previous?.population && previous.population !== health.population)
    await deleteBlob(keyFor(id, previous.population))
  if (previous?.pending && !health.pending) await deleteBlob(keyFor(id, previous.pending))
}

type Population = Record<string, string[]>
function population(live: LiveResult) {
  const months: Population = {}
  for (const row of live.result.rows) {
    const ids = months[row.month] ?? []
    ids.push(digest(row.id))
    months[row.month] = ids
  }
  for (const ids of Object.values(months)) ids.sort()
  return months
}
async function rememberPopulation(
  id: string,
  live: LiveResult,
  expires: number,
  previous?: string,
) {
  const months = population(live)
  const key = 'population:' + digest(months)
  if (key !== previous) await putBlob(keyFor(id, key), months, expires)
  return key
}

// Migrate the last available complete snapshot before a failed check can hide it.
export async function upgradeBaseline(
  id: string,
  watch: Watch,
  expires: number,
  previous?: Health,
) {
  if (!watch.terms || previous?.population || !previous?.lastComplete) return previous
  const marker = await kvs.get<{ watch: string; expires: number }>(keyFor(id, 'observed'))
  if (marker?.watch !== watch.id || marker.expires <= Date.now()) return previous
  const live = await getBlob<LiveResult>(keyFor(id, 'live'))
  if (live.snapshot.gaps.length || live.snapshot.cutoff !== previous.lastComplete) return previous
  return { ...previous, population: await rememberPopulation(id, live, expires) }
}

export async function missingRequests(id: string, health: Health | undefined, live: LiveResult) {
  if (!health?.population && !health?.pending) return false
  const seen = population(live)
  if (health.population) {
    const prior = await getBlob<Population>(keyFor(id, health.population))
    for (const [month, ids] of Object.entries(prior)) {
      if (month < live.snapshot.from || month > live.snapshot.through) continue
      const current = new Set(seen[month])
      if (ids.some((hash) => !current.has(hash))) return true
    }
  }
  if (!health.pending) return false
  const expected = await getBlob<string[]>(keyFor(id, health.pending))
  const current = new Set(Object.values(seen).flat())
  return expected.some((hash) => !current.has(hash))
}
