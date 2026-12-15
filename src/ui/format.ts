import type { Snapshot, Tally, Terms } from '@/engine/types'
import type { Entry } from '@/shared/portfolio'

export const requestCount = (n: number) => `${n} ${n === 1 ? 'request' : 'requests'}`
export const pct = (n: number | null) =>
  n === null ? 'No measured rate' : (n * 100).toFixed(1) + '%'
export const goal = (basis: number) => Number((basis / 100).toFixed(2)) + '%'
export const period = (month: string) =>
  new Date(month + '-01T12:00Z').toLocaleString('en', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
export const periodRange = (from: string, through: string) => {
  if (from === through) return period(from)
  const short = (month: string) =>
    new Date(month + '-01T12:00Z').toLocaleString('en', {
      timeZone: 'UTC',
      month: 'short',
      year: 'numeric',
    })
  return short(from) + ' – ' + short(through)
}
export const timestamp = (ms: number, zone: string) =>
  new Date(ms).toLocaleString('en-GB', {
    timeZone: zone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
export const duration = (minutes: number | null) =>
  minutes === null ? 'Excluded' : minutes % 60 ? minutes + ' min' : minutes / 60 + ' hr'
export const metricName = (t: Terms) => (t.metric === 'resolution' ? 'Resolution' : 'First reply')
export const hour = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
export const clockName = (t: Terms) =>
  t.calendar
    ? (t.calendar.days
        ? t.calendar.days
            .map((day) => ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day])
            .join(', ') + ' '
        : 'Mon–Fri ') +
      hour(t.calendar.start) +
      '–' +
      hour(t.calendar.end) +
      (t.calendar.pause
        ? ' with a break ' + hour(t.calendar.pause.start) + '–' + hour(t.calendar.pause.end)
        : '') +
      (t.calendar.holidays.length ? ' excluding ' + t.calendar.holidays.join(', ') : '')
    : '24/7'
const indices = new WeakMap<Snapshot, Map<string, string>>()
export function serviceName(id: string | null | undefined, snapshot?: Snapshot) {
  if (!id) return 'Unknown service'
  let labels = snapshot && indices.get(snapshot)
  if (snapshot && !labels) {
    labels = new Map()
    const byName = new Map<string, Set<string>>()
    for (const t of snapshot.tickets) {
      if (!t.service || !t.serviceName) continue
      if (!byName.has(t.serviceName)) byName.set(t.serviceName, new Set())
      byName.get(t.serviceName)?.add(t.service)
    }
    for (const [name, ids] of byName)
      for (const key of ids) labels.set(key, ids.size > 1 ? name + ' (' + key + ')' : name)
    indices.set(snapshot, labels)
  }
  return labels?.get(id) ?? (/^\d+$/.test(id) ? 'Service ' + id : id)
}
export const wording = (t: Terms, snapshot?: Snapshot) => {
  const requirement =
    t.metric === 'resolution' ? 'be resolved' : 'receive a first public support reply'
  const format = (minutes: number) =>
    minutes % 60
      ? minutes + (minutes === 1 ? ' minute' : ' minutes')
      : minutes / 60 + (minutes === 60 ? ' hour' : ' hours')
  const groups = new Map<number, string[]>()
  for (const l of t.limits)
    if (l.minutes)
      groups.set(l.minutes, [...(groups.get(l.minutes) ?? []), serviceName(l.service, snapshot)])
  const deadlines = [...groups].map(
    ([minutes, services]) => format(minutes) + ' for ' + new Intl.ListFormat('en').format(services),
  )
  const excluded = t.limits
    .filter((l) => l.minutes === null)
    .map((l) => serviceName(l.service, snapshot))
  return (
    'Each month, at least ' +
    goal(t.target) +
    ' of covered requests must ' +
    requirement +
    ' within ' +
    new Intl.ListFormat('en').format(deadlines) +
    '. ' +
    (excluded.length
      ? new Intl.ListFormat('en').format(excluded) +
        (excluded.length === 1 ? ' is' : ' are') +
        ' excluded. '
      : '') +
    'Measured ' +
    clockName(t) +
    (t.calendar && snapshot ? ' in ' + snapshot.zone : '') +
    '.'
  )
}
export const fraction = (m: Tally) => m.met + ' / ' + (m.met + m.missed)
export const verdict = (m: Tally) =>
  m.provisional
    ? 'Provisional'
    : m.passed === null
      ? 'No coverage'
      : m.passed
        ? 'Meets target'
        : 'Below target'
export function elapsed(ms: number) {
  const seconds = Math.floor(ms / 1000)
  const hours = Math.floor(seconds / 3600)
  return [
    hours ? hours + 'h' : '',
    Math.floor((seconds % 3600) / 60) + 'm',
    seconds % 60 ? (seconds % 60) + 's' : '',
    ms % 1000 ? (ms % 1000) + 'ms' : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export function obligationName(row: Entry) {
  const watch = row.watch
  if (watch?.terms) return metricName(watch.terms)
  if (watch?.plan) return watch.plan.plan.kind === 'lease' ? 'Lease payments' : 'Delivery'
  return row.link?.kind === 'amendment' ? 'Amendment' : 'Additional obligation'
}
