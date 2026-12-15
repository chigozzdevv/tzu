import { Temporal } from '@js-temporal/polyfill'
import type { Calendar } from '@/engine/types'

export const weekdays = [1, 2, 3, 4, 5]
export function dailyMinutes(c: Calendar) {
  return c.end - c.start - (c.pause ? c.pause.end - c.pause.start : 0)
}
export function maximumDeadline(c?: Calendar) {
  return c ? 60 * dailyMinutes(c) : 525600
}
export function validCalendar(c: Calendar) {
  const p = c.pause
  const days = c.days ?? weekdays
  return (
    days.length > 0 &&
    days.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) &&
    new Set(days).size === days.length &&
    (!p ||
      (Number.isInteger(p.start) &&
        Number.isInteger(p.end) &&
        c.start < p.start &&
        p.start < p.end &&
        p.end < c.end))
  )
}
export function dueAt(created: number, minutes: number, zone: string, calendar?: Calendar) {
  if (!calendar) return created + minutes * 60000
  const { start, end, holidays } = calendar
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    start >= end ||
    !validCalendar(calendar) ||
    minutes > maximumDeadline(calendar)
  )
    throw Error('Use a deadline of up to 60 working days.')
  let date = Temporal.Instant.fromEpochMilliseconds(created).toZonedDateTimeISO(zone).toPlainDate()
  let left = minutes * 60000
  for (let i = 0; i < 1200; i++) {
    if (
      (calendar.days ?? weekdays).includes(date.dayOfWeek) &&
      !holidays.includes(date.toString())
    ) {
      const at = (m: number) =>
        date.toPlainDateTime().add({ minutes: m }).toZonedDateTime(zone).epochMilliseconds
      const windows = calendar.pause
        ? [
            { start, end: calendar.pause.start },
            { start: calendar.pause.end, end },
          ]
        : [calendar]
      for (const window of windows) {
        const begin = Math.max(created, at(window.start))
        const available = Math.max(0, at(window.end) - begin)
        if (left <= available) return begin + left
        left -= available
      }
    }
    date = date.add({ days: 1 })
  }
  throw Error('Check the working hours and holidays.')
}
