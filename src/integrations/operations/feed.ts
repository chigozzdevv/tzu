import { createPublicKey, randomUUID, verify } from 'node:crypto'
import { type WebTriggerRequest, webTrigger } from '@forge/api'
import { kvs } from '@forge/kvs'
import { utcDay } from '@/engine/delivery'
import { access } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import {
  delivery,
  envelope,
  type Feed,
  pairing,
  type Receipt,
  type RepositoryReceipt,
} from '@/shared/operations'
import type { Review } from '@/shared/review'
import { digest } from '@/storage/digest'
import { serialized } from '@/storage/lock'
import { day, keyFor, ttl } from '@/storage/records'

type Connection = {
  owner: string
  id: string
  key: string
  team: string
  receipts: Receipt[]
  repository?: RepositoryReceipt
}
const location = (review: string) => keyFor(review, 'operations')
const publicPart = (x: string) =>
  createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' })
const load = async (review: string, owner: string) => {
  const current = await kvs.get<Connection>(location(review))
  return current?.owner === owner ? current : undefined
}
export async function evidenceFeed(review: string, actor: string) {
  await access(review, actor, true)
  const item = await load(review, actor)
  if (!item) return
  return {
    connection: item.id,
    team: item.team,
    repository: item.repository,
    receipts: item.receipts.filter((r) => Date.now() - r.issued < 30 * day),
  }
}
async function view(review: string, item: Connection): Promise<Feed> {
  const config = pairing.parse({
    review,
    connection: item.id,
    publicKey: item.key,
    endpoint: await webTrigger.getUrl('operations-feed'),
  })
  return {
    connection: item.id,
    team: item.team,
    pairing: Buffer.from(JSON.stringify(config)).toString('base64url'),
    ...(item.repository &&
      Date.now() - item.repository.issued < 30 * day && { repository: item.repository }),
    receipts: item.receipts.filter((r) => Date.now() - r.issued < 30 * day),
  }
}
export async function readFeed(actor: string, { review }: Input<'readFeed'>) {
  await access(review, actor, true)
  const current = await load(review, actor)
  return current ? view(review, current) : null
}
export async function changeFeed(
  actor: string,
  { review, previous, connect }: Input<'changeFeed'>,
) {
  const { review: record } = await access(review, actor, true)
  const current = await load(review, actor)
  if ((current?.id ?? null) !== previous)
    throw new ReviewError('Connection changed. Refresh and try again.', 'changed')
  if (!connect) {
    await kvs.delete(location(review))
    return null
  }
  if (
    Buffer.from(connect.publicKey, 'base64url').toString('base64url') !== connect.publicKey ||
    Buffer.from(connect.publicKey, 'base64url').every((x) => x === 0)
  )
    throw new ReviewError('Check the public key.')
  publicPart(connect.publicKey)
  const next = {
    id: randomUUID(),
    owner: actor,
    key: connect.publicKey,
    team: connect.team,
    receipts: [],
  }
  const result = await view(review, next)
  await kvs.set(location(review), next, { ttl: ttl(record.expires) })
  return result
}
const denied = { outputKey: 'rejected' }
const ok = { outputKey: 'accepted' }
export async function ingest({ method, body }: Pick<WebTriggerRequest, 'method' | 'body'>) {
  if (method !== 'POST' || typeof body !== 'string' || body.length > 3072) return denied
  let validated = false
  try {
    const { payload, signature } = envelope.parse(JSON.parse(body))
    const { review, connection, issued, data } = delivery.parse(JSON.parse(payload))
    if (Math.abs(Date.now() - issued) > 300000) return denied
    if (data.source === 'bitbucket' && data.through !== utcDay(issued)) return denied
    validated = true
    const current = await kvs.get<Connection>(location(review))
    if (
      !current ||
      current.id !== connection ||
      !verify(
        null,
        Buffer.from(payload),
        publicPart(current.key),
        Buffer.from(signature, 'base64url'),
      )
    )
      return denied
    return await serialized(review, async () => {
      const info = await kvs.get<Review>(keyFor(review, 'info'))
      if (
        !info ||
        info.expires <= Date.now() ||
        info.owner !== current.owner ||
        (await kvs.get(keyFor(review, 'successor')))
      )
        return denied
      const latest = await load(review, current.owner)
      if (!latest || latest.id !== connection || Math.abs(Date.now() - issued) > 300000)
        return denied
      if (data.source === 'bitbucket') {
        const previous = latest.repository
        if (previous && previous.issued >= issued)
          return previous.issued === issued && digest(previous.data) === digest(data) ? ok : denied
        await kvs.set(
          location(review),
          { ...latest, repository: { issued, data } },
          { ttl: ttl(info.expires) },
        )
        return ok
      }
      const last = latest.receipts.find((r) => r.data.source === data.source)
      if (last && last.issued >= issued)
        return last.issued === issued && digest(last.data) === digest(data) ? ok : denied
      const receipts = [
        { issued, data },
        ...latest.receipts.filter(
          (r) => r.data.source !== data.source && Date.now() - r.issued < 30 * day,
        ),
      ]
      await kvs.set(location(review), { ...latest, receipts }, { ttl: ttl(info.expires) })
      return ok
    })
  } catch {
    return validated ? { outputKey: 'retry' } : denied
  }
}
