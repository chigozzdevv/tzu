import { Temporal } from '@js-temporal/polyfill'
import type { LiveResult, Notice, Watch } from '@/shared/portfolio'
import { dateLabel } from '@/shared/portfolio'

export const todayAt = (now: number, zone: string) =>
  Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).toPlainDate()
export const keepUntil = (date: string, zone: string) =>
  Temporal.PlainDate.from(date).add({ days: 1 }).toZonedDateTime(zone).epochMilliseconds
export function evaluate(watch: Watch, now: number, live?: LiveResult) {
  const notes: (Pick<Notice, 'event' | 'message' | 'detail'> & { key: string })[] = []
  const { policy } = watch
  if (!policy.enabled) return notes
  const today = todayAt(now, watch.zone)
  function due(event: 'renewal' | 'due' | 'payment', name: string, date: string) {
    const days = today.until(Temporal.PlainDate.from(date)).days
    if (days < 0 || days > policy.lead || !policy.rules.includes(event)) return
    notes.push({
      event,
      key: name + '-' + date,
      message: name,
      detail:
        (days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : 'Due in ' + days + ' days') +
        ' · ' +
        dateLabel(date),
    })
  }
  if (policy.renewal) due('renewal', 'Renewal approaching', policy.renewal)
  if (watch.plan) {
    const { plan, choice } = watch.plan
    const terms = choice === 'revise' ? plan.offer : plan.proposal
    for (const event of plan.dates) due('due', event.name, event.date)
    const first = Temporal.PlainDate.from(terms.due)
    for (let i = 0; i < plan.months; i++) {
      const next = first.add({ months: i })
      if (Temporal.PlainDate.compare(next, today) < 0) continue
      due(
        plan.kind === 'lease' ? 'payment' : 'due',
        plan.kind === 'lease' ? 'Lease payment' : 'Delivery milestone',
        next.toString(),
      )
      break
    }
  }
  if (!live || !watch.terms) return notes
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
