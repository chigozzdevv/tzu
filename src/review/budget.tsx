import { useState } from 'react'
import { costGap, extraCost, monthlyCost } from '@/engine/options'
import type { Staffing, Terms } from '@/engine/types'
import { CostForm } from '@/review/cost-form'
import type { CostPlan } from '@/review/estimates'
import { money } from '@/shared/portfolio'
import { Dialog } from '@/ui/overlay'

export function costCell(staff?: Staffing, base?: Staffing, first = false) {
  if (!staff) return '—'
  const gap = costGap(staff, base)
  return (
    <>
      <strong>{money(monthlyCost(staff) ?? extraCost(staff), staff.currency)}</strong>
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
  plan,
  update,
  testStaffing,
}: {
  plan: CostPlan
  update: (terms: Terms[]) => void
  testStaffing?: () => void
}) {
  const { projected: runs, capacities, hasOffer, locked, basis, pending, complete } = plan
  const capacity = capacities[runs.findIndex((r) => r.terms.label === 'Proposal')]
  const [edit, set] = useState(false)
  const [expanded, expand] = useState(false)
  const proposal = runs.at(-2)?.terms.staffing,
    offer = runs.at(-1)?.terms.staffing
  const gap = hasOffer ? costGap(offer, proposal) : null
  const origins = [...new Set(Object.values(basis.sources))]
  const breakdown = complete || locked || plan.hasEstimate
  const baseKnown = runs.some((r) => r.terms.staffing?.base !== undefined)
  function apply(data: Terms[]) {
    const next = data.at(-1)
    if (!next) return
    update(hasOffer ? data : [...data, { ...next, label: 'Counteroffer' }])
    expand(true)
    set(false)
  }
  if (locked && !runs.some((r) => r.terms.staffing)) return null
  return (
    <>
      {breakdown ? (
        <details
          className="budget"
          open={expanded}
          onToggle={(e) => {
            if (e.target === e.currentTarget) expand(e.currentTarget.open)
          }}
        >
          <summary>Cost breakdown</summary>
          {origins.includes('Forecast') && (
            <small>Applying forecast hours uses them as the monthly budget for these terms.</small>
          )}
          {pending && (
            <small>
              Estimate from {origins.join(' and ')}. Apply it to use these figures in the review.
            </small>
          )}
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
              {baseKnown && (
                <tr>
                  <th>Base staffing</th>
                  {runs.map(({ terms: t }) => (
                    <td key={t.label}>
                      {t.staffing?.base !== undefined
                        ? money(t.staffing.base, t.staffing.currency)
                        : '—'}
                    </td>
                  ))}
                </tr>
              )}
              <tr>
                <th>Extra coverage</th>
                {runs.map(({ terms: t }) => {
                  const s = t.staffing
                  return (
                    <td key={t.label}>
                      {s ? (
                        <>
                          {money(extraCost(s), s.currency)}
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
              {baseKnown && (
                <tr>
                  <th>Monthly total</th>
                  {runs.map(({ terms: t }) => {
                    const total = t.staffing && monthlyCost(t.staffing)
                    return (
                      <td key={t.label}>
                        {total !== undefined && t.staffing
                          ? money(total, t.staffing.currency)
                          : '—'}
                      </td>
                    )
                  })}
                </tr>
              )}
            </tbody>
          </table>
          {gap !== null && offer && (
            <p>
              {gap === 0
                ? 'Both options have the same estimated cost.'
                : (offer.base === undefined
                    ? 'Extra coverage for the counteroffer costs '
                    : 'The counteroffer costs ') +
                  money(Math.abs(gap), offer.currency) +
                  (gap > 0 ? ' more' : ' less') +
                  ' per month than the proposal.'}
            </p>
          )}
          {capacity && capacity.committed > 0 && (
            <p>
              {basis.values.pool} has {capacity.committed}h per month allocated to{' '}
              {capacity.others.map((p) => p.title).join(', ')}.
            </p>
          )}
          {!locked && (
            <div className="tc-actions">
              {pending && (
                <button type="button" onClick={() => apply(runs.map((r) => r.terms))}>
                  Apply estimate
                </button>
              )}
              <button type="button" className="tc-link" onClick={() => set(true)}>
                Edit assumptions
              </button>
            </div>
          )}
        </details>
      ) : (
        <button className="tc-link" type="button" onClick={() => set(true)}>
          {origins.length ? 'Complete cost estimate' : 'Estimate operating cost'}
        </button>
      )}
      {edit && !locked && (
        <Dialog title="Monthly cost estimate" close={() => set(false)}>
          <div className="budget">
            <CostForm
              plan={plan}
              edit={breakdown}
              apply={apply}
              cancel={() => set(false)}
              testStaffing={testStaffing}
            />
          </div>
        </Dialog>
      )}
    </>
  )
}
