import { randomUUID } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { kvs, WhereConditions } from '@forge/kvs'
import { expired, ReviewError } from '@/server/errors'
import { digest } from '@/storage/digest'

export const day = 86400000
export const replayUntil = (cutoff: number) => cutoff + 7 * day
export const keyFor = (review: string, suffix: string) => `review:${review}:${suffix}`
export function ttl(expires: number) {
  if (expires <= Date.now()) expired()
  return { unit: 'SECONDS' as const, value: Math.max(1, Math.ceil((expires - Date.now()) / 1000)) }
}
export async function list<T>(prefix: string) {
  return [...(await entries<T>(prefix)).values()]
}
export async function entries<T>(prefix: string) {
  const values = new Map<string, T>()
  for await (const { key, value } of scan<T>(prefix)) values.set(key, value)
  return values
}
async function* scan<T>(prefix: string) {
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    const query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(50)
    const page = await (cursor ? query.cursor(cursor) : query).getMany<T>()
    yield* page.results
    cursor = page.nextCursor
    if (cursor && seen.has(cursor))
      throw new ReviewError('Incomplete storage query. Retry the request.', 'retry')
    if (cursor) seen.add(cursor)
  } while (cursor)
}

type Manifest = { gzip?: boolean; version: string; parts: number; hash: string; expires: number }
// Retain only manifests and part keys while paging through large evidence collections.
export async function blobIndex(prefix: string) {
  const manifests = new Map<string, Manifest>()
  const parts = new Map<string, string[]>()
  for await (const { key, value } of scan<Manifest | string>(prefix)) {
    if (typeof value !== 'string') manifests.set(key, value)
    else {
      const parent = key.slice(0, key.lastIndexOf(':', key.lastIndexOf(':') - 1))
      const keys = parts.get(parent) ?? []
      keys.push(key)
      parts.set(parent, keys)
    }
  }
  return { manifests, parts }
}
export async function putBlob(key: string, value: unknown, expires: number) {
  const raw = Buffer.from(JSON.stringify(value))
  const gzip = raw.length > 64000
  const data = gzip ? gzipSync(raw, { level: 3 }) : raw
  const version = randomUUID()
  const parts = Math.ceil(data.length / 160000)
  await batches(parts, (i) =>
    kvs.set(
      `${key}:${version}:${i}`,
      data.subarray(i * 160000, (i + 1) * 160000).toString('base64'),
      { ttl: ttl(expires) },
    ),
  )
  const manifest = { gzip, version, parts, hash: digest(value), expires }
  await kvs.set(key, manifest, { ttl: ttl(expires) })
}
async function batches(count: number, operation: (index: number) => Promise<unknown>) {
  for (let i = 0; i < count; i += 5)
    await Promise.all(Array.from({ length: Math.min(5, count - i) }, (_, j) => operation(i + j)))
}
// Only retire immutable blobs after the last pointer has been switched.
export async function deleteBlob(key: string) {
  const manifest = await kvs.get<Manifest>(key)
  if (!manifest) return
  await batches(manifest.parts, (i) => kvs.delete(key + ':' + manifest.version + ':' + i))
  await kvs.delete(key)
}
export async function retainBlob(key: string, expires: number) {
  const manifest = await kvs.get<Manifest>(key)
  if (!manifest || manifest.expires <= Date.now()) expired()
  if (manifest.expires >= expires) return
  await batches(manifest.parts, async (i) => {
    const name = key + ':' + manifest.version + ':' + i
    const part = await kvs.get<string>(name)
    if (!part) expired()
    await kvs.set(name, part, { ttl: ttl(expires) })
  })
  await kvs.set(key, { ...manifest, expires }, { ttl: ttl(expires) })
}
export async function getBlob<T>(key: string): Promise<T> {
  const manifest = await kvs.get<Manifest>(key)
  if (!manifest || manifest.expires <= Date.now()) expired()
  const data: Buffer[] = []
  await batches(manifest.parts, async (i) => {
    const chunk = await kvs.get<string>(`${key}:${manifest.version}:${i}`)
    if (!chunk) expired()
    data[i] = Buffer.from(chunk, 'base64')
  })
  const bytes = Buffer.concat(data)
  const result = JSON.parse((manifest.gzip ? gunzipSync(bytes) : bytes).toString()) as T
  if (digest(result) !== manifest.hash)
    throw new ReviewError('The evidence is incomplete. Collect it again.')
  return result
}
// A lost response can look like a failed write.
export async function claim<T>(key: string, value: T, expires: number) {
  try {
    await kvs.set(key, value, { ttl: ttl(expires), keyPolicy: 'FAIL_IF_EXISTS' })
    return { created: true, value }
  } catch (error) {
    const current = await kvs.get<T>(key)
    if (current === undefined) throw error
    return { created: false, value: current }
  }
}

export async function createOnce<T>(key: string, value: T, expires: number) {
  if (!(await claim(key, value, expires)).created)
    throw new ReviewError('This revision already exists. Reopen the review.', 'changed')
}
