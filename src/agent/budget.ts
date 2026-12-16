import { getAppContext } from '@forge/api'
import { kvs } from '@forge/kvs'
import type { Usage } from '@forge/llm'

export class Unavailable extends Error {}
export const model = 'claude-sonnet-5-5'
export const maxOutput = 1600
export const maxBytes = 28000

// Amounts are in millionths of a dollar.
// Forge KVS is scoped to one installation. Keep the ledger across releases
// and review deletions. Neither ledger has an expiry or a calendar reset.
const development = { prefix: 'ai:dev:budget:', limit: 10_000_000 }
const production = { prefix: 'ai:prod:budget:', limit: 2_000_000 }
function configuredBudget() {
  const mode = process.env.TZU_AI
  if (mode === 'development' && getAppContext().environmentType === 'DEVELOPMENT')
    return development
  if (mode === 'production' && getAppContext().environmentType === 'PRODUCTION') return production
}
export function enabled() {
  return configuredBudget() !== undefined
}

const inputRate = 2
const outputRate = 10
const reserveCost = (maxBytes + 14000) * inputRate + maxOutput * outputRate
type Balance = { revision: number; used: number; pending: number[] }

async function previous(prefix: string): Promise<Balance> {
  const saved = await kvs.get<Balance>(prefix + 'head')
  if (saved) return saved
  if (prefix !== development.prefix) return { revision: 0, used: 0, pending: [] }
  // Legacy calls reserved 2.5 cents without token counts.
  let n = (await kvs.get<number>(prefix + 'recent')) ?? 0
  while (n < 40 && (await kvs.get(prefix + n))) n++
  return { revision: 0, used: n * 25_000, pending: [] }
}

// The head can lag behind the last committed revision.
async function update(prefix: string, change: (balance: Balance) => Balance | undefined) {
  let balance = await previous(prefix)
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
    await kvs.set(prefix + 'head', next)
    return next.revision
  }
  throw new Unavailable('AI is busy. Retry shortly.')
}
export async function reserve() {
  const budget = configuredBudget()
  if (!budget) throw new Unavailable('AI is off for this workspace.')
  const { prefix, limit } = budget
  const id = await update(prefix, ({ revision, used, pending }) => {
    if (!Number.isSafeInteger(used) || used < 0 || used + reserveCost > limit) return undefined
    return { revision: revision + 1, used: used + reserveCost, pending: [...pending, revision + 1] }
  })
  if (!id)
    throw new Unavailable('The AI budget for this installation has no room for another call.')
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
    await update(prefix, ({ revision, used, pending }) =>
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
