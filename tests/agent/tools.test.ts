import { expect, it } from 'vitest'
import { action, verifyAction } from '@/agent/tools'
import { current } from '@/samples/renewal'
import { schemas } from '@/server/validation'

const core = { id: '1', name: 'Core' }
const services = [core, { id: '2', name: 'Integrations' }]
const verify = (prompt: string, changes: unknown, choices = services) =>
  verifyAction({ intent: 'simulate', changes }, prompt, choices, current)

it('checks AI instructions against the user wording and the authorized service list', () => {
  const prompt = 'What if Core had 3 hours and Integrations stayed at four hours?'
  const first = { service: '1', quote: 'Core had 3 hours', minutes: 180 }
  const second = { service: '2', quote: 'Integrations stayed at four hours', minutes: 240 }
  expect(verify(prompt, [first, second])).toEqual({
    tool: 'simulate',
    view: 'summary',
    changes: [
      { service: '1', minutes: 180 },
      { service: '2', minutes: 240 },
    ],
  })
  expect(
    verify('Could we do ninety minutes?', [{ quote: 'ninety minutes', minutes: 90 }], [core])
      .changes,
  ).toEqual([{ service: '1', minutes: 90 }])
  expect(() => verify(prompt, [first])).toThrow()
  expect(() => verify(prompt, [{ ...first, service: '2' }, second])).toThrow()
  expect(() => verify('What if Core had 3 hours?', [{ ...first, minutes: 360 }])).toThrow()
  expect(() => verify('What if Core had 3 hours?', [{ ...first, service: 'Ghost' }])).toThrow()
  expect(() => verify('What if Core had 3 hours?', [{ ...first, quote: '3 hours' }])).toThrow()
  expect(() => verify('Try 3 hours', [{ minutes: 180, quote: '3 hours' }])).toThrow()
  const oneHour = { minutes: 60, quote: '1 hour', service: '1' }
  expect(() => verify('Try 1 hour', [oneHour])).toThrow()
  expect(verify('Try 1 hour', [oneHour], [core]).changes).toEqual([{ service: '1', minutes: 60 }])
  expect(() =>
    verify('Try 1 business hour', [{ ...oneHour, quote: '1 business hour' }], [core]),
  ).toThrow(/calendar/)
  const ambiguous = 'Core and Integrations get 1 hour'
  expect(() => verify(ambiguous, [{ ...oneHour, quote: ambiguous }])).toThrow()
  for (const quote of [
    'Try 0 minutes',
    'Try -3 hours',
    'Try 3 hours unless priority is high',
    'Try 3 or 4 hours',
    'Try 2h-3h',
  ]) {
    expect(() => verify(quote, [{ quote, minutes: 180 }], [core])).toThrow()
  }
})
it('rejects invented fields, identities, links and requests', () => {
  expect(schemas.open.safeParse({ review: 'bad', accountId: 'me' }).success).toBe(false)
  expect(action.safeParse({ intent: 'simulate', values: [100] }).success).toBe(false)
  expect(schemas.preview.safeParse({ page: 'https://example.net' }).success).toBe(false)
  const input = { intent: 'request', ticket: 'HELP-12' }
  expect(verifyAction(input, 'Explain help-12', services, current)).toMatchObject({
    ticket: 'HELP-12',
    view: 'timeline',
  })
  expect(() => verifyAction(input, 'Explain HELP-14', services, current)).toThrow()
  expect(() => verifyAction(input, 'Explain HELP-12 and HELP-14', services, current)).toThrow()
})
