import { ChevronRight, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { type Run, roles, type Snapshot, statuses, type Ticket, type Verdict } from '@/engine/types'
import { elapsed, timestamp } from '@/ui/format'
import type { Filter } from '@/ui/types'

export const filters: Record<Filter, string> = {
  all: 'All requests',
  changed: 'All changes',
  left: 'Left coverage',
  entered: 'Entered coverage',
  'new-miss': 'New misses',
  ...statuses,
}
function timelineLabel(row: Verdict) {
  if (row.reply && row.deadline !== undefined && row.status === 'missed')
    return 'Late by ' + elapsed(row.reply.at - row.deadline)
  return row.reason
}
function Timeline({
  ticket,
  row,
  zone,
  issue,
}: {
  ticket: Ticket
  row: Verdict
  zone: string
  issue?: (key: string) => void
}) {
  return (
    <article className="tc-timeline tc-card">
      <div className="tc-row">
        <h3>{ticket.key}</h3>
        {issue && (
          <button type="button" className="tc-link" onClick={() => issue(ticket.key)}>
            Open in Jira <ExternalLink size={14} />
          </button>
        )}
      </div>
      <p>{timelineLabel(row)}</p>
      <ol>
        {[
          { label: 'Request created', at: ticket.created, id: 'open' },
          ...ticket.events.map((e) => ({
            label:
              roles[e.kind] +
              (row.reply?.id === e.id
                ? ' · Counted'
                : e.kind === 'support'
                  ? ' · Later reply'
                  : ' · Ignored'),
            at: e.at,
            id: 'event' + e.id,
          })),
          ...(row.deadline ? [{ label: 'Deadline', at: row.deadline, id: 'due' }] : []),
        ]
          .sort((a, b) => a.at - b.at)
          .map((e) => (
            <li key={e.id} className={e.id === 'due' ? 'due' : ''}>
              <strong>{e.label}</strong>
              <time>{timestamp(e.at, zone)}</time>
            </li>
          ))}
      </ol>
      <p className="tc-sub">
        {zone} ·{' '}
        {row.elapsed !== undefined
          ? elapsed(row.elapsed) + ' to verified reply'
          : 'No measured duration'}
      </p>
    </article>
  )
}
type Props = {
  snapshot: Snapshot
  before: Run
  after: Run
  month: string
  filter: Filter
  onFilter: (f: Filter) => void
  focusKey?: string
  issue?: (key: string) => void
}
export function Evidence({
  snapshot,
  before,
  after,
  month,
  filter,
  onFilter,
  focusKey,
  issue,
}: Props) {
  const [query, setQuery] = useState(focusKey ?? '')
  const [selected, setSelected] = useState('')
  const [limit, setLimit] = useState(15)
  const index = new Map(snapshot.tickets.map((t) => [t.id, t]))
  const entries = after.rows.flatMap((row, i) => {
    const old = before.rows[i]
    const ticket = index.get(row.id)
    if (
      !old ||
      !ticket ||
      month !== row.month ||
      !ticket.key.toLowerCase().includes(query.toLowerCase())
    )
      return []
    const match =
      filter === 'all' ||
      filter === row.status ||
      (filter === 'changed' && old.status !== row.status) ||
      (filter === 'left' &&
        row.status === 'excluded' &&
        old.status !== 'excluded' &&
        old.status !== 'scope') ||
      (filter === 'entered' &&
        old.status === 'excluded' &&
        row.status !== 'excluded' &&
        row.status !== 'scope') ||
      (filter === 'new-miss' && old.status === 'met' && row.status === 'missed')
    return match ? [{ old, row, ticket }] : []
  })
  const current = entries.find((x) => x.ticket.id === selected) ?? entries[0]
  return (
    <div className="tc-evidence">
      <section className="tc-card">
        <div className="tc-row">
          <h2>Requests ({entries.length})</h2>
          <select
            aria-label="Filter requests"
            value={filter}
            onChange={(e) => onFilter(e.target.value as Filter)}
          >
            {Object.entries(filters).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <input
          className="tc-wide"
          aria-label="Search by request key"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find request key"
        />
        <div className="tc-scroll">
          <table>
            <thead>
              <tr>
                <th>Request</th>
                <th>Service</th>
                <th>{before.terms.label}</th>
                <th>{after.terms.label}</th>
                <th>
                  <span className="tc-sr">Inspect</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.slice(0, limit).map(({ ticket, row, old }) => (
                <tr
                  key={ticket.id}
                  className={current?.ticket.id === ticket.id ? 'tc-selected' : ''}
                >
                  <td>
                    <button
                      type="button"
                      className="tc-link"
                      onClick={() => setSelected(ticket.id)}
                    >
                      {ticket.key}
                    </button>
                  </td>
                  <td>{ticket.service ?? 'Unverified'}</td>
                  <td>{statuses[old.status]}</td>
                  <td>{statuses[row.status]}</td>
                  <td>
                    <ChevronRight size={14} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!entries.length && <p>No requests match these filters.</p>}
        {entries.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 15)}>
            Show more requests
          </button>
        )}
      </section>
      {current && (
        <Timeline ticket={current.ticket} row={current.row} zone={snapshot.zone} issue={issue} />
      )}
    </div>
  )
}
