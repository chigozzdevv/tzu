import { expect, it } from 'vitest'
import { passages } from '@/clauses/parse'
import { atCreation, fieldValue } from '@/evidence/history'
import { timeline } from '@/evidence/timeline'

it('retains a heading, field names and passage location', () => {
  const rows = passages(
    '<h1>Support</h1><table><tr><th>Plan</th><th>First reply</th><th>Goal</th></tr><tr><td>Core</td><td>2 hours</td><td>95%</td></tr></table>',
  )
  expect(rows[0]).toMatchObject({
    state: 'candidate',
    minutes: 120,
    target: 9500,
    location: 'Support / Row 2',
  })
})
it('flags missing terms and ignores embedded content', () => {
  const result = passages(
    '<p>First response within 4 hours.</p><p>First reply in 3 business hours.</p><p>First response in 2 or 3 hours unless agreed.</p><ac:structured-macro><p>Respond within 3 hours.</p></ac:structured-macro>',
  )
  expect(result.map((r) => r.state)).toEqual(['candidate', 'candidate', 'clarify', 'unsupported'])
  expect(result[1]).toMatchObject({ workHours: true, minutes: 180 })
  expect(() => passages('<!DOCTYPE page><p>Test</p>')).toThrow()
  expect(() => passages('a'.repeat(524289))).toThrow()
})
it('identifies resolution separately and asks for clarification on mixed or ambiguous commitments', () => {
  const results = passages(
    '<p>Each month 99% of requests must be resolved within 6 working hours.</p><p>First response and resolution in 4 hours.</p><p>Resolve in 2 or 4 hours.</p><p>Resolution in 3 business days.</p><p>Resolve within 1.5 business hours.</p>',
  )
  expect(results[0]).toMatchObject({
    state: 'candidate',
    metric: 'resolution',
    minutes: 360,
    target: 9900,
    workHours: true,
  })
  expect(results.slice(1).map((x) => x.state)).toEqual([
    'clarify',
    'clarify',
    'unsupported',
    'clarify',
  ])
})
it('uses historical identifiers and refuses inconsistent history', () => {
  const changes = [
    { id: '4', created: '2026', items: [{ fieldId: 'type', from: 'before', to: 'after' }] },
  ]
  expect(atCreation('type', { id: 'after' }, changes)).toBe('before')
  expect(atCreation('type', { id: 'unrelated' }, changes)).toBeNull()
  expect(fieldValue([{ id: '1' }, { id: '2' }])).toBeNull()
})
it('orders and deduplicates events, honours cutoff and roster', () => {
  const input = ['me', 'bot', 'lead', 'customer', 'other', 'lead'].map((actor, i) => ({
    id: String(i),
    created: { epochMillis: i },
    public: i > 0,
    author: { accountId: actor },
  }))
  const result = timeline(
    [...input.reverse(), ...input],
    { support: ['lead', 'bot'], bots: ['bot'] },
    'customer',
    4,
  )
  expect(result.events.map((e) => e.kind)).toEqual([
    'internal',
    'automation',
    'support',
    'customer',
    'unknown',
  ])
})
