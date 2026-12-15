import { expect, it } from 'vitest'
import { evaluate } from '@/monitor/rules'
import { readExpenses, variance } from '@/shared/expenses'
import { defaultPolicy, type LiveResult, type Watch } from '@/shared/portfolio'

it('rejects missing amounts, duplicate periods and malformed payroll data before saving', () => {
  const header = 'month,currency,hours,cost,reference\n'
  const line = '2027-02,USD,30,9900.25,"Bank, confirmed"'
  const cost = readExpenses(header + line)[0]
  if (!cost) throw Error('Missing row')
  expect(cost.reference).toBe('Bank, confirmed')
  expect(variance({ hours: 40, hourly: 30, currency: 'USD' }, cost)).toBeUndefined()
  expect(variance({ base: 9000, hours: 40, hourly: 30, currency: 'USD' }, cost)).toEqual({
    estimate: 10200,
    cost: -299.75,
    hours: -10,
  })
  expect(variance({ base: 9000, hours: 40, hourly: 30, currency: 'CAD' }, cost)).toBeUndefined()
  for (const bad of [
    line + '\n' + line,
    line.replace('30,', ','),
    line.replace('USD', ''),
    line.replace('9900.25', '-50'),
  ])
    expect(() => readExpenses(header + bad)).toThrow()
})
it('raises forecast alerts only for opted-in verified deviations', () => {
  const watch = {
    id: 'one',
    zone: 'UTC',
    started: 0,
    until: '2027-04-01',
    terms: { target: 9500, limits: [], label: 'Plan' },
    policy: defaultPolicy(true),
  } satisfies Watch
  const live = {
    forecast: {
      previous: { month: '2027-01', actual: 40, volume: { low: 20, median: 30, high: 37 } },
    },
    result: { monthly: [], rows: [] },
  } as unknown as LiveResult
  expect(evaluate(watch, 0, live)).toMatchObject([{ event: 'forecast', key: '2027-01' }])
  expect(evaluate({ ...watch, policy: { ...watch.policy, rules: ['risk'] } }, 0, live)).toEqual([])
})
