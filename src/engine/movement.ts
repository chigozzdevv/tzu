import { compare } from '@/engine/replay'
import type { Run } from '@/engine/types'
export function movement(before: Run, after: Run, month: string) {
  const only = (r: Run) => ({ ...r, rows: r.rows.filter((row) => row.month === month) })
  const a = only(before),
    b = only(after)
  const changed = compare(a, b)
  const misses = a.rows.filter((r, i) => r.status === 'met' && b.rows[i]?.status === 'missed')
  return { ...changed, misses: misses.length }
}
