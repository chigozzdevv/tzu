import { Temporal } from '@js-temporal/polyfill'
import type { Calendar } from '@/engine/types'

// Wall-clock shifts use the contract's time zone, including changes in UTC offset.
export function dueAt(created: number, minutes: number, zone: string, calendar?: Calendar) {
  if (!calendar) return created + minutes * 60000
  const { start, end, holidays } = calendar
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > 1440 ||
    start >= end ||
    minutes > 60 * (end - start)
  )
    throw Error('Use a deadline of up to 60 working days.')
  let date = Temporal.Instant.fromEpochMilliseconds(created).toZonedDateTimeISO(zone).toPlainDate()
  let left = minutes * 60000
  for (let i = 0; i < 240; i++) {
    if (date.dayOfWeek <= 5 && !holidays.includes(date.toString())) {
      const at = (m: number) =>
        date.toPlainDateTime().add({ minutes: m }).toZonedDateTime(zone).epochMilliseconds
      const begin = Math.max(created, at(start))
      const available = Math.max(0, at(end) - begin)
      if (left <= available) return begin + left
      left -= available
    }
    date = date.add({ days: 1 })
  }
  throw Error('Check the working hours and holidays.')
}
