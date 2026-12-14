import type { SourceData } from '@/shared/operations'
import { sourceData } from '@/shared/operations'

export type Call = typeof fetch
export class InputError extends Error {}
export function assert(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new InputError(reason)
}
export async function page(call: Call, url: URL, options: RequestInit) {
  const result = await call(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(30000),
  })
  assert(result.ok, 'Provider request failed (HTTP ' + result.status + '). No totals sent.')
  const rows: unknown = await result.json()
  assert(Array.isArray(rows), 'Expected a collection from the provider.')
  return { rows, headers: result.headers }
}
export function validate(summary: SourceData) {
  const result = sourceData.safeParse(summary)
  assert(result.success, 'No complete, valid totals for this period.')
  return result.data
}
export function credential(input: string | undefined, name: string) {
  assert(input && !/\s/.test(input), 'Set ' + name + ' in the runner environment.')
  return input
}
