import type { Tally } from '@/engine/types'

export const inactive = (m: Tally) => !m.provisional && !m.covered && !m.scope && !m.excluded

export function evaluateMonths(monthly: Tally[]) {
  const tested = monthly.filter((m) => !inactive(m))
  const gap = tested.find((m) => m.passed === null)
  const failed = tested.find((m) => m.passed === false)
  const unresolved = !tested.length || !!gap
  return { tested, gap, failed, unresolved, meets: !unresolved && !failed }
}
