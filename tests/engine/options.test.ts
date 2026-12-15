import { expect, it } from 'vitest'
import { availableHours, costGap, monthlyCost, restoreCoverage, suggest } from '@/engine/options'
import { replay } from '@/engine/replay'
import { dueAt } from '@/engine/schedule'
import { sameTerms } from '@/review/summary'
import { current, draft, sample } from '@/samples/renewal'

it('restores lost coverage before searching for qualifying terms', () => {
  const full = restoreCoverage(draft, current)
  expect(replay(sample, full).monthly[0]?.rate).toBe(0.93)
  expect(restoreCoverage(draft, { ...current, metric: 'resolution' })).toEqual(draft)
  expect(suggest(sample, full)?.limits.map((l) => l.minutes)).toEqual([180, 240])
  expect(suggest({ ...sample, gaps: ['missing'] }, full)).toBeUndefined()
})
it('preserves complete evidence when a later deadline could make a late request uncertain', () => {
  const tickets = sample.tickets.slice(88, 91).map((t, i) => ({
    ...t,
    service: 'Core',
    events:
      i < 2 ? t.events : [{ id: 'unknown', kind: 'unknown' as const, at: t.created + 135 * 60000 }],
  }))
  const terms = { label: 'Trial', target: 6600, limits: [{ service: 'Core', minutes: 120 }] }
  expect(suggest({ ...sample, tickets }, terms)).toBeUndefined()
  expect(
    suggest(
      {
        ...sample,
        tickets: tickets.map((t) => ({
          ...t,
          events: t.events.filter((e) => e.kind !== 'unknown'),
        })),
      },
      terms,
    )?.limits[0]?.minutes,
  ).toBe(180)
})
it('chooses a feasible deadline from a large multi-service history without changing coverage', () => {
  const services = Array.from({ length: 50 }, (_, i) => 'Desk ' + i)
  const tickets = Array.from({ length: 20 }, (_, group) =>
    sample.tickets.map((ticket, i) => ({
      ...ticket,
      id: group + '-' + i,
      service: services[i % 50] ?? 'Desk 0',
    })),
  ).flat()
  const terms = {
    label: 'Proposal',
    target: 8850,
    limits: services.map((service) => ({ service, minutes: 120 })),
  }
  const improved = suggest({ ...sample, tickets }, terms)
  expect(improved?.limits.filter((l) => l.minutes !== 120)).toEqual([
    { service: 'Desk 38', minutes: 180 },
  ])
  expect(improved && replay({ ...sample, tickets }, improved).monthly[0]).toMatchObject({
    covered: 2000,
    passed: true,
  })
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

it('combines service deadlines while preserving coverage and clearing stale pricing', () => {
  const tickets = sample.tickets.slice(0, 2).map((row, i) => ({
    ...row,
    service: i ? 'Integrations' : 'Core',
    events: [{ id: 'r', kind: 'support' as const, at: row.created + 90 * 60000 }],
  }))
  const proposal = {
    ...current,
    limits: tickets.map((t) => ({ service: t.service, minutes: 60 })),
    staffing: { currency: 'USD', base: 1, hourly: 2, hours: 3 },
  }
  const snapshot = { ...sample, tickets }
  const best = suggest(snapshot, proposal)
  expect(best?.limits.map((l) => l.minutes)).toEqual([90, 90])
  expect(best?.staffing).toBeUndefined()
  expect(best && replay(snapshot, best).monthly[0]).toMatchObject({ covered: 2, passed: true })
})

it('compares recorded calendars regardless of key or holiday order', () => {
  const a = { ...draft, calendar: { start: 9, end: 17, holidays: ['2026-10-02', '2026-11-11'] } }
  const b = { ...draft, calendar: { end: 17, start: 9, holidays: ['2026-11-11', '2026-10-02'] } }
  expect(sameTerms(a, b)).toBe(true)
  b.calendar.end = 16
  expect(sameTerms(a, b)).toBe(false)
})

it('compares additional coverage without treating an unknown payroll as zero', () => {
  const proposal = { hourly: 30, hours: 40, currency: 'USD' }
  const counter = { ...proposal, hours: 8 }
  expect(monthlyCost(proposal)).toBeUndefined()
  expect(monthlyCost({ ...proposal, base: 0 })).toBe(1200)
  expect(costGap(counter, proposal)).toBe(-960)
  expect(costGap(counter, { ...proposal, base: 0 })).toBeNull()
  expect(costGap({ ...counter, currency: 'GBP' }, proposal)).toBeNull()
})
