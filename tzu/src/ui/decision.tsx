import { useState } from 'react'
import type { Decision } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { timestamp, wording } from '@/ui/format'
import type { Actions, Session } from '@/ui/types'

const labels = {
  revise: 'Request changes',
  defer: 'Defer',
  approve: 'Approve proposal',
  active: 'Confirm effective terms',
}

export function Decisions({
  state,
  update,
  actions,
  canEdit,
  sample,
  index,
}: {
  state: Session
  update: (s: Session) => void
  actions: Actions
  canEdit: boolean
  sample: boolean
  index: number
}) {
  const [selected, choose] = useState(index)
  const [status, setStatus] = useState<Decision['status']>('revise')
  const [reason, setReason] = useState('')
  const { busy, error, note, setNote, task } = useActivity()
  const result = state.results[selected]
  if (!result) return null
  const text = wording(result.terms)
  const previous = state.decisions.at(-1)
  const canActivate = !sample && previous?.selected === selected && previous.status === 'approve'
  const locked = result.monthly.some((m) => m.passed === null)
  return (
    <div className="tc-two">
      <section className="tc-card">
        <h2>Review terms</h2>
        <label>
          Scenario
          <select
            value={selected}
            onChange={(e) => {
              choose(Number(e.target.value))
              setStatus('revise')
            }}
          >
            {state.results.map((r, i) => (
              <option key={r.terms.label} value={i}>
                {r.terms.label}
              </option>
            ))}
          </select>
        </label>
        <blockquote>{text}</blockquote>
        <button
          type="button"
          className="tc-link"
          onClick={() =>
            task(async () => {
              await navigator.clipboard.writeText(text)
              setNote('Wording copied.')
            })
          }
        >
          Copy proposed wording
        </button>
        {locked && <p>Resolve incomplete months and coverage before approval.</p>}
        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              task(async () => {
                const saved = await actions.decide(state, selected, reason, status)
                update({ ...state, decisions: [...state.decisions, saved] })
                setReason('')
                setStatus('revise')
                setNote(sample ? 'Sample decision recorded in this tab.' : 'Decision saved.')
              })
            }}
          >
            <label>
              Decision
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Decision['status'])}
              >
                {(Object.keys(labels) as Decision['status'][])
                  .filter((key) => key !== 'active' || canActivate)
                  .map((key) => (
                    <option disabled={key === 'approve' && locked} value={key} key={key}>
                      {labels[key]}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Reason
              <textarea
                maxLength={500}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <p>
              Saving records your decision in Tzu. It leaves the customer agreement and Jira
              settings unchanged.
            </p>
            <button type="submit" className="tc-primary" disabled={busy || !reason.trim()}>
              Save decision
            </button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        <p role="status">{note}</p>
      </section>
      <section className="tc-card">
        <h2>Decision history</h2>
        {!previous && <p>No decisions on this run yet.</p>}
        {state.decisions
          .slice()
          .reverse()
          .map((d) => (
            <div key={d.id} className="tc-record">
              <strong>
                {labels[d.status]} · {state.results[d.selected]?.terms.label}
              </strong>
              <p>{d.reason}</p>
              <small>
                Revision {d.revision} · {timestamp(d.created, state.analysis.snapshot.zone)}
              </small>
            </div>
          ))}
      </section>
    </div>
  )
}
