import { useState } from 'react'
import { replay } from '@/engine/replay'
import { roles, statuses } from '@/engine/types'
import { counter, current, draft, sample } from '@/samples/renewal'
import { elapsed, fraction, pct } from '@/ui/format'

const runs = [current, draft, counter].map((terms) => replay(sample, terms))
const captions = [
  '4 hours for both services',
  '2 hours for Core only',
  '3 hours for Core, 4 for Integrations',
]

export function Preview() {
  const [index, show] = useState(1)
  const run = runs[index]
  const month = run?.monthly[0]
  if (!run || !month) return null
  return (
    <div className="demo-board">
      <div className="demo-brand">
        <img src="/mark.svg" alt="" width="25" height="25" />
        <span>Northwind renewal</span>
        <small>Fictional</small>
      </div>
      <div className="demo-pick">
        {runs.map((r, i) => (
          <button
            type="button"
            key={r.terms.label}
            aria-pressed={i === index}
            onClick={() => show(i)}
          >
            {r.terms.label}
          </button>
        ))}
      </div>
      <div className="demo-facts" aria-live="polite">
        <div className="demo-rate">{pct(month.rate)}</div>
        <div>
          {fraction(month)} on time
          <br />
          <span>{captions[index]}</span>
        </div>
      </div>
      <div className="demo-matrix" aria-hidden="true">
        {run.rows.map((v) => (
          <i key={v.id} className={v.status} />
        ))}
      </div>
      <div className="demo-key">
        {(['met', 'missed', 'excluded'] as const).map((s) => (
          <span key={s}>
            <i className={s} />
            {month[s]} {statuses[s].toLowerCase()}
          </span>
        ))}
      </div>
      <p className="demo-foot">First public reply · November 2026</p>
    </div>
  )
}
const time = (at: number) =>
  new Date(at).toLocaleTimeString('en-GB', {
    timeZone: sample.zone,
    hour: '2-digit',
    minute: '2-digit',
  })
const tickets = sample.tickets.slice(88).concat(sample.tickets.slice(82, 88))
export function Requests() {
  const [ticket, pick] = useState(tickets[0])
  const row = runs[1]?.rows.find((r) => r.id === ticket?.id)
  if (!ticket || !row) return null
  const events = [
    { id: 'created', at: ticket.created, label: 'Request opened' },
    ...ticket.events.map((e) => ({ id: e.id, at: e.at, label: roles[e.kind] })),
    ...(row.deadline ? [{ id: 'due', at: row.deadline, label: 'Draft deadline' }] : []),
  ].sort((a, b) => a.at - b.at)
  return (
    <>
      <div className="app__pane app__pane--list">
        <div className="rq-head">Northwind · Fictional requests</div>
        <div className="rq-list">
          {tickets.map((t) => {
            const v = runs[1]?.rows.find((r) => r.id === t.id)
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
          <h3>
            {row.status === 'missed' && row.deadline && row.reply
              ? 'Late by ' + elapsed(row.reply.at - row.deadline)
              : statuses[row.status]}
          </h3>
          <p>{row.reason}</p>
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
              timeZone: sample.zone,
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}{' '}
            · {sample.zone}
          </p>
        </div>
      </div>
    </>
  )
}
