import type { Snapshot, Tally, Terms } from '@/engine/types'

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
    ? 'Mon–Fri ' +
      hour(t.calendar.start) +
      '–' +
      hour(t.calendar.end) +
      (t.calendar.holidays.length ? ' excluding ' + t.calendar.holidays.join(', ') : '')
    : '24/7'
export function serviceName(id: string | null | undefined, snapshot?: Snapshot) {
  if (!id) return 'Unknown service'
  const name = snapshot?.tickets.find((t) => t.service === id && t.serviceName)?.serviceName
  if (!name) return /^\d+$/.test(id) ? 'Service ' + id : id
  const collision = snapshot?.tickets.some((t) => t.service !== id && t.serviceName === name)
  return collision ? name + ' (' + id + ')' : name
}
export const wording = (t: Terms, snapshot?: Snapshot) => {
  const requirement =
    t.metric === 'resolution' ? 'be resolved' : 'receive a first public support reply'
  const format = (minutes: number) =>
    minutes % 60
      ? minutes + (minutes === 1 ? ' minute' : ' minutes')
      : minutes / 60 + (minutes === 60 ? ' hour' : ' hours')
  const deadlines = t.limits.flatMap((l) =>
    l.minutes ? [format(l.minutes) + ' for ' + serviceName(l.service, snapshot)] : [],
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
