import { restoreCoverage } from '@/engine/options'
import { replay } from '@/engine/replay'
import type { Run, Snapshot, Tally, Terms } from '@/engine/types'
import { goal, period, requestCount, serviceName } from '@/ui/format'

export const percent = (n: number | null) => (n === null ? '—' : Number((n * 100).toFixed(1)) + '%')
export const time = (n: number | null | undefined, short = false) =>
  n === null
    ? 'Excluded'
    : !n
      ? '—'
      : n % 60
        ? n + (short ? 'm' : ' min')
        : n / 60 + (short ? 'h' : n === 60 ? ' hour' : ' hours')
export const count = (m: Tally) => m.met + ' of ' + (m.met + m.missed)
export const selectedMonth = (r: Run, month: string) =>
  r.monthly.find((m) => m.month === month) ?? (r.monthly[0] as Tally)
export function margin(m: Tally, target: number) {
  if (m.passed === null)
    return m.provisional
      ? 'Provisional. Check the outstanding evidence.'
      : 'No covered requests for this month.'
  const extra = m.met - Math.ceil((target * m.covered) / 10000)
  return extra === 0
    ? 'One more late request would put you below ' + goal(target) + '.'
    : extra < 0
      ? -extra + ' more on time needed to reach ' + goal(target) + '.'
      : extra + ' above the ' + goal(target) + ' target.'
}
export function recommendation(snapshot: Snapshot, proposal: Run, baseline?: Terms) {
  const { terms, monthly } = proposal
  const held = restoreCoverage(terms, baseline)
  const changedMeasure = baseline && baseline.metric !== terms.metric
  const reopened = terms.limits.filter(
    (l) => l.minutes === null && held.limits.find((x) => l.service === x.service)?.minutes,
  )
  const lead = monthly.length > 1
  const firstGap = monthly.find((m) => m.passed === null)
  const fail = monthly.find((m) => m.passed === false)
  const target = goal(terms.target)
  const subject = terms.metric ? 'resolution' : 'reply'
  if (firstGap)
    return {
      title: 'Check the evidence',
      detail:
        (firstGap.provisional ? 'Provisional results' : 'No covered requests') +
        ' for ' +
        period(firstGap.month) +
        '. ' +
        (snapshot.gaps[0] ?? 'Confirm coverage and unresolved requests before deciding.'),
      month: firstGap.month,
    }
  if (fail)
    return {
      title: 'Hold off on signing',
      detail:
        percent(fail.rate) +
        ' of covered requests met the ' +
        subject +
        ' deadline' +
        (lead ? ' in ' + period(fail.month) : '') +
        ', below the ' +
        target +
        ' target.',
      month: fail.month,
    }
  if (changedMeasure) {
    return {
      title: 'Check the change in measure',
      detail:
        'The current terms and the proposal measure different deadlines. Compare first replies and resolutions separately.',
      month: (monthly[0] as Tally).month,
    }
  }
  if (reopened.length) {
    const retained = replay(snapshot, held)
    const lost = monthly.reduce((n, m) => n + m.excluded, 0)
    const weak = retained.monthly.find((m) => m.passed !== true)
    const m = weak ?? retained.monthly[0]
    if (m && lost) {
      const label = new Intl.ListFormat('en').format(
        reopened.map((l) => serviceName(l.service, snapshot)),
      )
      const covered = new Set(retained.rows.filter((r) => r.status !== 'excluded').map((r) => r.id))
      const number = proposal.rows.filter(
        (r) => r.status === 'excluded' && covered.has(r.id),
      ).length
      const minutes = held.limits.find((x) => x.service === reopened[0]?.service)?.minutes
      const deadlines =
        reopened.length === 1 && minutes
          ? 'its ' + (minutes % 60 ? minutes + '-minute' : minutes / 60 + '-hour') + ' deadline'
          : 'the current deadlines'
      if (number)
        return {
          title: weak ? 'Hold off on signing' : requestCount(number) + ' would lose coverage',
          detail:
            'The proposal excludes ' +
            label +
            '. Keeping ' +
            deadlines +
            (m.passed === null
              ? ' leaves the result unresolved.'
              : ' brings the on-time rate to ' +
                percent(m.rate) +
                (lead ? ' in ' + period(m.month) : '') +
                (weak ? ', below the ' + target + ' target.' : '.')),
          month: m.month,
        }
    }
  }
  const first = monthly[0] as Tally
  return {
    title: 'The proposal meets the ' + target + ' target',
    detail: lead
      ? 'Every tested month met the ' + subject + ' deadline target.'
      : count(first) +
        ' measured requests were on time.' +
        (first.excluded ? ' ' + requestCount(first.excluded) + ' excluded.' : ''),
    month: first.month,
  }
}
