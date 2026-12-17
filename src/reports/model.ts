import { movement } from '@/engine/movement'
import { extraCost, monthlyCost } from '@/engine/options'
import { roles, statuses, type Tally } from '@/engine/types'
import { type Forecast, recommended } from '@/forecast/simulate'
import type { Ready } from '@/shared/invoke'
import type { Report } from '@/shared/review'
import {
  fraction,
  pct,
  period,
  periodRange,
  requestCount,
  serviceName,
  timestamp,
  verdict,
  wording,
} from '@/ui/format'

export type Section = {
  kind?: 'summary' | 'references'
  heading: string
  lines: string[]
  plot?: import('@/reports/series').Plot
  chart?: { names: string[]; rows: Tally[] }
}
export function forecastSection(result: Forecast) {
  const { demand, rows, trials, goal, version } = result
  const { median, low, high } = demand.requests
  return {
    heading: period(demand.month) + ' forecast',
    lines: [
      median + ' requests expected. Planning range of ' + low + ' to ' + high + '.',
      ...rows.map((row) => {
        const extra = recommended(row.options, goal)
        const regular = row.options[0]
        return (
          row.label +
          ' · Regular shifts met the monthly target in ' +
          regular?.successes +
          ' of ' +
          trials +
          ' simulations. ' +
          (extra
            ? extra.hours + ' extra hours to reach the ' + goal + '% goal.'
            : 'No tested schedule reached the ' + goal + '% goal.')
        )
      }),
      ...(result.backlog ? ['Opening backlog of ' + result.backlog + ' requests.'] : []),
      ...(demand.seasonal ? ['The simulation used the same month in the preceding year.'] : []),
      'Demand error was ' +
        pct(demand.error) +
        ' across ' +
        demand.tests.length +
        ' historical tests. Staffing depends on the supplied coverage and handling time. Model ' +
        version +
        '.',
    ],
  }
}
export function buildModel(data: Ready, report: Report) {
  const { analysis, results } = data
  const { source, snapshot, settings, engine } = analysis
  const { audience, charts, evidence, detailed } = report.settings
  const first = results[0]
  if (
    !first ||
    report.run !== analysis.id ||
    results.some(
      (r) => r.rows.length !== snapshot.tickets.length || r.monthly.length !== first.monthly.length,
    )
  )
    throw Error('Use a saved report for this run.')
  const time = (ts: number) => timestamp(ts, snapshot.zone)
  const sample = source.digest === 'example'
  const sandbox = source.digest === 'sandbox'
  const warning = results.some((r) => evaluateMonths(r.monthly).unresolved)
  const terms: Section = {
    heading: 'Tested wording for review',
    lines: results.map((r) => r.terms.label + ' · ' + wording(r.terms, snapshot)),
  }
  const provenance: Section = {
    heading: 'Source and assumptions',
    lines: [
      (sandbox
        ? 'Contract wording'
        : source.page === 'direct'
          ? 'Provided document'
          : (sample ? 'Fictional page' : 'Confluence page') +
            ' ' +
            source.page +
            ' · version ' +
            source.version) +
        ' · ' +
        settings.passage,
      settings.assumption,
      settings.scope.project +
        ' · ' +
        snapshot.zone +
        ' · observed through ' +
        time(snapshot.cutoff),
      'Measured from creation. The deadline is inclusive. Requests count in the month they were opened. Excluded requests stay visible. Unknown and pending rows have no observed outcome.',
      ...snapshot.gaps,
    ],
  }
  const empty = first.monthly.filter(inactive).length
  const summary: Section = {
    kind: 'summary',
    heading: 'Monthly performance',
    lines: results.map((r) => {
      const passed = r.monthly.filter((m) => m.passed === true).length
      const incomplete = r.monthly.filter((m) => m.passed === null).length - empty
      const failed = r.monthly.length - passed - incomplete - empty
      return `${r.terms.label} · ${passed} met the target, ${failed} below target, ${incomplete} unresolved.`
    }),
  }
  if (empty) summary.lines.push('No requests in ' + empty + (empty === 1 ? ' month.' : ' months.'))
  const sections: Section[] =
    audience === 'Negotiation'
      ? [terms, summary]
      : audience === 'Executive'
        ? [summary, provenance, terms]
        : [provenance, summary, terms]
  if (analysis.settings.passage === 'manual')
    sections.unshift({
      heading: 'Manual scenario',
      lines: ['A reviewer supplied the tested deadlines.'],
    })
  const decision = report.decision
  if (decision && audience !== 'Negotiation') {
    const selected = results[decision.selected]
    if (!selected || decision.run !== report.run)
      throw Error('Use the decision recorded on this run.')
    const description = {
      approve: 'Proposal accepted',
      defer: 'Decision deferred',
      revise: 'Counteroffer recorded',
      active: 'Active terms',
    }[decision.status]
    sections.unshift({
      heading: 'Decision',
      lines: [
        description + (decision.status === 'active' ? ' · ' + selected.terms.label : ''),
        ...(decision.reason ? [decision.reason] : []),
      ],
    })
  }
  if (report.outlook && audience !== 'Negotiation')
    sections.push({ heading: report.outlook.heading, lines: report.outlook.lines })
  const expense = results.flatMap((r) => {
    const s = r.terms.staffing
    if (!s) return []
    if (s.base === undefined)
      return [
        r.terms.label +
          ' · ' +
          s.currency +
          ' ' +
          extraCost(s) +
          ' per month in extra coverage only (' +
          s.hours +
          ' hours × ' +
          s.hourly +
          ').',
      ]
    return [
      r.terms.label +
        ' · ' +
        s.currency +
        ' ' +
        monthlyCost(s) +
        ' per month (' +
        s.base +
        ' base + ' +
        s.hours +
        ' extra hours × ' +
        s.hourly +
        ').',
    ]
  })
  if (expense.length && audience !== 'Negotiation')
    sections.splice(1, 0, { heading: 'Estimated operating cost', lines: expense })
  for (const [index, entry] of first.monthly.entries()) {
    if (!(entry.covered + entry.excluded + entry.scope)) {
      if (results.some((r) => r.monthly[index]?.month !== entry.month))
        throw Error('The saved windows do not match.')
      continue
    }
    const lines: string[] = []
    const rows: Tally[] = []
    for (const [i, run] of results.entries()) {
      const m = run.monthly[index]
      if (!m || m.month !== entry.month) throw Error('The saved windows do not match.')
      rows.push(m)
      lines.push(
        [
          run.terms.label,
          m.met + m.missed
            ? fraction(m) + ' on time (' + pct(m.rate) + ')'
            : 'No measured outcomes',
          verdict(m),
          m.missed ? m.missed + ' missed' : '',
          m.excluded ? m.excluded + ' excluded' : '',
          m.pending ? m.pending + ' pending' : '',
          m.unknown ? m.unknown + ' unverified' : '',
          m.scope ? m.scope + ' unknown scope' : '',
          m.open ? 'Month still open' : '',
        ]
          .filter(Boolean)
          .join(' · '),
      )
      if (i) {
        const c = movement(first, run, m.month)
        if (c.left.length || c.entered.length || c.misses || c.common.before !== c.common.after)
          lines.push(
            'Compared with ' +
              first.terms.label +
              ', ' +
              c.left.length +
              ' left coverage, ' +
              c.entered.length +
              ' entered and ' +
              c.misses +
              ' newly missed. On time among ' +
              c.common.count +
              ' covered by both, ' +
              c.common.before +
              ' before and ' +
              c.common.after +
              ' after.',
          )
      }
      if (detailed && m.lower !== null && m.upper !== null && m.lower < m.upper)
        lines.push(
          'Possible rate on known coverage ranges from ' +
            pct(m.lower) +
            ' to ' +
            pct(m.upper) +
            '.',
        )
    }
    sections.push({
      heading: period(entry.month),
      lines,
      ...(charts ? { chart: { names: results.map((r) => r.terms.label), rows } } : {}),
    })
  }
  sections.push({
    kind: 'references',
    heading: 'References',
    lines: [
      report.id ? 'Run ' + analysis.id : 'Based on run ' + analysis.id,
      'Snapshot ' + snapshot.id + ' · engine ' + engine,
      report.id ? 'Report ' + report.id + ' · revision ' + report.revision : 'Unsaved comparison',
      'Generated ' + time(report.created) + ' · ' + snapshot.zone,
      'Historical replay only. A proposal does not change any agreement.',
    ],
  })
  if (evidence) {
    const tickets = new Map(snapshot.tickets.map((t) => [t.id, t]))
    for (const [index, row] of first.rows.entries()) {
      const ticket = tickets.get(row.id)
      if (!ticket) throw Error('Missing evidence reference.')
      sections.push({
        heading: ticket.key + ' · ' + serviceName(ticket.service, snapshot),
        lines: [
          'Opened ' + time(ticket.created) + ' · ' + snapshot.zone,
          ...results.map((r) => {
            const v = r.rows[index]
            if (!v || v.id !== row.id) throw Error('Check the request references.')
            return (
              r.terms.label +
              ' · ' +
              statuses[v.status] +
              '. ' +
              v.reason +
              (v.deadline ? ' Due ' + time(v.deadline) + '.' : '') +
              (ticket.confirmation ? ' Owner verified.' : '') +
              (v.reply
                ? ' ' +
                  (ticket.confirmation?.event === v.reply.id
                    ? 'Verified support reply'
                    : roles[v.reply.kind]) +
                  ' ' +
                  time(v.reply.at) +
                  '.'
                : '')
            )
          }),
        ],
      })
    }
  }
  return {
    title: audience + ' brief',
    ...(report.insight && { insight: report.insight }),
    context: [
      sandbox ? 'Tzu sandbox' : sample ? 'Fictional sample' : 'Private',
      settings.scope.customer?.trim(),
      periodRange(snapshot.from, snapshot.through),
      requestCount(snapshot.tickets.length),
    ]
      .filter(Boolean)
      .join(' · '),
    warning: warning
      ? 'Incomplete evidence or coverage. Withhold recommendations for unresolved months.'
      : '',
    sections,
  }
}
export type Model = ReturnType<typeof buildModel>

import { evaluateMonths, inactive } from '@/engine/evaluation'
