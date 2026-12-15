import { Temporal } from '@js-temporal/polyfill'
import { months } from '@/engine/clock'
import { calendarDays, type Day, project, type Range, version } from '@/forecast/demand'

type Fold = { month: string; through: string; actual: number; baseline: number } & (
  | { prediction: Range; method: 'last-closed' | 'simulation' }
  | { problem: string }
)
const sum = (rows: Day[]) => rows.reduce((n, d) => n + d.count, 0)
export function evaluate(counts: Map<string, number>) {
  const dates = [...counts.keys()].sort()
  const first = dates[0]?.slice(0, 7)
  const last = dates.at(-1)?.slice(0, 7)
  if (!first || !last || !/^\d{4}-\d{2}$/.test(first) || !/^\d{4}-\d{2}$/.test(last))
    throw new Error('Supply daily counts for at least eight full months.')
  const calendar = months(first, last, 600)
  if (calendar.length < 8) throw new Error('Supply daily counts for at least eight full months.')
  const series = calendar.map((month) =>
    calendarDays(month).map((day) => {
      const date = day.toString()
      const count = counts.get(date)
      if (count === undefined || !Number.isSafeInteger(count) || count < 0)
        throw new Error('Missing or invalid count for ' + date + '. Include zero days explicitly.')
      return { date, weekday: day.dayOfWeek, count }
    }),
  )
  if (series.flat().length !== dates.length) throw new Error('Invalid calendar date.')
  const folds: Fold[] = []
  for (let i = 7; i < calendar.length; i++) {
    const history = series.slice(Math.max(0, i - 25), i - 1).flat()
    const result = project(history, calendar[i - 1] as string)
    const common = {
      month: calendar[i] as string,
      through: calendar[i - 2] as string,
      actual: sum(series[i] as Day[]),
      baseline: sum(series[i - 2] as Day[]),
    }
    folds.push(
      'problem' in result
        ? { ...common, problem: result.problem }
        : {
            ...common,
            method: result.demand.repeat ? 'last-closed' : 'simulation',
            prediction: result.demand.requests,
          },
    )
  }
  let volume = 0,
    absolute = 0,
    bias = 0,
    naive = 0,
    covered = 0,
    scored = 0
  for (const row of folds) {
    if (!('prediction' in row)) continue
    const { low, median, high } = row.prediction
    scored++
    volume += row.actual
    absolute += Math.abs(median - row.actual)
    bias += median - row.actual
    naive += Math.abs(row.baseline - row.actual)
    if (row.actual >= low && row.actual <= high) covered++
  }
  const ratio = (n: number, d: number) => (d ? Number((n / d).toFixed(4)) : null)
  return {
    version,
    first,
    last,
    cases: sum(series.flat()),
    eligible: folds.length,
    scored,
    withheld: folds.length - scored,
    repeated: folds.filter((row) => 'method' in row && row.method === 'last-closed').length,
    wape: ratio(absolute, volume),
    baselineWape: ratio(naive, volume),
    meanAbsoluteError: ratio(absolute, scored),
    meanBias: ratio(bias, scored),
    covered,
    coverage: ratio(covered, scored),
    folds,
  }
}

export function dailyFile(lines: string[]) {
  const counts = new Map<string, number>()
  if (lines[0] !== 'date,count') throw new Error('Use a date,count CSV with one row per day.')
  for (const line of lines.slice(1)) {
    const [date, count] = line.split(',')
    if (!date || !/^\d{4}-\d{2}-\d{2},\d+$/.test(line) || counts.has(date))
      throw new Error('Check for invalid or duplicate daily counts.')
    counts.set(date, Number(count))
  }
  return counts
}

export function helpDesk(lines: string[]) {
  const arrivals = new Map<string, string>()
  for (const row of lines.slice(1)) {
    const [id, , , stamp] = row.split(',')
    if (!id || !stamp) throw new Error('Missing case or event time.')
    const date = Temporal.PlainDate.from(stamp.slice(0, 10).replaceAll('/', '-')).toString()
    if (date < (arrivals.get(id) ?? '9999')) arrivals.set(id, date)
  }
  const dates = [...arrivals.values()].sort()
  const monthsSeen = months(dates[0]?.slice(0, 7) ?? '', dates.at(-1)?.slice(0, 7) ?? '', 600)
  const counts = new Map(
    monthsSeen
      .slice(1, -1)
      .flatMap(calendarDays)
      .map((day) => [day.toString(), 0]),
  )
  for (const date of dates) if (counts.has(date)) counts.set(date, (counts.get(date) ?? 0) + 1)
  return counts
}
