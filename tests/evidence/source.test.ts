import { expect, it } from 'vitest'
import { bindTime } from '@/clauses/bind'
import { passages, textPassages } from '@/clauses/parse'
import { atCreation, fieldValue } from '@/evidence/history'
import { timeline } from '@/evidence/timeline'

it('fills omitted values only when one cited clock and target directly support them', () => {
  const quote = 'Resolve at least 90% of high priority requests within 24 hours.'
  const term = { kind: 'resolution' as const, subject: 'High priority', passage: 'p1', quote }
  expect(bindTime({ ...term, question: 'Which exclusions apply?' }, quote)).toMatchObject({
    minutes: 1440,
    target: 9000,
    question: 'Which exclusions apply?',
  })
  expect(bindTime({ ...term, minutes: 60 }, quote).minutes).toBeUndefined()
  expect(bindTime({ ...term, target: 9500 }, quote).target).toBeUndefined()
  expect(bindTime({ ...term, quote: 'Resolve at least 90%' }, quote).minutes).toBeUndefined()
  const dual = 'Resolve 90% in 24 hours or 95% in 48 hours.'
  expect(bindTime({ ...term, quote: dual }, dual).minutes).toBeUndefined()
})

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
  expect(results[3]).toMatchObject({ metric: 'resolution', workHours: true, businessDays: 3 })
  expect(results[3]?.minutes).toBeUndefined()
  expect(results.slice(1).map((x) => x.state)).toEqual([
    'clarify',
    'clarify',
    'candidate',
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

it('keeps Confluence layout text and annotated exclusions and decodes named entities', () => {
  const [first, next] = passages(
    '<ac:layout><ac:layout-section><ac:layout-cell><p>Client&rsquo;s terms &ndash; first reply in two hours<ac:inline-comment-marker ac:ref="x">, except Integrations</ac:inline-comment-marker>.</p><p>Acknowledge within 15 minutes</p></ac:layout-cell></ac:layout-section></ac:layout>',
  )
  expect(first).toMatchObject({
    text: 'Client’s terms – first reply in two hours, except Integrations.',
    state: 'clarify',
  })
  expect(next).toMatchObject({ minutes: 15 })
  expect(passages('<p>Response time: two hours</p>')[0]).toMatchObject({ minutes: 120 })
  expect(() => passages('<p>&bogus;</p>')).toThrow()
})
it('keeps withdrawn wording and opaque fragments out of candidate terms', () => {
  const rows = passages(
    '<p><del>First reply within 2 hours</del></p><p><span style="text-decoration: line-through">Respond in 5 hours</span></p><p>First reply within 3 hours <ac:structured-macro /></p><p>Respond in 6 hours</p>',
  )
  expect(rows).toHaveLength(2)
  expect(rows[0]?.blocked).toBe(true)
  expect(rows[1]?.minutes).toBe(360)
})
it('distinguishes row headers and merged columns from ordinary column headings', () => {
  const rows = passages(
    '<table><tr><th rowspan="2">Core</th><td>First reply within 2 hours</td></tr><tr><td>Resolve in 6 hours</td></tr><tr><th>Data</th><td>First reply within 4 hours</td></tr><tr><td colspan="2">First reply in 20 hours</td></tr></table>',
  )
  expect(rows.map((p) => p.minutes)).toEqual([120, 360, 240, undefined])
  expect(rows[1]?.text).toContain('Core')
  expect(rows[2]?.text).not.toContain('Core')
  expect(rows[3]?.blocked).toBe(true)
})

it('reconstructs a changed Jira priority from the original field event', () => {
  expect(
    atCreation('priority', { id: '2' }, [
      { id: '7', created: '2026', items: [{ field: 'Priority', from: '1', to: '2' }] },
    ]),
  ).toBe('1')
})

it('keeps a business day distinct from a fixed 24-hour duration', () => {
  const terms = passages(
    '<p>Respond within one business day.</p><p>Respond in 1 day.</p><p>First reply in 1.5 business days.</p><p>First reply in 1 business day or 3 hours.</p>',
  )
  expect(terms[0]).toMatchObject({ state: 'candidate', businessDays: 1, workHours: true })
  expect(terms[0]).not.toHaveProperty('minutes')
  expect(terms.slice(1).map((t) => t.state)).toEqual(['clarify', 'clarify', 'clarify'])
})

it.each(['only if', 'provided   that', 'unless', 'subject to', 'except when'])(
  'holds deadlines qualified by %s for confirmation in both readers',
  (condition) => {
    const quote = 'First reply within 2 hours for 95% of cases'
    const text = quote + ', ' + condition + ' the customer has premium support.'
    const plain = textPassages(text, 'Terms')[0]
    expect(plain?.state).toBe('clarify')
    expect(plain?.minutes).toBeUndefined()
    expect(passages('<p>' + text + '</p>')[0]?.state).toBe('clarify')
    const bound = bindTime(
      { kind: 'reply', quote, minutes: 120, target: 9500, subject: 'service', passage: 'p1' },
      text,
    )
    expect(bound.question).toBeTruthy()
    expect(bound.minutes).toBeUndefined()
    expect(bound.target).toBeUndefined()
  },
)

it.each([
  'The 95% target for a first response within 2 hours no longer applies.',
  'We cannot guarantee a first response within 2 hours for 95% of requests.',
  'First response within 2 hours for 95% of requests is non-binding.',
  'The first response within 2 hours target has been superseded.',
])('refuses withdrawn or disclaimed promises even with a shortened quote: %s', (text) => {
  for (const p of [textPassages(text, 'Agreement')[0], passages('<p>' + text + '</p>')[0]]) {
    expect(p?.withdrawn).toBe(true)
    expect(p?.minutes).toBeUndefined()
    expect(p?.target).toBeUndefined()
  }
  const verified = bindTime(
    {
      kind: 'reply',
      passage: 'p1',
      subject: 'Support',
      quote: 'first response within 2 hours',
      minutes: 120,
    },
    text,
  )
  expect(verified.minutes).toBeUndefined()
})
it('carries an explicit withdrawal back to its paragraph and keeps the replacement', () => {
  const result = textPassages(
    'First reply within 2 hours.\nThis target no longer applies.\nFirst reply within 4 hours.',
    'Renewal',
  )
  expect(result.map((p) => p.minutes)).toEqual([undefined, undefined, 240])
})
it.each([
  ['ninety minutes', 90],
  ['twenty-five minutes', 25],
  ['twenty five minutes', 25],
  ['three hours', 180],
  ['seven working hours', 420],
])('grounds the spoken duration %s without asking for a number', (duration, minutes) => {
  const quote = 'We must reply within ' + duration + ' for 95% of requests.'
  expect(textPassages('First reply within ' + duration, 'Source')[0]?.minutes).toBe(minutes)
  expect(
    bindTime({ kind: 'reply', passage: 'p1', subject: 'Support', quote, minutes }, quote),
  ).toMatchObject({ minutes, target: 9500 })
})
