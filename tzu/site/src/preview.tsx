import { useState } from 'react'
import icon from '@/brand/tzu-icon.svg?no-inline'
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
        <img loading="lazy" src={icon} alt="" width="25" height="25" />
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
      <svg
        className="demo-matrix"
        role="img"
        aria-label="One block for each of the 100 fictional requests"
        viewBox="0 0 496 220"
        preserveAspectRatio="none"
      >
        <title>First reply results for {run.terms.label}</title>
        <defs>
          <pattern
            id="diagonal"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#3a4231" />
            <rect width="2" height="6" fill="#879573" />
          </pattern>
        </defs>
        {run.rows.map((v, i) => (
          <rect
            key={v.id}
            x={(i % 20) * 25}
            y={Math.floor(i / 20) * 45}
            width="21"
            height="40"
            rx="3"
            fill={
              v.status === 'met' ? '#dafa9c' : v.status === 'missed' ? '#ffa87a' : 'url(#diagonal)'
            }
          >
            <title>{'Request ' + v.id + ' · ' + statuses[v.status]}</title>
          </rect>
        ))}
      </svg>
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
  const response = ticket.events.find((e) => e.kind === 'support')
  const minutes = response ? (response.at - ticket.created) / 60000 : 0
  const stop = (minutes / 240) * 285
  const events = [
    { id: 'created', at: ticket.created, label: 'Request opened' },
    ...ticket.events.map((e) => ({ id: e.id, at: e.at, label: roles[e.kind] })),
    ...(row.deadline ? [{ id: 'due', at: row.deadline, label: 'Draft deadline' }] : []),
  ].sort((a, b) => a.at - b.at)
  return (
    <>
      <div className="app__pane app__pane--list">
        <div className="rq-head">Northwind · Fictional requests</div>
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
          {tickets
            .filter((_, i) => [0, 1, 2, 6, 9, 12].includes(i))
            .map((t) => {
              const v = runs[1]?.rows.find((r) => r.id === t.id)
              return (
                <button
                  type="button"
                  key={t.id}
                  onClick={() => pick(t)}
                  aria-pressed={ticket === t}
                >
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
              ? 'Late by ' + elapsed(row.reply.at - row.deadline)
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
            <rect x={0} y={5} width={285} height={9} rx={3} fill="#444" />
            <rect x={0} y={5} width={stop} height={9} rx={3} fill="#dafa9c" />
            {row.deadline && <path d="M142.5 0v19" stroke="#ffa87a" strokeWidth={4} />}
            <text x="0" y="37" fill="#dbdbdb" fontSize="13">
              Opened
            </text>
            {row.deadline && (
              <text x="142.5" y="37" textAnchor="middle" fill="#ffa87a" fontSize="13">
                2 hr due
              </text>
            )}
            <text x="285" y="37" textAnchor="end" fill="#dafa9c" fontSize="13">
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
