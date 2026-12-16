import { evaluateMonths } from '@/engine/evaluation'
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
export const volume = (m: Tally) => m.covered + m.excluded + m.scope
export const count = (m: Tally) => m.met + ' of ' + (m.met + m.missed)
export const selectedMonth = (r: Run, month: string) =>
  r.monthly.find((m) => m.month === month) ?? (r.monthly[0] as Tally)
export function monthlyLines(runs: Run[]) {
  const lines: string[] = []
  let empty = 0
  for (const entry of runs[0]?.monthly ?? []) {
    if (!volume(entry)) {
      empty++
      continue
    }
    const parts = runs.map((run) => {
      const m = selectedMonth(run, entry.month)
      const measured = m.met + m.missed
      return [
        run.terms.label +
          ' ' +
          (measured
            ? count(m) + ' on time (' + percent(m.rate) + ')'
            : 'without measured outcomes'),
        m.excluded ? m.excluded + ' excluded' : '',
        m.unknown + m.scope ? m.unknown + m.scope + ' unverified' : '',
        m.pending ? m.pending + ' pending' : '',
        m.provisional ? 'provisional' : '',
      ]
        .filter(Boolean)
        .join(', ')
    })
    lines.push([period(entry.month), ...parts].join(' · '))
  }
  if (empty) lines.push('No requests in ' + empty + (empty === 1 ? ' month.' : ' months.'))
  return lines
}

export function margin(m: Tally, target: number) {
  if (m.passed === null)
    return m.provisional
      ? 'Provisional. Check the outstanding evidence.'
      : 'No covered requests for this month.'
  const extra = m.met - Math.ceil((target * m.covered) / 10000)
  return extra === 0
    ? 'One more missed deadline would put you below ' + goal(target) + '.'
    : extra < 0
      ? -extra + ' more on time needed to reach ' + goal(target) + '.'
      : extra + ' above the ' + goal(target) + ' target.'
}
export function sameTerms(a: Terms, b: Terms) {
  return (
    a.target === b.target &&
    a.metric === b.metric &&
    a.calendar?.start === b.calendar?.start &&
    a.calendar?.end === b.calendar?.end &&
    JSON.stringify(a.calendar?.days ?? [1, 2, 3, 4, 5]) ===
      JSON.stringify(b.calendar?.days ?? [1, 2, 3, 4, 5]) &&
    a.calendar?.pause?.start === b.calendar?.pause?.start &&
    a.calendar?.pause?.end === b.calendar?.pause?.end &&
    (a.calendar?.holidays ?? []).slice().sort().join(',') ===
      (b.calendar?.holidays ?? []).slice().sort().join(',') &&
    a.limits.length === b.limits.length &&
    a.limits.every((l) => b.limits.some((x) => x.service === l.service && x.minutes === l.minutes))
  )
}
export function visibleRuns(runs: Run[]) {
  const last = runs.at(-1),
    previous = runs.at(-2)
  return last &&
    previous &&
    last.terms.label === 'Counteroffer' &&
    sameTerms(last.terms, previous.terms)
    ? runs.slice(0, -1)
    : runs
}
export function recommendation(
  snapshot: Snapshot,
  proposal: Run,
  baseline?: Terms,
  selected?: string,
) {
  const { terms } = proposal
  if (
    selected &&
    proposal.monthly.length > 1 &&
    proposal.monthly.find((m) => m.month === selected)?.passed === true
  )
    selected = undefined
  const candidates = selected
    ? proposal.monthly.filter((m) => m.month === selected)
    : evaluateMonths(proposal.monthly).tested
  const monthly = candidates.length ? candidates : proposal.monthly
  const held = restoreCoverage(terms, baseline)
  const changedMeasure = baseline && baseline.metric !== terms.metric
  const reopened = terms.limits.filter(
    (l) => l.minutes === null && held.limits.find((x) => l.service === x.service)?.minutes,
  )
  const lead = monthly.length > 1
  const { gap, failed: fail } = evaluateMonths(monthly)
  const firstGap = gap ?? (monthly.every((m) => m.passed === null) ? monthly[0] : undefined)
  const target = goal(terms.target)
  const subject = terms.metric ? 'resolution' : 'reply'
  if (firstGap) {
    const m = firstGap
    const unknown = m.unknown + m.scope
    const details = [
      m.missed ? m.missed + (m.missed === 1 ? ' missed deadline' : ' missed deadlines') : '',
      unknown ? unknown + (unknown === 1 ? ' unverified request' : ' unverified requests') : '',
      m.pending ? m.pending + ' pending' : '',
      m.excluded ? m.excluded + ' excluded' : '',
    ].filter(Boolean)
    return {
      title: m.provisional
        ? unknown
          ? 'Incomplete evidence'
          : m.open
            ? 'Month in progress'
            : 'Provisional results'
        : 'No covered requests',
      detail: [lead ? period(m.month) : '', details.join(' · '), snapshot.gaps[0]]
        .filter(Boolean)
        .join('. '),
      month: m.month,
    }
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
    const observed = retained.monthly.filter((m) =>
      selected ? m.month === selected : volume(m) > 0,
    )
    const weak = observed.find((m) => m.passed !== true)
    const m = weak ?? observed[0]
    if (m && lost) {
      const label = new Intl.ListFormat('en').format(
        reopened.map((l) => serviceName(l.service, snapshot)),
      )
      const covered = new Set(retained.rows.filter((r) => r.status !== 'excluded').map((r) => r.id))
      const number = proposal.rows.filter(
        (r) => (!selected || r.month === selected) && r.status === 'excluded' && covered.has(r.id),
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
