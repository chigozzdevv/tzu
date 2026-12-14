import { kvs } from '@forge/kvs'
import { type Load, teamKey } from '@/engine/team'
import type { Staffing } from '@/engine/types'
import { type Allocation, collision } from '@/forecast/allocation'
import type { Tracking } from '@/monitor/store'
import { access } from '@/server/access'
import { ReviewError } from '@/server/errors'
import type { Input } from '@/shared/invoke'
import type { Review } from '@/shared/review'
import { digest } from '@/storage/digest'
import { keyFor, list, ttl } from '@/storage/records'

type Reference = { id: string; operation: string; expires: number }
type Head = { version: number; members: Reference[] }
type Space = { pool: string; hours: number; capacity?: number; allocation?: Allocation }
type Hold = Space & { expires: number }
const index = (pool: string) => 'capacity:' + digest(teamKey(pool)) + ':'
const holdKey = (ref: Reference) => keyFor(ref.id, 'capacity:' + ref.operation)
async function headFor(prefix: string) {
  let head = (await kvs.get<Head>(prefix + 'head')) ?? { version: 0, members: [] }
  for (let n = 0; n < 50; n++) {
    const newer = await kvs.get<Head>(prefix + (head.version + 1))
    if (!newer) return head
    if (newer.version !== head.version + 1) break
    head = newer
  }
  throw new ReviewError('Refresh team commitments and retry.', 'retry')
}
async function lookup(ref: Reference, pool: string): Promise<Space | undefined> {
  if (ref.expires <= Date.now() || (await kvs.get(keyFor(ref.id, 'successor')))) return
  const state = await kvs.get<Tracking>(keyFor(ref.id, 'tracking'))
  if (state && state.expires > Date.now()) {
    const data = state.watch.terms?.staffing
    if (!data?.pool || teamKey(data.pool) !== teamKey(pool)) return
    return {
      pool: data.pool,
      hours: data.hours,
      capacity: data.capacity,
      allocation: state.watch.allocation,
    }
  }
  const held = await kvs.get<Hold>(holdKey(ref))
  if (held && held.expires > Date.now() && teamKey(held.pool) === teamKey(pool)) return held
}
async function current(pool: string, review: string) {
  const reviewInfo = await kvs.get<Review>(keyFor(review, 'info'))
  const link = reviewInfo?.link
  let replaced: string | undefined
  if (link?.kind === 'amendment') {
    const old = await kvs.get<Review>(keyFor(link.parent, 'info'))
    const state = await kvs.get<Tracking>(keyFor(link.parent, 'tracking'))
    const successor = await kvs.get<{ id: string }>(keyFor(link.parent, 'successor'))
    if (
      successor?.id !== review &&
      (successor ||
        !old ||
        old.owner !== reviewInfo?.owner ||
        !state ||
        state.watch.id !== link.watch ||
        state.expires <= Date.now())
    )
      throw new ReviewError(
        'The original terms are no longer active. Refresh this amendment.',
        'changed',
      )
    if (!successor) replaced = link.parent
  }
  const prefix = index(pool)
  const head = await headFor(prefix)
  const refs = new Map(head.members.map((m) => [m.id, m]))
  if (!head.version) {
    for (const { id } of await list<{ id: string }>('watch:')) {
      const active = await kvs.get<Tracking>(keyFor(id, 'tracking'))
      if (
        active &&
        active.expires > Date.now() &&
        teamKey(active.watch.terms?.staffing?.pool) === teamKey(pool)
      )
        refs.set(id, { id, operation: active.watch.id, expires: active.expires })
    }
  }
  const allocations: Allocation[] = []
  const limits = new Set<number>()
  let committed = 0
  const members: Reference[] = []
  const candidates = [...refs.values()]
  for (let i = 0; i < candidates.length; i += 8) {
    const batch = candidates.slice(i, i + 8)
    const rows = await Promise.all(batch.map((ref) => lookup(ref, pool)))
    rows.forEach((row, j) => {
      const ref = batch[j]
      if (!row || !ref) return
      members.push(ref)
      if (ref.id === review || ref.id === replaced) return
      if (row.allocation) allocations.push(row.allocation)
      committed += row.hours
      if (row.capacity !== undefined) limits.add(row.capacity)
    })
  }
  const load: Load = {
    pool,
    committed: Number(committed.toFixed(6)),
    ...(limits.size ? { limit: Math.min(...limits) } : {}),
    ...(limits.size > 1 ? { conflict: true } : {}),
  }
  return { prefix, head, members, load, allocations }
}
export async function capacity(actor: string, { review, pool }: Input<'capacity'>) {
  await access(review, actor, true)
  return (await current(pool, review)).load
}
export async function reserveTeam(
  review: string,
  staff: Staffing | undefined,
  activation?: { id: string; expires: number; allocation?: Allocation },
) {
  if (!staff?.pool) return
  const pool = staff.pool
  for (let i = 0; i < 12; i++) {
    const { prefix, head, members, load, allocations } = await current(pool, review)
    const own = members.find((r) => r.id === review)
    if (activation && own?.operation === activation.id) return
    if (own && activation)
      throw new ReviewError(
        'A different activation is already reserved. Refresh the contract.',
        'changed',
      )
    if (
      load.conflict ||
      (staff.capacity !== undefined && load.limit !== undefined && staff.capacity !== load.limit)
    )
      throw new ReviewError(
        'Active terms use a different team capacity. Reconcile the monthly limit before approval.',
        'changed',
      )
    const limit = load.limit ?? staff.capacity
    if (
      limit !== undefined &&
      Math.round((load.committed + staff.hours) * 1e6) > Math.round(limit * 1e6)
    )
      throw new ReviewError(
        'Shared capacity is short by ' +
          Number((load.committed + staff.hours - limit).toFixed(6)) +
          ' hours per month. Revise staffing before committing.',
        'changed',
      )
    if (!activation) return
    if (activation.allocation) {
      const slot = activation.allocation
      const gap = collision(slot, allocations)
      if (gap) {
        if (gap.conflict)
          throw new ReviewError(
            'Overlapping shifts use different team limits. Confirm the number available before activation.',
            'changed',
          )
        const when = new Date(gap.at).toLocaleString('en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: slot.zone,
        })
        throw new ReviewError(
          pool +
            ' needs ' +
            gap.short +
            ' more ' +
            (gap.short === 1 ? 'person' : 'people') +
            ' on ' +
            when +
            ' (' +
            slot.zone +
            '). Revise the shift before activation.',
          'changed',
        )
      }
    }
    const ref = { id: review, operation: activation.id, expires: activation.expires }
    const expires = Math.min(Date.now() + 300000, ref.expires)
    await kvs.set(
      holdKey(ref),
      {
        pool,
        hours: staff.hours,
        ...(activation.allocation && { allocation: activation.allocation }),
        ...(staff.capacity !== undefined ? { capacity: staff.capacity } : {}),
        expires,
      },
      { ttl: ttl(expires) },
    )
    const next = { version: head.version + 1, members: [...members, ref] }
    const keep = ttl(next.members.reduce((until, m) => Math.max(until, m.expires), ref.expires))
    const key = prefix + next.version
    try {
      await kvs.set(key, next, { keyPolicy: 'FAIL_IF_EXISTS', ttl: keep })
    } catch (e) {
      const winner = await kvs.get<Head>(key)
      if (!winner) throw e
      if (!winner.members.some((m) => m.operation === ref.operation && m.id === review)) continue
    }
    await kvs.set(prefix + 'head', next, { ttl: keep })
    return
  }
  throw new ReviewError('Capacity changed during activation. Retry the check.', 'retry')
}
