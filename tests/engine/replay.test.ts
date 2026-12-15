import { describe, expect, it } from 'vitest'
import { monthAt, monthStart } from '@/engine/clock'
import { firstReply } from '@/engine/first-reply'
import { optimize } from '@/engine/optimize'
import { compare, replay, score } from '@/engine/replay'
import { dueAt as clockDeadline } from '@/engine/schedule'
import type { Ticket, Verdict } from '@/engine/types'
import { recommendation } from '@/review/summary'
import { counter, current, draft, retained, sample, terms } from '@/samples/renewal'

function ticketAt(i: number) {
  const ticket = sample.tickets[i]
  if (!ticket) throw Error('Missing fixture')
  return ticket
}
const original = ticketAt(0)
const at = (ms: number): Ticket => ({
  ...original,
  events: [...original.events.slice(0, 3), { id: '4', at: original.created + ms, kind: 'support' }],
})
const run = (ticket: Ticket, cutoff = sample.cutoff) =>
  firstReply(ticket, terms('Test', 15, 60), cutoff, sample.zone)

describe('First verified reply', () => {
  it('ignores bots, customer comments and internal notes', () => {
    const ticket = at(19 * 60000)
    expect(run(ticket)).toMatchObject({ status: 'missed', elapsed: 19 * 60000 })
    expect(firstReply(ticket, terms('Test', 20, 60), sample.cutoff, sample.zone).status).toBe('met')
  })
  it('includes equality to the millisecond', () => {
    expect(run(at(900000)).status).toBe('met')
    expect(run(at(900001)).status).toBe('missed')
  })
  it('distinguishes unanswered, uncertain, and still open requests', () => {
    const ticket = { ...original, events: [] }
    expect(run(ticket).status).toBe('missed')
    expect(run({ ...ticket, complete: false }).status).toBe('unknown')
    expect(run(at(920000), original.created + 900000).status).toBe('pending')
    expect(run(at(920000), original.created + 910000).reply).toBeUndefined()
  })
  it('respects ambiguous authors if they could change the verdict', () => {
    const unknown = { at: original.created + 5000, id: '?', kind: 'unknown' as const }
    expect(run({ ...original, events: [unknown, ...original.events] }).status).toBe('unknown')
    expect(run({ ...original, events: [unknown, ...at(800000).events] }).status).toBe('met')
  })
  it('distinguishes unknown coverage from an explicit exclusion', () => {
    expect(run({ ...original, service: null }).status).toBe('scope')
    expect(run({ ...original, service: 'Additional service' })).toMatchObject({
      status: 'scope',
      reason: 'These terms have no rule for this service.',
    })
    expect(run({ ...original, uncertainCustomer: true }).status).toBe('scope')
    expect(firstReply(ticketAt(91), draft, sample.cutoff, sample.zone).status).toBe('excluded')
  })
})
describe('Renewal', () => {
  it.each([
    [current, 100, 95, 5, true],
    [draft, 90, 88, 2, true],
    [retained, 100, 93, 7, false],
    [counter, 100, 95, 5, true],
  ] as const)('scores $0.label', (rule, covered, met, missed, passed) => {
    expect(replay(sample, rule).monthly[0]).toMatchObject({
      covered,
      met,
      missed,
      passed,
      excluded: 100 - covered,
    })
  })
  it('explains the denominator change', () => {
    const diff = compare(replay(sample, current), replay(sample, draft))
    expect(diff.common).toEqual({ count: 90, before: 90, after: 88 })
    expect(diff.left).toHaveLength(10)
    expect(diff.changed).toHaveLength(12)
  })
  it('orders deterministically and rejects duplicates and empty coverage', () => {
    expect(replay({ ...sample, tickets: sample.tickets.slice().reverse() }, draft)).toEqual(
      replay(sample, draft),
    )
    expect(() => replay({ ...sample, tickets: [original, original] }, draft)).toThrow()
    expect(() => replay(sample, { ...draft, limits: draft.limits.slice(1) })).toThrow()
  })
  it('finds the shortest qualifying option with no margin and a fallback', () => {
    const result = optimize(sample, retained, 'Core', [240, 120, 180], 100)
    expect(result.best).toMatchObject({ minutes: 180, margin: 0 })
    expect(result.alternative?.minutes).toBe(240)
    expect(optimize(sample, retained, 'Core', [120]).best).toBeNull()
  })
  it('refuses incomplete or open months, even with 100% measured', () => {
    expect(optimize({ ...sample, gaps: ['Missing page'] }, retained, 'Core', [300]).best).toBeNull()
    expect(
      optimize({ ...sample, cutoff: Date.UTC(2026, 10, 30) }, retained, 'Core', [300]).best,
    ).toBeNull()
  })
  it('rejects a candidate that passes across months but fails one', () => {
    const december = { ...original, created: Date.UTC(2026, 11, 2), id: 'd', events: [] }
    const both = {
      ...sample,
      tickets: [...sample.tickets.slice(0, 40), december],
      through: '2026-12',
      cutoff: Date.UTC(2027, 0, 2),
    }
    const result = optimize(both, retained, 'Core', [120])
    expect(result.best).toBeNull()
    expect(result.tested[0]?.violations).toEqual(['2026-12'])
    const lead = recommendation(both, replay(both, retained), undefined, '2026-11')
    expect(lead.title).toBe('Hold off on signing')
    expect(lead.detail).toContain('December 2026')
  })
  it('never promotes a rounded percentage', () => {
    const many = Array.from(
      { length: 2500 },
      (_, i) => ({ status: i < 2374 ? 'met' : 'missed' }) as Verdict,
    )
    expect(score(many, '2026-11', 9500, false, false).passed).toBe(false)
    expect(score([], '2026-11', 9500, false, false)).toMatchObject({
      rate: null,
      passed: null,
      lower: null,
    })
  })
  it('uses the customer month and elapsed time over a DST change', () => {
    expect(monthAt(Date.UTC(2026, 9, 31, 23, 15), 'Africa/Lagos')).toBe('2026-11')
    expect(
      monthStart('2026-03', 'America/New_York', 1) - monthStart('2026-03', 'America/New_York'),
    ).toBe(743 * 3600000)
  })
})

it('observes alternate workweeks, split shifts and holidays', () => {
  const clock = {
    days: [6, 7],
    start: 540,
    end: 1020,
    pause: { start: 720, end: 780 },
    holidays: ['2026-12-20'],
  }
  expect(
    new Date(clockDeadline(Date.parse('2026-12-19T11:30Z'), 90, 'UTC', clock)).toISOString(),
  ).toBe('2026-12-19T14:00:00.000Z')
  expect(
    new Date(clockDeadline(Date.parse('2026-12-19T16:30Z'), 90, 'UTC', clock)).toISOString(),
  ).toBe('2026-12-26T10:00:00.000Z')
})
