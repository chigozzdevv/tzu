import type { Model, Section } from '@/reports/model'
import type { LiveResult } from '@/shared/portfolio'
import type { ReportSettings } from '@/shared/review'
import {
  clockName,
  goal,
  metricName,
  pct,
  period,
  serviceName,
  timestamp,
  wording,
} from '@/ui/format'

export function performanceReport(
  title: string,
  live: LiveResult,
  month: string,
  options: ReportSettings,
): Model {
  const { snapshot, result } = live
  const m = result.monthly.find((r) => r.month === month)
  if (!m) throw Error('Reopen the latest performance check.')
  const terms = result.terms
  const measured = m.met + m.missed
  const unknown = m.unknown + m.scope
  const summary = measured
    ? m.met + ' of ' + measured + ' on time · ' + pct(m.rate).replace('.0%', '%')
    : 'No measured outcomes'
  const lines = [
    summary,
    [
      m.missed && m.missed + ' late',
      m.pending && m.pending + ' pending',
      unknown && unknown + ' unverified',
      m.excluded && m.excluded + ' excluded',
    ]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean)
  if (options.detailed && m.lower !== null && m.upper !== null && m.lower < m.upper)
    lines.push('Possible rate on known coverage · ' + pct(m.lower) + ' to ' + pct(m.upper))
  const sections: Section[] = [
    {
      heading: metricName(terms) + ' · ' + goal(terms.target) + ' target',
      lines,
      ...(options.charts ? { chart: { names: [period(month)], rows: [m] } } : {}),
    },
  ]
  const services = new Map(snapshot.tickets.map((t) => [t.id, t.service]))
  const groups = new Map<string, { met: number; late: number; total: number }>()
  for (const r of result.rows) {
    if (r.month !== month) continue
    const key = services.get(r.id)
    if (!key) continue
    const entry = groups.get(key) ?? { met: 0, late: 0, total: 0 }
    if (r.status === 'met') entry.met++
    if (r.status === 'missed') entry.late++
    entry.total++
    groups.set(key, entry)
  }
  const rows: string[][] = []
  const byService = terms.limits.flatMap((l) => {
    const entry = groups.get(l.service)
    if (!entry) return []
    const unresolved = entry.total - entry.met - entry.late
    rows.push([
      serviceName(l.service, snapshot),
      ...(l.minutes === null
        ? ['—', '—', '—', String(entry.total)]
        : [String(entry.met), String(entry.late), String(unresolved), '0']),
    ])
    return [
      serviceName(l.service, snapshot) +
        ' · ' +
        (l.minutes === null
          ? entry.total + ' excluded'
          : [
              entry.met + ' on time',
              entry.late + ' late',
              unresolved ? unresolved + ' unresolved' : '',
            ]
              .filter(Boolean)
              .join(' · ')),
    ]
  })
  if (byService.length)
    sections.push({
      heading: 'By service',
      lines: byService,
      table: {
        columns: ['Service', 'On time', 'Late', 'Unresolved', 'Excluded'],
        widths: [2.2, 1, 0.8, 1.1, 1],
        rows,
      },
    })
  sections.push({ heading: 'Active terms', lines: [wording(terms, snapshot)] })
  if (options.audience === 'Operations')
    sections.push({
      heading: 'Measurement',
      lines: [
        clockName(terms) + ' · ' + snapshot.zone,
        'Checked through ' + timestamp(snapshot.cutoff, snapshot.zone),
        snapshot.gaps.length ? snapshot.gaps.length + ' gaps in collection' : '',
      ].filter(Boolean),
    })
  return {
    title,
    context: period(month) + ' · Checked ' + timestamp(snapshot.cutoff, snapshot.zone),
    warning:
      unknown || snapshot.gaps.length
        ? 'Incomplete evidence. Results may change.'
        : m.open
          ? 'Month in progress.'
          : m.provisional
            ? 'Provisional results.'
            : '',
    sections,
  }
}
