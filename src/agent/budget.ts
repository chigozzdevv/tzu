import { kvs } from '@forge/kvs'
import type { Usage } from '@forge/llm'

export class Unavailable extends Error {}
export const model = 'claude-sonnet-5-5'
export const maxOutput = 1600
export const maxBytes = 28000

// Amounts are in millionths of a dollar.
const limit = 10_000_000
const inputRate = 2
const outputRate = 10
const reserveCost = (maxBytes + 14000) * inputRate + maxOutput * outputRate
const prefix = 'ai:dev:budget:'
const head = prefix + 'head'
type Balance = { revision: number; used: number; pending: number[] }

async function previous(): Promise<Balance> {
  const saved = await kvs.get<Balance>(head)
  if (saved) return saved
  // Legacy calls reserved 2.5 cents without token counts.
  let n = (await kvs.get<number>(prefix + 'recent')) ?? 0
  while (n < 40 && (await kvs.get(prefix + n))) n++
  return { revision: 0, used: n * 25_000, pending: [] }
}

// The head can lag behind the last committed revision.
async function update(change: (balance: Balance) => Balance | undefined) {
  let balance = await previous()
  for (let i = 0; i < 16; i++) {
    const next = change(balance)
    if (!next) {
      const latest = await kvs.get<Balance>(prefix + 'entry:' + (balance.revision + 1))
      if (!latest) return
      balance = latest
      continue
    }
    const key = prefix + 'entry:' + next.revision
    try {
      await kvs.set(key, next, { keyPolicy: 'FAIL_IF_EXISTS' })
    } catch (error) {
      const winner = await kvs.get<Balance>(key)
      if (!winner || winner.revision !== next.revision) throw error
      balance = winner
      continue
    }
    await kvs.set(head, next)
    return next.revision
  }
  throw new Unavailable('AI is busy. Retry shortly.')
}
export async function reserve() {
  const id = await update(({ revision, used, pending }) => {
    if (!Number.isSafeInteger(used) || used < 0 || used + reserveCost > limit) return undefined
    return { revision: revision + 1, used: used + reserveCost, pending: [...pending, revision + 1] }
  })
  if (!id) throw new Unavailable('The development AI budget has no room for another call.')
  return async (usage?: Usage) => {
    const input = usage?.input_tokens
    const output = usage?.output_tokens
    if (
      input === undefined ||
      output === undefined ||
      !Number.isSafeInteger(input) ||
      !Number.isSafeInteger(output) ||
      input < 1 ||
      output < 0
    )
      return
    const actual = input * inputRate + output * outputRate
    if (!Number.isSafeInteger(actual)) return
    await update(({ revision, used, pending }) =>
      pending.includes(id)
        ? {
            revision: revision + 1,
            used: used - reserveCost + actual,
            pending: pending.filter((n) => n !== id),
          }
        : undefined,
    )
  }
}
