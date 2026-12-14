import { privacy } from '@forge/api'
import { kvs, WhereConditions } from '@forge/kvs'
import type { Review } from '@/shared/review'
import { digest } from '@/storage/digest'
import { day, keyFor, list, ttl } from '@/storage/records'

type Person = { accountId: string; updatedAt: string; review: string; expires: number }
export async function registerPeople(review: string, accounts: string[], expires: number) {
  for (const accountId of new Set(accounts)) {
    const key = `person:${digest(accountId)}:${review}`
    const prior = await kvs.get<Person>(key)
    if (prior && prior.expires >= expires) continue
    await kvs.set(
      key,
      { accountId, review, expires, updatedAt: new Date().toISOString() },
      { ttl: ttl(expires) },
    )
  }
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
      for (const p of await list<Person>('person:' + digest(accountId) + ':')) {
        await kvs.set('erase:' + p.review, { id: p.review })
        await erase(p.review)
      }
    }
    for (const id of accounts.keys())
      await kvs.set('reported:' + digest(id), Date.now(), { ttl: { unit: 'DAYS', value: 7 } })
  }
  if (nextCursor) await kvs.set('privacy-progress', nextCursor)
  else await kvs.delete('privacy-progress')
}
