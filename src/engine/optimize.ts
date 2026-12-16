import { evaluateMonths } from '@/engine/evaluation'
import { replay } from '@/engine/replay'
import type { Snapshot, Terms } from '@/engine/types'

export function standardDeadlines(cap: number) {
  return [
    15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 480, 720, 1440, 2880, 4320, 10080, 20160,
    43200,
  ].filter((minutes) => minutes <= cap)
}

export function changeLimit(terms: Terms, service: string, minutes: number | null): Terms {
  const { staffing: _, ...basis } = terms
  return {
    ...basis,
    limits: terms.limits.map((l) => (l.service === service ? { service, minutes } : l)),
  }
}
export function optimize(
  snapshot: Snapshot,
  base: Terms,
  service: string,
  times: number[],
  minimum = 1,
) {
  if (
    !base.limits.some((l) => l.service === service && l.minutes !== null) ||
    !Number.isInteger(minimum) ||
    minimum < 1 ||
    times.length === 0 ||
    times.length > 20
  )
    throw new Error('Select a covered service, minimum volume and up to 20 deadlines.')
  const tested = [...new Set(times)]
    .sort((a, b) => a - b)
    .map((minutes) => {
      const terms = changeLimit(base, service, minutes)
      const { monthly } = replay(snapshot, terms)
      const { tested } = evaluateMonths(monthly)
      const included = tested.length ? tested : monthly
      const worst = included.reduce((a, b) => ((b.rate ?? -1) < (a.rate ?? -1) ? b : a))
      const violations = included
        .filter((m) => m.passed !== true || m.covered < minimum)
        .map((m) => m.month)
      return {
        minutes,
        terms,
        violations,
        worst: worst.month,
        margin: worst.rate === null ? null : worst.rate * 100 - base.target / 100,
      }
    })
  const candidates = tested.filter((c) => !c.violations.length)
  return { tested, best: candidates[0] ?? null, alternative: candidates[1] ?? null }
}
