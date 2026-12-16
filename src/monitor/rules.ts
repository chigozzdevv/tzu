import { Temporal } from '@js-temporal/polyfill'
import type { Journal, LiveResult, Notice, PlanRecord, Watch } from '@/shared/portfolio'
import { dateLabel } from '@/shared/portfolio'

export const todayAt = (now: number, zone: string) =>
  Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).toPlainDate()
export const keepUntil = (date: string, zone: string) =>
  Temporal.PlainDate.from(date).add({ days: 1 }).toZonedDateTime(zone).epochMilliseconds
export function scheduleProblem(record: PlanRecord, started: number, until: string) {
  const { plan, choice } = record
  const first = Temporal.PlainDate.from((choice === 'revise' ? plan.offer : plan.proposal).due)
  const start = todayAt(started, plan.zone)
  if (plan.kind === 'delivery') {
    if (plan.months !== 1 || Temporal.PlainDate.compare(first, start) < 0)
      return 'Choose a delivery date of today or later in the terms.'
    if (first.toString() > until)
      return 'Keep terms active through delivery on ' + dateLabel(first.toString()) + '.'
  } else {
    const offset = Math.max(0, (start.year - first.year) * 12 + start.month - first.month)
    const next =
      offset + Number(Temporal.PlainDate.compare(first.add({ months: offset }), start) < 0)
    if (next >= plan.months) return 'The lease has no remaining payments. Check the terms.'
    const due = first.add({ months: next }).toString()
    if (due > until) return 'Keep terms active through the next payment on ' + dateLabel(due) + '.'
  }
}
export function coverageLabel(record: PlanRecord, started: number, until: string) {
  const plan = record.plan
  const dates = datesFor({ plan: record, started, zone: plan.zone, until })
  const first = dates[0]?.date
  const last = dates.at(-1)?.date
  if (!first || !last) return
  const excluded = plan.dates.length + plan.months - dates.length
  if (!excluded && dates.length === 1) return
  const range = first === last ? dateLabel(first) : dateLabel(first) + ' – ' + dateLabel(last)
  return (
    'Tracking ' +
    range +
    (excluded
      ? ' · ' +
        excluded +
        (excluded === 1 ? ' date outside this period' : ' dates outside this period')
      : '')
  )
}
export function datesFor(watch: Pick<Watch, 'plan' | 'started' | 'zone' | 'until'>) {
  if (!watch.plan) return []
  const { plan, choice } = watch.plan
  const start = todayAt(watch.started, watch.zone).toString()
  const first = Temporal.PlainDate.from((choice === 'revise' ? plan.offer : plan.proposal).due)
  const lease = plan.kind === 'lease'
  const dates = plan.dates.map((d, i) => ({
    ...d,
    item: 'date-' + i,
    event: 'due' as 'due' | 'payment',
  }))
  for (let i = 0; i < plan.months; i++) {
    const date = first.add({ months: i }).toString()
    if (date > watch.until) break
    dates.push({
      date,
      item: 'term-' + i,
      event: lease ? 'payment' : 'due',
      name: lease ? 'Lease payment' : 'Delivery milestone',
    })
  }
  return dates
    .filter((d) => d.date >= start && d.date <= watch.until)
    .sort((a, b) => a.date.localeCompare(b.date))
}
export function evaluate(watch: Watch, now: number, live?: LiveResult, journal?: Journal) {
  const notes: (Pick<Notice, 'event' | 'message' | 'detail'> & { key: string })[] = []
  const { policy } = watch
  if (!policy.enabled) return notes
  const today = todayAt(now, watch.zone)
  function due(
    event: 'renewal' | 'due' | 'payment',
    name: string,
    date: string,
    key = name + '-' + date,
  ) {
    const days = today.until(Temporal.PlainDate.from(date)).days
    if (days < 0 || days > policy.lead || !policy.rules.includes(event)) return
    notes.push({
      event,
      key,
      message: name,
      detail:
        (days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : 'Due in ' + days + ' days') +
        ' · ' +
        dateLabel(date),
    })
  }
  if (policy.renewal) due('renewal', 'Renewal approaching', policy.renewal)
  if (watch.plan) {
    const done = new Set(journal?.records.flatMap((r) => ('item' in r ? [r.item] : [])))
    let upcoming = false
    for (const item of datesFor(watch)) {
      if (done.has(item.item) || !policy.rules.includes(item.event)) continue
      const days = today.until(Temporal.PlainDate.from(item.date)).days
      if (days < 0) {
        if (days >= -30)
          notes.push({
            event: 'overdue',
            key: item.item,
            message: item.name + ' · confirmation overdue',
            detail: 'Due ' + dateLabel(item.date) + ' · completion unverified',
          })
        continue
      }
      if (item.item.startsWith('term-')) {
        if (upcoming) continue
        upcoming = true
      }
      due(item.event, item.name, item.date, item.item)
    }
  }
  if (!live || !watch.terms) return notes
  const previous = live.forecast?.previous
  if (previous && policy.rules.includes('forecast')) {
    const { month, actual, volume, rate, selected } = previous
    const outside = actual < volume.low || actual > volume.high
    const service =
      selected && rate !== undefined && (rate < selected.rate.low || rate > selected.rate.high)
    if (outside || service)
      notes.push({
        event: 'forecast',
        key: month,
        message: 'Outside the forecast range',
        detail:
          month +
          ' · ' +
          (outside
            ? actual + ' requests, expected ' + volume.low + '–' + volume.high
            : 'On-time rate outside the staffing projection'),
      })
  }
  const { result } = live
  for (const m of result.monthly) {
    const detail = m.month + ' · ' + m.met + ' on time, ' + m.missed + ' missed'
    if (m.passed === false && policy.rules.includes('breach'))
      notes.push({ event: 'breach', key: m.month, message: 'Monthly target missed', detail })
    const n = m.met + m.missed
    if (
      m.open &&
      m.missed > 0 &&
      !m.scope &&
      !m.unknown &&
      !live.snapshot.gaps.length &&
      m.met * 10000 < (n + 1) * watch.terms.target &&
      policy.rules.includes('risk')
    )
      notes.push({ event: 'risk', key: m.month, message: 'Monthly target at risk', detail })
  }
  const late = result.rows.filter(
    (r) =>
      r.status === 'missed' && r.deadline && r.deadline >= now - 7 * 86400000 && r.deadline <= now,
  )
  if (late.length >= 3 && policy.rules.includes('miss'))
    notes.push({
      event: 'miss',
      key: late.at(-1)?.id ?? '',
      message: 'Repeated delays',
      detail: late.length + ' missed deadlines in seven days',
    })
  return notes
}
