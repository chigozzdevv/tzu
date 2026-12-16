import { privacy } from '@forge/api'
import { kvs, WhereConditions } from '@forge/kvs'
import type { Tracking } from '@/monitor/store'
import type { Configuration, Review, Scope } from '@/shared/review'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { blobIndex, day, getBlob, keyFor, list, putBlob, ttl } from '@/storage/records'

type Person = {
  accountId: string
  updatedAt: string
  review: string
  expires: number
  rosterUntil?: number
}
const personKey = (review: string, account: string) => 'person:' + digest(account) + ':' + review
export async function registerPeople(
  review: string,
  accounts: string[],
  expires: number,
  roster = false,
) {
  for (const accountId of new Set(accounts)) {
    const key = personKey(review, accountId)
    const prior = await kvs.get<Person>(key)
    // Older associations didn't distinguish grants from evidence rosters.
    const priorRoster = prior ? (prior.rosterUntil ?? prior.expires) : 0
    const rosterUntil = Math.max(priorRoster, roster ? expires : 0)
    const end = Math.max(prior?.expires ?? 0, expires)
    if (prior && prior.expires === end && prior.rosterUntil === rosterUntil) continue
    await kvs.set(
      key,
      { accountId, review, expires: end, rosterUntil, updatedAt: new Date().toISOString() },
      { ttl: ttl(end) },
    )
  }
}
export async function revokeReader(review: string, account: string) {
  const key = personKey(review, account)
  const prior = await kvs.get<Person>(key)
  if (!prior) return
  const expires = prior.rosterUntil ?? prior.expires
  if (expires <= Date.now()) await kvs.delete(key)
  else if (expires < prior.expires) await kvs.set(key, { ...prior, expires }, { ttl: ttl(expires) })
}
function detach(scope: Scope | undefined, account: string) {
  if (!scope || !(scope.support.includes(account) || scope.bots.includes(account))) return false
  scope.support = scope.support.filter((a) => a !== account)
  scope.bots = scope.bots.filter((a) => a !== account)
  return true
}
type Scoped = {
  settings?: Configuration
  analysis?: { settings: Configuration }
  batch?: { settings: Configuration }
}
async function removeFromRosters(review: string, account: string) {
  const key = keyFor(review, 'tracking')
  const active = await kvs.get<Tracking>(key)
  if (active && active.expires > Date.now() && detach(active.scope, account)) {
    await kvs.set(key, active, { ttl: ttl(active.expires) })
    await kvs.delete(keyFor(review, 'observed'))
  }
  // Preserve measured outcomes and remove the account from reusable mappings.
  for (const kind of ['ready', 'task', 'evidence', 'batch', 'observe']) {
    const prefix = keyFor(review, kind + ':')
    const { manifests, parts } = await blobIndex(prefix)
    for (const [name, meta] of manifests) {
      if (meta.expires <= Date.now()) continue
      const value = await getBlob<Scoped>(name)
      const settings = value.settings ?? value.analysis?.settings ?? value.batch?.settings
      if (!detach(settings?.scope, account)) continue
      await putBlob(name, value, meta.expires)
      // Include superseded versions from earlier retention extensions.
      for (const part of parts.get(name) ?? []) await kvs.delete(part)
    }
  }
}
async function closeAccount(review: string, account: string) {
  await serialized(review, async () => {
    const key = keyFor(review, 'info')
    const info = await kvs.get<Review>(key)
    if (info && info.owner === account) {
      await kvs.set('erase:' + review, { id: review })
      await erase(review)
    } else if (info && info.expires > Date.now()) {
      const viewers = info.viewers.filter((v) => v !== account)
      const permissions = (info.permissions ?? []).filter((p) => p.account !== account)
      if (
        viewers.length !== info.viewers.length ||
        permissions.length !== (info.permissions?.length ?? 0)
      )
        await kvs.set(key, { ...info, viewers, permissions }, { ttl: ttl(info.expires) })
      const link = await kvs.get<Person>(personKey(review, account))
      if (link && (link.rosterUntil ?? link.expires) > Date.now())
        await removeFromRosters(review, account)
    }
    await kvs.delete(personKey(review, account))
  })
}
async function erase(review: string) {
  const key = keyFor(review, 'info')
  const info = await kvs.get<Review>(key)
  if (info) await kvs.delete(`actor:${digest(info.owner)}:${review}`)
  await kvs.delete(key)
  await kvs.delete('watch:' + review)
  const { results } = await kvs
    .query()
    .where('key', WhereConditions.beginsWith(keyFor(review, '')))
    .limit(50)
    .getMany()
  for (const row of results) await kvs.delete(row.key)
  if (!results.length) await kvs.delete('erase:' + review)
}
export async function cleanup() {
  for (const row of await list<{ id: string }>('erase:')) await erase(row.id)
  const cursor = await kvs.get<string>('privacy-progress')
  const query = kvs.query().where('key', WhereConditions.beginsWith('person:')).limit(50)
  const { results, nextCursor } = await (cursor ? query.cursor(cursor) : query).getMany<Person>()
  const accounts = new Map<string, string>()
  for (const { key, value } of results) {
    if (value.expires <= Date.now() || !(await kvs.get(keyFor(value.review, 'info')))) {
      await kvs.delete(key)
      continue
    }
    const last = await kvs.get<number>('reported:' + digest(value.accountId))
    if (!last || last + 7 * day <= Date.now()) accounts.set(value.accountId, value.updatedAt)
  }
  if (accounts.size) {
    const updates = await privacy.reportPersonalData(
      [...accounts].map(([accountId, updatedAt]) => ({ accountId, updatedAt })),
    )
    for (const { accountId, status } of updates) {
      if (status !== 'closed') continue
      for (const p of await list<Person>('person:' + digest(accountId) + ':'))
        await closeAccount(p.review, accountId)
    }
    for (const id of accounts.keys())
      await kvs.set('reported:' + digest(id), Date.now(), { ttl: { unit: 'DAYS', value: 7 } })
  }
  if (nextCursor) await kvs.set('privacy-progress', nextCursor)
  else await kvs.delete('privacy-progress')
}
