import { randomUUID } from 'node:crypto'
import { kvs } from '@forge/kvs'
import { checkMember } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { Review } from '@/shared/review'
import { claim, keyFor } from '@/storage/records'
export async function serialized<T>(
  id: string,
  work: () => Promise<T>,
  actor?: string,
): Promise<T> {
  if (actor) checkMember(await kvs.get<Review>(keyFor(id, 'info')), actor, true)
  const key = keyFor(id, 'write-lock')
  const token = randomUUID()
  for (const wait of [0, 40, 80, 160, 320]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
    const expires = Date.now() + 120000
    if (!(await claim(key, { token }, expires)).created) continue
    try {
      return await work()
    } finally {
      if (Date.now() < expires - 5000 && (await kvs.get<{ token: string }>(key))?.token === token)
        await kvs.delete(key)
    }
  }
  throw new ReviewError('Someone is updating this agreement. Refresh and retry.', 'retry')
}
