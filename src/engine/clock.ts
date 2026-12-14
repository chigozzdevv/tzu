import { Temporal } from '@js-temporal/polyfill'

const calendars = new Map<string, Intl.DateTimeFormat>()
export function monthAt(ms: number, zone: string) {
  let calendar = calendars.get(zone)
  if (!calendar) {
    calendar = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: '2-digit',
      timeZone: zone,
    })
    if (calendars.size >= 64) calendars.clear()
    calendars.set(zone, calendar)
  }
  return calendar.format(ms)
}
export function monthStart(month: string, zone: string, offset = 0) {
  return Temporal.PlainYearMonth.from(month)
    .add({ months: offset })
    .toPlainDate({ day: 1 })
    .toZonedDateTime(zone).epochMilliseconds
}
export function months(from: string, through: string, maximum = 24) {
  const first = Temporal.PlainYearMonth.from(from)
  const span = first.until(Temporal.PlainYearMonth.from(through), { largestUnit: 'months' }).months
  if (span < 0 || span >= maximum)
    throw new Error('Choose a window of 1 to ' + maximum + ' consecutive months.')
  return Array.from({ length: span + 1 }, (_, i) => first.add({ months: i }).toString())
}
