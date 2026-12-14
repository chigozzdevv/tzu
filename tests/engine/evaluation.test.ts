import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { arrivals } from '@/cli/event-log'
import { months } from '@/engine/clock'
import { calendarDays } from '@/forecast/demand'
import { dailyFile, evaluate, helpDesk } from '@/forecast/evaluation'

const data = () =>
  new Map(
    months('2024-01', '2024-09')
      .flatMap(calendarDays)
      .map((day) => [day.toString(), 3]),
  )
it('withholds partial data and rejects repeated rows', () => {
  const source = data()
  source.delete('2024-02-29')
  expect(() => evaluate(source)).toThrow('2024-02-29')
  expect(() => dailyFile(['date,count', '2024-01-01,0', '2024-01-01,1'])).toThrow('duplicate')
})
it('skips both the open month and the target during fitting and benchmark selection', () => {
  const source = data()
  const before = evaluate(source)
  source.set('2024-07-02', 10003)
  source.set('2024-08-12', 103)
  const after = evaluate(source)
  expect(before).toMatchObject({ eligible: 2, scored: 2, wape: 0, coverage: 1 })
  expect(after.folds[0]).toMatchObject({
    through: '2024-06',
    month: '2024-08',
    actual: 193,
    baseline: 90,
    prediction: { median: 93 },
  })
  expect(after).toMatchObject({
    withheld: 1,
    meanAbsoluteError: 100,
    meanBias: -100,
    coverage: 0,
    wape: 0.5181,
    baselineWape: 0.5337,
  })
})
it('reports missing performance metrics when every forecast is withheld', () => {
  expect(evaluate(new Map([...data().keys()].map((d) => [d, 0])))).toMatchObject({
    scored: 0,
    withheld: 2,
    wape: null,
    coverage: null,
  })
})
it('uses only the first event per case in complete interior months', () => {
  const counts = helpDesk([
    'header',
    'A,,,2020/01/22',
    'B,,,2020/02/18',
    'B,,,2020/02/10',
    'C,,,2020/03/02',
  ])
  expect(counts.size).toBe(29)
  expect(counts.get('2020-02-10')).toBe(1)
  expect(counts.get('2020-02-18')).toBe(0)
})

it('withholds the model if simple repetition was more accurate at the same lead time', () => {
  const counts = data()
  for (const date of counts.keys()) {
    if (date.endsWith('-01')) {
      const days = calendarDays(date.slice(0, 7)).length
      counts.set(date, 3 + 100 - 3 * days)
    }
  }
  const result = evaluate(counts)
  expect(result.folds[0]).toMatchObject({ problem: expect.stringContaining('Repeating') })
})

it('takes one local arrival per trace even when events arrive out of order', async () => {
  const file = gzipSync(
    '<log><trace><event><date key="time:timestamp" value="2016-03-04T09:00:00Z"/></event><event><date key="time:timestamp" value="2016-02-29T23:15:00Z"/></event></trace></log>',
  )
  const log = { zone: 'Europe/Amsterdam', from: '2016-03', through: '2016-03', cases: 1 }
  const days = await arrivals(file, log)
  expect(days.get('2016-03-01')).toBe(1)
  expect(days.get('2016-03-04')).toBe(0)
  await expect(arrivals(file, { ...log, cases: 2 })).rejects.toThrow('Incomplete')
})
