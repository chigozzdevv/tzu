import { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import { SaxesParser } from 'saxes'
import { months } from '@/engine/clock'
import { calendarDays } from '@/forecast/demand'

type Log = { zone: string; from: string; through: string; cases: number }
export const archives: Record<string, Log | undefined> = {
  '6ec2136c607648608655802486df97a866f351668751b7ecbca51e1f8715d522': {
    zone: 'Europe/Brussels',
    from: '2010-04',
    through: '2012-04',
    cases: 7554,
  },
  '183c5e5189282779c811c78c33ff936351b3dd201165d612211fc220936f8249': {
    zone: 'Europe/Amsterdam',
    from: '2016-01',
    through: '2016-12',
    cases: 31509,
  },
}
export async function arrivals(file: Buffer, log: Log) {
  const days = new Map(
    months(log.from, log.through, 600)
      .flatMap(calendarDays)
      .map((day) => [day.toString(), 0]),
  )
  const local = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: log.zone })
  const parser = new SaxesParser()
  let first: number | undefined,
    total = 0
  parser.on('opentag', ({ name, attributes }) => {
    if (name === 'trace') first = Infinity
    if (first === undefined || name !== 'date' || attributes.key !== 'time:timestamp') return
    first = Math.min(first, Date.parse(attributes.value ?? ''))
  })
  parser.on('closetag', ({ name }) => {
    if (name !== 'trace') return
    if (first === undefined || !Number.isFinite(first)) throw Error('Missing case start.')
    total++
    const day = local.format(first)
    if (days.has(day)) days.set(day, (days.get(day) ?? 0) + 1)
    first = undefined
  })
  const stream = Readable.from([file]).pipe(createGunzip()).setEncoding('utf8')
  for await (const chunk of stream) parser.write(chunk)
  parser.close()
  if (total !== log.cases) throw Error('Incomplete event log.')
  return days
}
