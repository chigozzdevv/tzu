import { expect, it } from 'vitest'
import { action, interpret } from '@/agent/tools'
import { schemas } from '@/server/validation'

it('converts reviewed prompts to bounded actions', () => {
  expect(interpret('Show exclusions').view).toBe('changes')
  expect(interpret('Explain help-12')).toMatchObject({ ticket: 'HELP-12', view: 'timeline' })
  expect(interpret('Find the fastest offer').tool).toBe('optimize')
  expect(interpret('Try 3 hours').minutes).toBe(180)
  expect(interpret('Try resolution within 3 business hours for Core')).toMatchObject({
    service: 'Core',
    minutes: 180,
  })
  expect(interpret('Try first reply in 20 working minutes')).toMatchObject({ minutes: 20 })
  expect(interpret('Try 3h for Integrations')).toMatchObject({
    minutes: 180,
    service: 'Integrations',
  })
  expect(interpret('Set On Call to 90 minutes.')).toMatchObject({ minutes: 90, service: 'On Call' })
  expect(() => interpret('Try 2h unless priority is high')).toThrow()
  expect(interpret('Read the clause').tool).toBe('read_contract')
  expect(interpret('Generate a brief').tool).toBe('generate_report')
  expect(interpret('show the gaps').tool).toBe('gather_context')
  expect(() => interpret('Calculate resolution penalties')).toThrow()
  for (const prompt of [
    'Try 1.5 hours',
    'Make it 0 minutes',
    'Try 1 hour or 2 hours',
    'Try -3 hours',
  ])
    expect(() => interpret(prompt)).toThrow()
})
it('rejects invented fields, identities and links', () => {
  expect(schemas.open.safeParse({ review: 'bad', accountId: 'me' }).success).toBe(false)
  expect(action.safeParse({ tool: 'simulate', view: 'chart', values: [100] }).success).toBe(false)
  expect(schemas.preview.safeParse({ page: 'https://example.net' }).success).toBe(false)
})
