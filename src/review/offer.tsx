import { ArrowRight, Copy, GitCompareArrows, Minus, Plus } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { changeLimit } from '@/engine/optimize'
import { maximumDeadline } from '@/engine/schedule'
import type { Run, Snapshot, Terms } from '@/engine/types'
import type { Inspect } from '@/review/impact'
import { margin, percent, sameTerms, selectedMonth, time } from '@/review/summary'
import { useActivity } from '@/ui/activity'
import { Changes } from '@/ui/changes'
import { metricName, period, serviceName, wording } from '@/ui/format'

export function RevisedClause({ text, original }: { text: string; original: string }) {
  const [compare, toggle] = useState(false)
  const { task, note, setNote, error } = useActivity()
  return (
    <div className="clause">
      <div className="tc-row">
        <h3>Revised wording</h3>
        <div className="tc-actions">
          <button
            type="button"
            className="bare"
            aria-expanded={compare}
            onClick={() => toggle(!compare)}
          >
            <GitCompareArrows size={15} />
            {compare ? 'Hide changes' : 'Compare'}
          </button>
          <button
            type="button"
            className="bare"
            aria-label="Copy revised wording"
            onClick={() =>
              task(async () => {
                const { redactor } = await import('@/shared/redact')
                await navigator.clipboard.writeText(redactor().mask(text))
                setNote('Copied')
                window.setTimeout(() => setNote(''), 1800)
              })
            }
          >
            <Copy size={14} />
            {note || 'Copy'}
          </button>
        </div>
      </div>
      <p>{compare ? <Changes before={original} after={text} /> : text}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
function Deadline({
  minutes,
  service,
  edit,
  canExclude,
  max,
}: {
  minutes: number | null
  service: string
  edit: (n: number | null) => void
  canExclude: boolean
  max: number
}) {
  const [raw, set] = useState<string>()
  const unit = minutes && minutes % 60 ? 1 : 60
  const step = unit === 60 ? 60 : 15
  if (!minutes)
    return (
      <button type="button" className="tc-link" onClick={() => edit(Math.min(240, max))}>
        Include
      </button>
    )
  function commit() {
    const value = Number(raw) * unit
    if (Number.isInteger(value) && value >= 1 && value <= max) edit(value)
    set(undefined)
  }
  return (
    <div className="step">
      <button
        type="button"
        className="bare"
        aria-label={'Decrease ' + service + ' deadline'}
        disabled={minutes <= step && !canExclude}
        onClick={() => edit(minutes <= step ? null : minutes - step)}
      >
        <Minus size={14} />
      </button>
      <label>
        <input
          aria-label={service + ' deadline in ' + (unit === 1 ? 'minutes' : 'hours')}
          inputMode="decimal"
          value={raw ?? minutes / unit}
          onChange={(e) => set(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          style={{ width: Math.max(1.3, String(raw ?? minutes / unit).length + 0.3) + 'ch' }}
        />
        {unit === 1 ? 'm' : 'h'}
      </label>
      <button
        type="button"
        className="bare"
        aria-label={'Increase ' + service + ' deadline'}
        disabled={minutes + step > max}
        onClick={() => edit(minutes + step)}
      >
        <Plus size={14} />
      </button>
    </div>
  )
}
export function Offer({
  forecast,
  snapshot,
  runs,
  month,
  inspect,
  update,
  commit,
  original,
  locked,
  busy,
  suggestion,
}: {
  snapshot: Snapshot
  runs: Run[]
  month: string
  inspect: Inspect
  update: (terms: Terms) => void
  commit: () => void
  original: string
  locked: boolean
  busy: boolean
  forecast?: ReactNode
  suggestion?: Terms
}) {
  const offer = runs.at(-1) as Run
  const proposal = runs.at(-2) as Run
  const t = offer.terms
  const identical = sameTerms(t, proposal.terms)
  const m = selectedMonth(offer, month)
  const rows = offer.rows.filter((row) => row.month === month)
  const tickets = new Map(snapshot.tickets.map((ticket) => [ticket.id, ticket]))
  const [all, expand] = useState(false)
  const active = new Set(rows.map((row) => tickets.get(row.id)?.service))
  const relevant = t.limits.filter((l) => active.has(l.service))
  const grouped = t.limits.length > 4 && relevant.length > 0 && relevant.length < t.limits.length
  const cap = maximumDeadline(t.calendar)
  const canExclude = t.limits.filter((l) => l.minutes).length > 1
  const evidence = (group: 'met' | 'missed') => inspect(runs.length - 1, group)
  return (
    <>
      {identical && !locked && <p>Adjust the terms to test a counteroffer.</p>}
      <div className="offer-top">
        <div aria-live="polite">
          {offer.monthly.length > 1 && <small>{period(m.month)}</small>}
          <h2>
            {m.rate === null ? (
              'No measured rate'
            ) : (
              <>
                <strong>{percent(m.rate)}</strong> on time
              </>
            )}
          </h2>
          <p>{margin(m, t.target)}</p>
        </div>
        <div
          className={rows.length > 100 ? 'distribution totals' : 'distribution'}
          aria-hidden="true"
        >
          {rows.length <= 100
            ? rows.map((row) => <span key={row.id} className={row.status} />)
            : (['met', 'missed', 'excluded', 'unknown', 'pending', 'scope'] as const).map(
                (status) =>
                  m[status] > 0 && (
                    <span key={status} className={status} style={{ flex: m[status] }} />
                  ),
              )}
        </div>
        <div className="legend">
          <button type="button" className="bare" disabled={!m.met} onClick={() => evidence('met')}>
            {m.met} on time
          </button>
          <button
            type="button"
            className="bare"
            disabled={!m.missed}
            onClick={() => evidence('missed')}
          >
            {m.missed} missed
          </button>
          {!!(m.unknown + m.scope) && (
            <button
              className="bare"
              type="button"
              onClick={() =>
                inspect(
                  runs.length - 1,
                  m.unknown && m.scope ? 'all' : m.unknown ? 'unknown' : 'scope',
                )
              }
            >
              {m.unknown + m.scope} unverified
            </button>
          )}
          {!!m.pending && (
            <button
              className="bare"
              type="button"
              onClick={() => inspect(runs.length - 1, 'pending')}
            >
              {m.pending} pending
            </button>
          )}
          {!!m.excluded && (
            <button
              type="button"
              className="bare"
              onClick={() => inspect(runs.length - 1, 'excluded')}
            >
              {m.excluded} excluded
            </button>
          )}
        </div>
      </div>
      <table className="deadlines">
        <thead>
          <tr>
            <th>{metricName(t)}</th>
            <th>Proposal</th>
            <th>Counteroffer</th>
            <th>On time</th>
          </tr>
        </thead>
        <tbody>
          {(grouped && !all ? relevant : t.limits).map((l) => {
            const list = rows.filter((v) => tickets.get(v.id)?.service === l.service)
            const success = list.filter((v) => v.status === 'met').length
            const seen = success + list.filter((v) => v.status === 'missed').length
            const before = proposal.terms.limits.find((x) => x.service === l.service)?.minutes
            return (
              <tr key={l.service}>
                <th>{serviceName(l.service, snapshot)}</th>
                <td data-limit={before || undefined}>{time(before, true)}</td>
                <td>
                  {locked ? (
                    time(l.minutes, true)
                  ) : (
                    <Deadline
                      service={serviceName(l.service, snapshot)}
                      minutes={l.minutes}
                      max={cap}
                      canExclude={canExclude}
                      edit={(minutes) => update(changeLimit(t, l.service, minutes))}
                    />
                  )}
                </td>
                <td>
                  <button
                    className="bare"
                    type="button"
                    disabled={!list.length}
                    onClick={() => inspect(runs.length - 1, 'all', l.service)}
                  >
                    {l.minutes && seen ? success + ' / ' + seen : '—'}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {grouped && (
        <button type="button" className="tc-link" aria-expanded={all} onClick={() => expand(!all)}>
          {all ? 'Show active request types' : 'Show all ' + t.limits.length + ' request types'}
        </button>
      )}
      {!locked && (
        <details className="adjust">
          <summary>Coverage and target</summary>
          <div className="tc-fields">
            {t.limits.map((l) => (
              <label key={l.service} className="tc-check">
                <input
                  type="checkbox"
                  checked={!!l.minutes}
                  disabled={!!l.minutes && !canExclude}
                  onChange={(e) =>
                    update(changeLimit(t, l.service, e.target.checked ? Math.min(cap, 240) : null))
                  }
                />
                {serviceName(l.service, snapshot)}
              </label>
            ))}
            <label>
              Monthly target (%)
              <input
                type="number"
                step=".01"
                min={0}
                max={100}
                defaultValue={t.target / 100}
                onBlur={(e) => {
                  if (e.target.value && e.target.checkValidity()) {
                    const { staffing: _, ...terms } = t
                    if (Math.round(Number(e.target.value) * 100) !== t.target)
                      update({ ...terms, target: Math.round(Number(e.target.value) * 100) })
                  } else e.target.value = String(t.target / 100)
                }}
              />
            </label>
          </div>
        </details>
      )}
      {forecast}
      {!identical && <RevisedClause text={wording(t, snapshot)} original={original} />}
      <div className="actions">
        {!locked && suggestion && (
          <button className="tc-link" type="button" onClick={() => update(suggestion)}>
            Restore suggested terms
          </button>
        )}
        <button
          type="button"
          className="tc-primary"
          disabled={busy || (!locked && identical)}
          onClick={commit}
        >
          {locked ? 'View decision' : 'Save counteroffer'}
          <ArrowRight size={16} />
        </button>
      </div>
    </>
  )
}
