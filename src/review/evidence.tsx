import { ExternalLink, Search } from 'lucide-react'
import { useContext } from 'react'
import {
  type Outcome,
  type Run,
  roles,
  type Snapshot,
  statuses,
  type Ticket,
  type Verdict,
} from '@/engine/types'
import { useTabDraft } from '@/review/tab-drafts'
import { type Verification, Verify } from '@/review/verify'
import { DeskContext } from '@/ui/desk'
import { elapsed, serviceName, timestamp } from '@/ui/format'

const labels = {
  all: 'All requests',
  met: 'On time',
  missed: 'Missed',
  excluded: 'Excluded',
  pending: 'Pending',
  unknown: 'Unverified',
  scope: 'Unknown scope',
}
export type Group = Outcome | 'all'
const compact = (ms: number) => elapsed(ms).replace(/h 0m$/, 'h')
export function Evidence({
  run,
  snapshot,
  initial,
  month,
  service,
  context,
  verify,
  ticketKey,
  visit,
}: {
  visit?: number
  run: Run
  snapshot: Snapshot
  initial?: Group
  month?: string
  service?: string
  context?: string
  verify?: Verification
  ticketKey?: string
}) {
  const tickets = new Map(snapshot.tickets.map((t) => [t.id, t]))
  const rows = run.rows.filter((r) => !month || r.month === month)
  const count = (label: Group) => rows.filter((r) => label === 'all' || r.status === label).length
  const first: Group =
    initial && count(initial)
      ? initial
      : count('excluded')
        ? 'excluded'
        : count('missed')
          ? 'missed'
          : 'all'
  const prefill = service ? serviceName(service, snapshot) : ''
  const [{ group, search, index }, change] = useTabDraft<{
    group: Group
    search: string
    index: number
  }>(
    'requests',
    JSON.stringify([snapshot.id, month, run.terms.label, initial, service, ticketKey, visit]),
    { group: first, search: ticketKey ?? prefill, index: 0 },
  )
  const focus = (index: number) => change({ index })
  const matches = rows.filter((v) => {
    const ticket = tickets.get(v.id)
    return (
      (group === 'all' || group === v.status) &&
      ticket &&
      (service && search === prefill
        ? ticket.service === service
        : (ticket.key + ' ' + serviceName(ticket.service, snapshot))
            .toLowerCase()
            .includes(search.trim().toLowerCase()))
    )
  })
  const position = matches[index] ? index : 0
  const start = Math.floor(position / 4) * 4
  const row = matches[position]
  const current = row && tickets.get(row.id)
  const details = (['excluded', 'pending', 'unknown', 'scope'] as const)
    .filter((n) => count(n))
    .map((n) => count(n) + ' ' + labels[n].toLowerCase())
  return (
    <section className="proof">
      <div className="evidence-top">
        <div>
          <strong>
            {context ? context + ' · ' : ''}
            {count('met') + count('missed')
              ? count('met') + ' of ' + (count('met') + count('missed')) + ' on time'
              : 'No measured requests'}
          </strong>
          <span>{details.length ? ' · ' + details.join(' · ') : ''}</span>
        </div>
        <select
          aria-label="Request outcome"
          value={group}
          onChange={(e) => {
            change({
              group: e.target.value as Group,
              search: service && search === prefill ? '' : search,
              index: 0,
            })
          }}
        >
          {(Object.keys(labels) as Group[])
            .filter((n) => n === 'all' || count(n))
            .map((n) => (
              <option key={n} value={n}>
                {labels[n]} ({count(n)})
              </option>
            ))}
        </select>
        <div className="search">
          <Search size={16} />
          <input
            aria-label="Find ticket"
            placeholder="Find ticket"
            type="search"
            value={search}
            onChange={(e) => {
              change({ search: e.target.value, index: 0 })
            }}
          />
        </div>
      </div>
      {current && row ? (
        <div className="proof-grid">
          <div>
            <div className="ticket-list">
              {matches.slice(start, start + 4).map((verdict, i) => {
                const ticket = tickets.get(verdict.id)
                return (
                  <button
                    type="button"
                    className="bare ticket"
                    key={verdict.id}
                    aria-pressed={i + start === position}
                    onClick={() => focus(i + start)}
                  >
                    <span>
                      {ticket?.key}
                      <small>{serviceName(ticket?.service, snapshot)}</small>
                    </span>
                    {verdict.elapsed !== undefined ? (
                      <b>{compact(verdict.elapsed)}</b>
                    ) : group === 'all' ? (
                      <b>{labels[verdict.status]}</b>
                    ) : null}
                  </button>
                )
              })}
            </div>
            {matches.length > 4 && (
              <div className="paging">
                <button
                  type="button"
                  className="bare"
                  disabled={!start}
                  aria-label="Previous tickets"
                  onClick={() => focus(start - 4)}
                >
                  Previous
                </button>
                {start + 1}–{Math.min(start + 4, matches.length)} of {matches.length}
                <button
                  type="button"
                  className="bare"
                  disabled={start + 4 >= matches.length}
                  aria-label="Next tickets"
                  onClick={() => focus(start + 4)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <div>
            <Timeline ticket={current} verdict={row} zone={snapshot.zone} />
            {current.confirmation ? (
              <small>
                Owner verified · {timestamp(current.confirmation.at, snapshot.zone)}
                {current.confirmation.reference &&
                  ' · ' + current.confirmation.reference + ' · ' + current.confirmation.reason}
              </small>
            ) : (
              verify &&
              !run.terms.metric &&
              current.updated &&
              row.status === 'unknown' &&
              row.deadline !== undefined &&
              row.deadline < snapshot.cutoff && (
                <Verify key={current.id} scope={verify} ticket={current} snapshot={snapshot} />
              )
            )}
          </div>
        </div>
      ) : (
        <p>No matching tickets.</p>
      )}
    </section>
  )
}

function Timeline({ ticket, verdict, zone }: { ticket: Ticket; verdict: Verdict; zone: string }) {
  const client = useContext(DeskContext)?.client
  const { deadline, reply, resolved, status } = verdict
  const completion = resolved ?? reply?.at
  const late = status === 'missed' && deadline && completion && completion > deadline
  const timeline = [
    { at: ticket.created, label: 'Request opened', type: '' },
    ...ticket.events.map((event) => ({
      at: event.at,
      label: event.id === ticket.confirmation?.event ? 'Verified support reply' : roles[event.kind],
      type: event.id === reply?.id ? 'counted' : '',
    })),
  ]
  if (resolved) timeline.push({ at: resolved, label: 'Resolved', type: 'counted' })
  if (deadline)
    timeline.push({
      at: deadline,
      label: 'Deadline · ' + compact(deadline - ticket.created),
      type: 'deadline',
    })
  const day = (at: number) => timestamp(at, zone).split(',')[0]
  return (
    <div className="timeline" aria-live="polite">
      <div className="tc-row">
        <h3>
          {ticket.key} · {late ? compact(completion - deadline) + ' late' : statuses[status]}
        </h3>
        {client && !client.local && (
          <button
            type="button"
            className="bare"
            aria-label="Open in Jira"
            onClick={() => client.open('/browse/' + encodeURIComponent(ticket.key))}
          >
            <ExternalLink size={15} />
          </button>
        )}
      </div>
      <small>
        {ticket.serviceName ?? serviceName(ticket.service)} · {day(ticket.created)} · {zone}
      </small>
      <ol>
        {timeline
          .sort((a, b) => a.at - b.at)
          .map((item) => (
            <li key={item.at + item.label} className={item.type}>
              <time dateTime={new Date(item.at).toISOString()}>
                {day(item.at) === day(ticket.created) ? '' : day(item.at) + ' '}
                {new Date(item.at).toLocaleTimeString('en-GB', {
                  timeZone: zone,
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
              <span>{item.label}</span>
            </li>
          ))}
      </ol>
      {status !== 'met' && !late && <p>{verdict.reason}</p>}
    </div>
  )
}
