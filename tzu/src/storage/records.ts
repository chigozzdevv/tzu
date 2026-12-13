import { randomUUID } from 'node:crypto'
import { kvs, WhereConditions } from '@forge/kvs'
import { expired, ReviewError } from '@/server/errors'
import { digest } from '@/storage/digest'

export const day = 86400000
export const keyFor = (review: string, suffix: string) => `review:${review}:${suffix}`
export function ttl(expires: number) {
  if (expires <= Date.now()) expired()
  return { unit: 'SECONDS' as const, value: Math.max(1, Math.ceil((expires - Date.now()) / 1000)) }
}
export async function list<T>(prefix: string) {
  const values = new Map<string, T>()
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    const query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(50)
    const page = await (cursor ? query.cursor(cursor) : query).getMany<T>()
    for (const { key, value } of page.results) values.set(key, value)
    cursor = page.nextCursor
    if (cursor && seen.has(cursor))
      throw new ReviewError('Incomplete storage query. Retry the request.', 'retry')
    if (cursor) seen.add(cursor)
  } while (cursor)
  return [...values.values()]
}

type Manifest = { version: string; parts: number; hash: string; expires: number }
export async function putBlob(key: string, value: unknown, expires: number) {
  const data = Buffer.from(JSON.stringify(value))
  if (data.length > 3000000)
    throw new ReviewError('This snapshot is too large. Narrow the request window.')
  const version = randomUUID()
  let parts = 0
  for (let i = 0; i < data.length; i += 90000) {
    await kvs.set(`${key}:${version}:${parts++}`, data.subarray(i, i + 90000).toString('base64'), {
      ttl: ttl(expires),
    })
  }
  const manifest = { version, parts, hash: digest(value), expires }
  await kvs.set(key, manifest, { ttl: ttl(expires) })
}
export async function getBlob<T>(key: string): Promise<T> {
  const manifest = await kvs.get<Manifest>(key)
  if (!manifest || manifest.expires <= Date.now()) expired()
  const data: Buffer[] = []
  for (let i = 0; i < manifest.parts; i++) {
    const chunk = await kvs.get<string>(`${key}:${manifest.version}:${i}`)
    if (!chunk) expired()
    data.push(Buffer.from(chunk, 'base64'))
  }
  const result = JSON.parse(Buffer.concat(data).toString()) as T
  if (digest(result) !== manifest.hash)
    throw new ReviewError('The evidence is incomplete. Collect it again.')
  return result
}
// Direct reads resolve a losing conditional write, including a retry after a lost response.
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
