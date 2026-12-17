import { ExternalLink, Info, Search } from 'lucide-react'
import { useMemo } from 'react'
import { dateOf, dayMs, utcDay } from '@/engine/delivery'
import { staffingSection } from '@/reports/delivery'
import { useTabDraft } from '@/review/tab-drafts'
import type { Obligation } from '@/shared/insights'
import type { Investigation } from '@/shared/investigation'
import { dateLabel } from '@/shared/portfolio'
import { useDesk } from '@/ui/desk'
import { timestamp } from '@/ui/format'

const dates = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
type Row = {
  name: string
  kind: string
  detail: string
  url?: string
  facts: [string, string][]
  dates?: string
}
export function workRows(data: Investigation, term: Obligation) {
  const rows: Row[] = []
  const until = data.days ? dateOf(utcDay(data.checked) + (data.days - 1) * dayMs) : ''
  for (const t of data.history?.items ?? []) {
    const when = t.done !== undefined ? dateOf(t.done) : undefined
    const window = when && data.result?.periods.find((p) => p.from <= when && p.through >= when)
    const reserved = t.active || !!(t.due && t.due <= until)
    const facts: [string, string][] = [['Created', timestamp(t.created, 'UTC')]]
    if (t.due) facts.push(['Due', dateLabel(t.due)])
    if (t.done !== undefined) facts.push(['Completed', timestamp(t.done, 'UTC')])
    if (t.estimate) facts.push(['Estimate', Math.round(t.estimate / 360) / 10 + ' hours'])
    if (t.points !== undefined) facts.push(['Story points', String(t.points)])
    if (t.linked)
      facts.push(['Linked code', t.openPull ? 'Open pull request' : 'Pull request linked'])
    rows.push({
      name: t.key,
      url: '/browse/' + t.key,
      kind: when
        ? window
          ? 'Completed'
          : 'Outside periods'
        : reserved
          ? 'Committed'
          : 'Unscheduled',
      detail: t.status ?? (when ? 'Done' : t.active ? 'In progress' : 'Open'),
      facts: [
        ...facts,
        [
          'Counted as',
          when
            ? window
              ? dates.formatRange(Date.parse(window.from), Date.parse(window.through))
              : 'Outside complete periods'
            : reserved
              ? 'Existing commitment'
              : 'Outside the delivery window',
        ],
      ],
    })
  }
  for (const t of data.history?.excluded ?? [])
    rows.push({
      name: t.key,
      url: '/browse/' + t.key,
      kind: 'Excluded',
      detail: t.status,
      facts: [
        [
          'Reason',
          t.reason === 'cancelled' ? 'Cancelled or rejected' : 'Dates or status unverified',
        ],
      ],
    })
  if (data.repository) {
    const repo = data.repository
    rows.push({
      name: repo.project,
      kind: 'Bitbucket',
      detail: 'Through ' + dateLabel(repo.through),
      facts: [
        ['Merged', String(repo.merged)],
        ['Open', String(repo.open)],
      ],
    })
  }
  const series = data.series
  if (series)
    series.counts.forEach((count, i) => {
      const day = dateOf(series.through - (series.counts.length - i) * dayMs)
      rows.push({
        name: dateLabel(day),
        dates: day,
        kind: 'Bitbucket',
        detail: count + ' merged',
        facts: [
          ['Repository feed', data.repository?.project ?? 'Bitbucket'],
          ['Merged in UTC', String(count)],
        ],
      })
    })
  if (data.reference)
    rows.push({
      name: data.reference.title,
      kind: 'Confluence',
      detail: 'Version ' + data.reference.version,
      url: '/wiki/pages/viewpage.action?pageId=' + data.reference.id,
      facts: [['Project', data.project?.key ?? 'Unconfirmed']],
    })
  for (const p of data.result?.periods ?? [])
    rows.push({
      name: dates.formatRange(Date.parse(p.from), Date.parse(p.through)),
      dates: p.from + ' ' + p.through,
      kind: 'Periods',
      detail: p.completed + ' completed',
      facts: [
        ['Completions', String(p.completed)],
        ['Source', data.project?.key ?? 'Bitbucket'],
      ],
    })
  if (data.work) {
    const team = staffingSection(data)
    if (team)
      rows.push({
        name: team.heading,
        kind: 'Staffing',
        detail: 'Team totals',
        facts: team.lines.map((line) => ['', line]),
      })
  }
  rows.push({
    name: term.subject,
    kind: 'Contract',
    detail: 'Original terms',
    facts: [['Clause', term.quote]],
  })
  return rows
}

