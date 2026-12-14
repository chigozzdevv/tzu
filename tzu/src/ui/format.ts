import type { Tally, Terms } from '@/engine/types'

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
export const wording = (t: Terms) =>
  t.limits
    .map((l) =>
      l.minutes === null
        ? l.service + ' is excluded.'
        : `For ${l.service}, a human support agent will post a public reply within ${l.minutes} minutes of request creation.`,
    )
    .join(' ') +
  ` The target is ${goal(t.target)} of covered requests each calendar month, measured 24/7.`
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
