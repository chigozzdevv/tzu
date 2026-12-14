import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { kvs } from '@forge/kvs'
import { denied, expired } from '@/server/errors'
import type { Envelope } from '@/shared/invoke'
import { digest } from '@/storage/digest'
import { keyFor, ttl } from '@/storage/records'

type Check = { stamp: string; offset: number; names: Record<string, string> }
type RequestState = { deadline: number; check?: Check }
type Cursor = {
  permission?: string
  binding: string
  expires: number
  check?: Check
  part?: string
  next?: string
}
const context = new AsyncLocalStorage<RequestState>()
class Continue {
  constructor(readonly check: Check) {}
}

// A cursor is opaque, short-lived and only valid for the original caller, method
// and input. The browser cannot assert how much history it has verified.
export async function checkPages<T>(
  items: T[],
  visit: (row: T, names: Record<string, string>) => Promise<void>,
) {
  const state = context.getStore()
  const stamp = digest(items)
  const check = state?.check ?? { stamp, offset: 0, names: {} }
  if (check.stamp !== stamp) denied()
  const start = check.offset
  while (check.offset < items.length) {
    if (
      state &&
      check.offset > start &&
      (Date.now() > state.deadline || check.offset - start >= 24)
    )
      throw new Continue(check)
    const step = items.slice(check.offset, check.offset + 4)
    await Promise.all(step.map((t) => visit(t, check.names)))
    check.offset += step.length
  }
  return check.names
}

export async function transfer<T>(
  actor: string,
  name: string,
  input: object,
  cursor: unknown,
  authorize: (id: string) => Promise<unknown>,
  run: () => Promise<T>,
): Promise<Envelope<T>> {
  const review = 'review' in input && typeof input.review === 'string' ? input.review : ''
  const binding = digest({ actor, name, input })
  const key = (id: string) => keyFor(review, 'transport:' + id)
  let state: Cursor | undefined
  if (cursor !== undefined) {
    if (!review || typeof cursor !== 'string' || !/^[\da-f-]{36}$/.test(cursor)) denied()
    state = await kvs.get<Cursor>(key(cursor))
    if (!state || state.expires <= Date.now()) expired()
    if (state.binding !== binding) denied()
    if (state.part) {
      const permission = await authorize(review)
      if (state.permission !== undefined && state.permission !== digest(permission ?? null))
        denied()
      return { ok: false, code: 'part', message: '', part: state.part, cursor: state.next }
    }
  }
  const save = async (value: Partial<Cursor>, duration: number) => {
    const token = randomUUID()
    const expires = Date.now() + duration
    await kvs.set(key(token), { ...value, binding, expires }, { ttl: ttl(expires) })
    return token
  }
  try {
    const data = await context.run({ deadline: Date.now() + 12500, check: state?.check }, run)
    if (review && data) {
      const json = JSON.stringify(data)
      if (Buffer.byteLength(json) > 1500000) {
        const encoded = gzipSync(json, { level: 3 }).toString('base64')
        let next: string | undefined
        const width = 180000
        const permission = digest((await authorize(review)) ?? null)
        for (let i = Math.floor((encoded.length - 1) / width) * width; i >= width; i -= width)
          next = await save(
            { permission, part: encoded.slice(i, i + width), ...(next ? { next } : {}) },
            120000,
          )
        return { ok: false, code: 'part', message: '', part: encoded.slice(0, width), cursor: next }
      }
    }
    return { ok: true, data }
  } catch (error) {
    if (!(error instanceof Continue) || !review) throw error
    return {
      ok: false,
      code: 'continue',
      message: 'Checking access',
      cursor: await save({ check: error.check }, 60000),
    }
  }
}