export function WorkEvidence({ data, term }: { data: Investigation; term: Obligation }) {
  const { client } = useDesk()
  const [{ kind, search, index }, change] = useTabDraft(
    'work',
    JSON.stringify([term.passage, data.stamp]),
    { kind: '', search: '', index: 0 },
  )
  const select = (index: number) => change({ index })
  const rows = useMemo(() => workRows(data, term), [data, term])
  const matches = rows.filter(
    (row) =>
      (!kind || row.kind === kind) &&
      [row.name, row.detail, row.kind, row.dates]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const current = matches[index] ?? matches[0]
  const page = Math.floor(index / 4) * 4
  return (
    <section className="proof">
      <div className="evidence-top">
        <div>
          <strong>{data.project?.name ?? data.repository?.project ?? 'Contract'}</strong>
          {data.history ? (
            <small>{data.history.items.length} Jira items</small>
          ) : data.repository ? (
            <small>{data.repository.merged} merged</small>
          ) : null}
        </div>
        <select
          aria-label="Evidence type"
          value={kind}
          onChange={(e) => {
            change({ kind: e.target.value, index: 0 })
          }}
        >
          <option value="">All evidence ({rows.length})</option>
          {[...new Set(rows.map((r) => r.kind))].map((k) => (
            <option key={k} value={k}>
              {k} ({rows.filter((r) => r.kind === k).length})
            </option>
          ))}
        </select>
        <div className="search">
          <Search size={16} />
          <input
            aria-label="Find evidence"
            type="search"
            placeholder="Find evidence"
            value={search}
            onChange={(e) => {
              change({ search: e.target.value, index: 0 })
            }}
          />
        </div>
      </div>
      {current ? (
        <div className="proof-grid">
          <div>
            <div className="ticket-list">
              {matches.slice(page, page + 4).map((r, i) => (
                <button
                  key={r.kind + r.name}
                  type="button"
                  className="bare ticket"
                  aria-pressed={current === r}
                  onClick={() => select(page + i)}
                >
                  <span>
                    {r.name}
                    <small>{r.kind}</small>
                  </span>
                  <b>{r.detail}</b>
                </button>
              ))}
            </div>
            {matches.length > 4 && (
              <div className="paging">
                <button
                  className="bare"
                  type="button"
                  onClick={() => select(page - 4)}
                  disabled={!page}
                >
                  Previous
                </button>
                {page + 1}–{Math.min(page + 4, matches.length)} of {matches.length}
                <button
                  className="bare"
                  type="button"
                  onClick={() => select(page + 4)}
                  disabled={page + 4 >= matches.length}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <div className="work-detail" aria-live="polite">
            <div className="tc-row">
              <h3>{current.name}</h3>
              {current.url && (
                <button
                  type="button"
                  className="bare tool"
                  onClick={() => client.open(current.url ?? '')}
                  aria-label={'Open ' + current.name}
                >
                  <ExternalLink size={16} />
                </button>
              )}
            </div>
            {current.kind !== 'Periods' && <small>{current.detail}</small>}
            <dl>
              {current.facts.map(([key, value]) => (
                <div key={key + value}>
                  <dt className={key ? undefined : 'tc-sr'}>{key || current.kind}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      ) : (
        <p>No evidence matches this search.</p>
      )}
      {data.gaps.length > 0 && (
        <div className="evidence-gaps">
          <Info size={16} aria-hidden="true" />
          <div>
            {data.gaps.map((g) => (
              <p key={g}>{g}</p>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
