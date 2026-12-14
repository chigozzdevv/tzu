import { useState } from 'react'
import { availableHours, costGap, monthlyCost } from '@/engine/options'
import type { Run, Staffing, Terms } from '@/engine/types'
import { visibleRuns } from '@/review/summary'
import { money, poolMembers } from '@/shared/portfolio'
import { useDesk } from '@/ui/desk'

export function costCell(staff?: Staffing, base?: Staffing, first = false) {
  if (!staff) return '—'
  const gap = costGap(staff, base)
  return (
    <>
      <strong>{money(monthlyCost(staff), staff.currency)}</strong>
      <small>
        {first
          ? 'Baseline'
          : gap === null
            ? ''
            : gap === 0
              ? 'No change'
              : (gap > 0 ? '+' : '−') + money(Math.abs(gap), staff.currency)}
      </small>
    </>
  )
}
export function Budget({
  runs: all,
  update,
  review,
  fixedBaseline,
  locked,
}: {
  runs: Run[]
  update: (terms: Terms[]) => void
  review: string
  fixedBaseline: boolean
  locked: boolean
}) {
  const { items } = useDesk()
  const runs = visibleRuns(all)
  const options = runs.map((r) => r.terms.staffing)
  const basis = options.find(Boolean)
  const [edit, set] = useState(!basis)
  const proposal = options.at(-2),
    offer = options.at(-1)
  const gap = runs.length === all.length ? costGap(offer, proposal) : null
  const peers = poolMembers(items, review)
  const [error, warn] = useState('')
  function apply(form: HTMLFormElement) {
    const f = new FormData(form)
    const currency = String(f.get('currency')).trim().toUpperCase()
    if (!Intl.supportedValuesOf('currency').includes(currency)) {
      warn('Enter a three-letter currency code.')
      return
    }
    const pool = String(f.get('pool') ?? '').trim()
    const capacity = String(f.get('capacity') ?? '')
    if (!!pool !== !!capacity) {
      warn('Enter both a team and the monthly hours available for extra work.')
      return
    }
    const data = runs.map(({ terms }, i) =>
      fixedBaseline && i === 0
        ? terms
        : {
            ...terms,
            staffing: {
              base: Number(f.get('base')),
              hourly: Number(f.get('hourly')),
              currency,
              hours: Number(f.get('h' + i)),
              ...(pool ? { pool, capacity: Number(capacity) } : {}),
            },
          },
    )
    const next = data.at(-1)
    if (!next) return
    update(runs.length === all.length ? data : [...data, { ...next, label: 'Counteroffer' }])
    set(false)
    warn('')
  }
  if (!basis && locked) return null
  return (
    <details className="budget">
      <summary>{basis ? 'Cost breakdown' : 'Estimate operating cost'}</summary>
      {basis && !edit && (
        <>
          <table aria-label="Monthly staffing cost">
            <thead>
              <tr>
                <th>Breakdown</th>
                {runs.map((r) => (
                  <th key={r.terms.label}>{r.terms.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>Base staffing</th>
                {runs.map(({ terms: t }) => (
                  <td key={t.label}>
                    {t.staffing ? money(t.staffing.base, t.staffing.currency) : '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <th>Extra coverage</th>
                {runs.map(({ terms: t }) => {
                  const s = t.staffing
                  return (
                    <td key={t.label}>
                      {s ? (
                        <>
                          {money(s.hours * s.hourly, s.currency)}
                          <small>
                            {s.hours}h × {money(s.hourly, s.currency)}
                          </small>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                  )
                })}
              </tr>
              <tr>
                <th>Monthly total</th>
                {runs.map(({ terms: t }) => (
                  <td key={t.label}>
                    {t.staffing ? money(monthlyCost(t.staffing), t.staffing.currency) : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
          {gap !== null && offer && (
            <p>
              {gap === 0
                ? 'Both options have the same estimated cost.'
                : 'The counteroffer costs ' +
                  money(Math.abs(gap), offer.currency) +
                  (gap > 0 ? ' more' : ' less') +
                  ' per month than the proposal.'}
            </p>
          )}
          {runs.slice(-2).map(({ terms: t }) => {
            const capacity = t.staffing && availableHours(t.staffing, peers)
            if (!capacity) return null
            return (
              <p key={t.label} className={capacity.remaining < 0 ? 'attention' : ''}>
                {t.label} · {t.staffing?.pool} · {Math.abs(capacity.remaining)}h{' '}
                {capacity.remaining < 0 ? 'short' : 'available'} per month.{' '}
                {capacity.committed > 0 &&
                  capacity.committed +
                    'h already allocated to ' +
                    capacity.others.map((p) => p.title).join(', ') +
                    '.'}
              </p>
            )
          })}
          {!locked && (
            <button type="button" className="tc-link" onClick={() => set(true)}>
              Edit assumptions
            </button>
          )}
        </>
      )}
      {edit && !locked && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            apply(e.currentTarget)
          }}
        >
          <small>
            Enter your team’s staffing figures. Tzu adds the cost of extra hours to the monthly
            base.
          </small>
          <div className="tc-fields staffing-rates">
            <label>
              Currency
              <input
                name="currency"
                defaultValue={basis?.currency}
                placeholder="USD"
                maxLength={3}
                required
              />
            </label>
            <label>
              Base monthly staffing cost
              <input
                name="base"
                type="number"
                step=".01"
                min="0"
                defaultValue={basis?.base}
                required
              />
            </label>
            <label>
              Cost per extra hour
              <input
                name="hourly"
                type="number"
                step=".01"
                min="0"
                defaultValue={basis?.hourly}
                required
              />
            </label>
          </div>
          <fieldset>
            <legend>Estimated extra hours per month</legend>
            <div className="tc-fields">
              {runs.map(({ terms: t }, i) => (
                <label key={t.label}>
                  {t.label}
                  <input
                    name={'h' + i}
                    type="number"
                    step=".01"
                    min="0"
                    required
                    disabled={fixedBaseline && i === 0}
                    placeholder={
                      fixedBaseline && i === 0 && !t.staffing ? 'Unavailable' : undefined
                    }
                    defaultValue={
                      t.staffing?.hours ?? (!fixedBaseline && t.label === 'Current' ? 0 : undefined)
                    }
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <details>
            <summary>Check shared capacity</summary>
            <small>
              Enter capacity before other commitments. Tzu subtracts hours from active contracts
              with the same team name.
            </small>
            <div className="tc-fields">
              <label>
                Team
                <input
                  name="pool"
                  maxLength={100}
                  list="staffing-teams"
                  defaultValue={basis?.pool}
                />
                <datalist id="staffing-teams">
                  {[...new Set(peers.map(({ staff }) => staff.pool?.trim()).filter(Boolean))].map(
                    (team) => (
                      <option key={team} value={team} />
                    ),
                  )}
                </datalist>
              </label>
              <label>
                Extra hours available per month
                <input
                  name="capacity"
                  type="number"
                  step=".01"
                  min="0"
                  defaultValue={basis?.capacity}
                />
              </label>
            </div>
          </details>
          {error && <p role="alert">{error}</p>}
          <div className="tc-actions">
            <button type="submit">Apply estimate</button>
            {basis && (
              <button className="tc-link" type="button" onClick={() => set(false)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </details>
  )
}
