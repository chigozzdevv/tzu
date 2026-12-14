import { expect, it } from 'vitest'
import { availableHours, costGap, monthlyCost, restoreCoverage, suggest } from '@/engine/options'
import { replay } from '@/engine/replay'
import { dueAt } from '@/engine/schedule'
import { current, draft, sample } from '@/samples/renewal'

it('restores lost coverage before searching for qualifying terms', () => {
  const full = restoreCoverage(draft, current)
  expect(replay(sample, full).monthly[0]?.rate).toBe(0.93)
  expect(restoreCoverage(draft, { ...current, metric: 'resolution' })).toEqual(draft)
  expect(suggest(sample, full)?.limits.map((l) => l.minutes)).toEqual([180, 240])
  expect(suggest({ ...sample, gaps: ['missing'] }, full)).toBeUndefined()
})
it('uses working minutes across closures, weekends, holidays and DST', () => {
  const shift = { start: 540, end: 1020, holidays: ['2026-03-09'] }
  expect(
    new Date(dueAt(Date.parse('2026-03-06T21:30Z'), 90, 'America/New_York', shift)).toISOString(),
  ).toBe('2026-03-10T14:00:00.000Z')
})
it('never substitutes a fast comment for resolution or unavailable data', () => {
  const tickets = sample.tickets.slice(0, 4)
  const results = replay(
    {
      ...sample,
      tickets: tickets.map((t, i) =>
        i === 0
          ? t
          : { ...t, resolved: i === 1 ? null : t.created + (i === 2 ? 120 : 140) * 60000 },
      ),
    },
    { ...draft, metric: 'resolution' },
  )
  expect(results.rows.map((v) => v.status)).toEqual(['unknown', 'missed', 'met', 'missed'])
})
it('compares like currencies and counts additional hours only in the same team', () => {
  const s = { currency: 'USD', hourly: 30, base: 12000, hours: 40, pool: 'Support', capacity: 60 }
  expect(monthlyCost(s)).toBe(13200)
  expect(costGap(s, { ...s, hours: 0 })).toBe(1200)
  expect(costGap(s, { ...s, currency: 'EUR' })).toBeNull()
  expect(
    availableHours(s, [
      { title: 'A', staff: s },
      { title: 'B', staff: { ...s, pool: 'Other' } },
    ])?.remaining,
  ).toBe(-20)
})
