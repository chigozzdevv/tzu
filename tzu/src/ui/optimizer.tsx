import { useState } from 'react'
import { optimize } from '@/engine/optimize'
import type { Snapshot, Terms } from '@/engine/types'
import { duration, period, wording } from '@/ui/format'

export function Optimizer({
  base,
  snapshot,
  apply,
}: {
  base: Terms
  snapshot: Snapshot
  apply?: (terms: Terms) => void
}) {
  const choices = base.limits.filter((t) => t.minutes !== null)
  const [service, setService] = useState(choices[0]?.service ?? '')
  const [times, setTimes] = useState('120, 180, 240')
  const [minimum, setMinimum] = useState(1)
  const values = times.split(',').map(Number)
  const valid =
    values.length <= 20 &&
    values.every((n) => Number.isSafeInteger(n) && n > 0 && n <= 525600) &&
    minimum > 0 &&
    Number.isSafeInteger(minimum)
  const data = valid && service ? optimize(snapshot, base, service, values, minimum) : null
  return (
    <section className="tc-card tc-offer">
      <h2>Find a counteroffer</h2>
      <p>Keep baseline services covered. Test each deadline in every month.</p>
      <div className="tc-fields">
        <label>
          Service
          <select value={service} onChange={(e) => setService(e.target.value)}>
            {choices.map((l) => (
              <option key={l.service}>{l.service}</option>
            ))}
          </select>
        </label>
        <label>
          Tested minutes
          <input value={times} onChange={(e) => setTimes(e.target.value)} />
        </label>
        <label>
          Minimum covered per month
          <input
            type="number"
            min={1}
            value={minimum || ''}
            onChange={(e) => setMinimum(Number(e.target.value))}
          />
        </label>
      </div>
      {!data ? (
        <p>Choose up to 20 positive whole-minute values and a minimum volume.</p>
      ) : (
        <>
          <div className="tc-candidates">
            {data.tested.map((t) => (
              <div key={t.minutes}>
                <b>{duration(t.minutes)}</b>
                <span>
                  {t.violations.length
                    ? 'Check ' + t.violations.map(period).join(', ')
                    : 'Meets target'}
                </span>
              </div>
            ))}
          </div>
          {data.best ? (
            <>
              <h3>
                {duration(data.best.minutes)} for {service} is the fastest tested option.
              </h3>
              <p>
                {period(data.best.worst)} is the limiting month.{' '}
                {data.best.margin === 0
                  ? 'No margin above the target.'
                  : (data.best.margin ?? 0).toFixed(2) + ' percentage points of margin.'}{' '}
                {data.alternative
                  ? 'Next qualifying option is ' + duration(data.alternative.minutes) + '.'
                  : ''}
              </p>
              <blockquote>Draft for review · {wording(data.best.terms)}</blockquote>
              {apply && (
                <button
                  type="button"
                  className="tc-primary"
                  onClick={() => data.best && apply({ ...data.best.terms, label: 'Counteroffer' })}
                >
                  Use counteroffer
                </button>
              )}
            </>
          ) : (
            <p>
              No tested option met all constraints. Check coverage, provisional months and missed
              replies.
            </p>
          )}
        </>
      )}
    </section>
  )
}
