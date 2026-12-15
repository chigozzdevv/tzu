import { useState } from 'react'
import { roles, statuses } from '@/engine/types'
import { time as duration } from '@/review/summary'
import { proposal as run, support } from '@/site/support'

const time = (at: number) =>
  new Date(at).toLocaleTimeString('en-GB', {
    timeZone: support.zone,
    hour: '2-digit',
    minute: '2-digit',
  })
const tickets = [76, 31, 87, 92, 98, 65].flatMap((i) => support.tickets[i] ?? [])
export function Requests() {
  const [ticket, pick] = useState(tickets[0])
  const row = run.rows.find((r) => r.id === ticket?.id)
  if (!ticket || !row) return null
  const response = ticket.events.find((e) => e.kind === 'support')
  const minutes = response ? (response.at - ticket.created) / 60000 : 0
  const scale = 350 / 300
  const stop = minutes * scale
  const events = [
    { id: 'created', at: ticket.created, label: 'Request opened' },
    ...ticket.events.map((e) => ({ id: e.id, at: e.at, label: roles[e.kind] })),
    ...(row.deadline ? [{ id: 'due', at: row.deadline, label: 'Proposed deadline' }] : []),
  ].sort((a, b) => a.at - b.at)
  return (
    <>
      <div className="app__pane app__pane--list">
        <div className="rq-head">Jira requests</div>
        <select
          className="rq-choose"
          aria-label="Request"
          value={ticket.id}
          onChange={(e) => pick(tickets.find((t) => t.id === e.target.value))}
        >
          {tickets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.key} · {t.service}
            </option>
          ))}
        </select>
        <div className="rq-list">
          {tickets.map((t) => {
            const v = run.rows.find((r) => r.id === t.id)
            return (
              <button type="button" key={t.id} onClick={() => pick(t)} aria-pressed={ticket === t}>
                <span>{t.key}</span>
                <span>{t.service}</span>
                <span>{v ? statuses[v.status] : ''}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="app__pane app__pane--open" aria-live="polite">
        <div className="rq-head">
          {ticket.key} · {ticket.service}
        </div>
        <div className="rq-detail">
          <strong className="rq-status">
            {row.status === 'missed' && row.deadline && row.reply
              ? 'Late by ' + duration((row.reply.at - row.deadline) / 60_000)
              : statuses[row.status]}
          </strong>
          <p>{row.reason}</p>
          <svg
            className="demo-reply"
            viewBox="0 0 360 46"
            preserveAspectRatio="xMinYMid meet"
            role="img"
            aria-label={'First support reply after ' + minutes + ' minutes'}
          >
            <title>Elapsed minutes from opening</title>
            <rect x={0} y={5} width={350} height={9} rx={3} fill="var(--line)" />
            <rect x={0} y={5} width={stop} height={9} rx={3} fill="var(--accent)" />
            {row.deadline && <path d="M140 0v19" stroke="#d9742b" strokeWidth={4} />}
            <text x="0" y="37" fill="var(--muted)" fontSize="13">
              Opened
            </text>
            {row.deadline && (
              <text x="140" y="37" textAnchor="middle" fill="var(--late)" fontSize="13">
                2 hr due
              </text>
            )}
            <text x="350" y="37" textAnchor="end" fill="var(--accent)" fontSize="13">
              {minutes} min to reply
            </text>
          </svg>
          <ol>
            {events.map((e) => (
              <li key={e.id} data-due={e.id === 'due'}>
                <time>{time(e.at)}</time>
                {e.label}
              </li>
            ))}
          </ol>
          <p>
            {new Date(ticket.created).toLocaleDateString('en-GB', {
              timeZone: support.zone,
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}{' '}
            · {support.zone}
          </p>
        </div>
      </div>
    </>
  )
}
