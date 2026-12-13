import type { APIResponse } from '@forge/api'
import { denied, ReviewError } from '@/server/errors'

export async function read(fetch: () => Promise<APIResponse>): Promise<unknown> {
  const start = Date.now()
  for (let n = 0; n < 4; n++) {
    const result = await fetch()
    if (result.ok) return result.json()
    if (result.status === 401)
      throw new ReviewError('Reconnect your Atlassian account.', 'forbidden')
    if (result.status === 403 || result.status === 404) denied()
    if (result.status !== 429 && result.status < 500)
      throw new ReviewError(
        'Atlassian could not read this source. Check the mapping and permissions.',
      )
    const delay =
      Math.max(Number(result.headers.get('Retry-After') || 0) * 1000, 250 * 2 ** n) +
      Math.random() * 180
    if (!Number.isFinite(delay) || Date.now() - start + delay > 4500 || n === 3) break
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
  throw new ReviewError('Atlassian is busy. Wait before resuming the review.', 'retry')
}

export async function pages<T>(
  get: (offset: number) => Promise<{ items: T[]; last: boolean }>,
  max = 50,
) {
  const rows: T[] = []
  const seen = new Set<string>()
  for (let n = 0; n < max; n++) {
    const page = await get(rows.length)
    const key = JSON.stringify(page.items)
    if (seen.has(key) || (!page.items.length && !page.last)) break
    seen.add(key)
    rows.push(...page.items)
    if (page.last) return rows
  }
  throw new ReviewError('Incomplete history. Check pagination and retry the import.')
}
