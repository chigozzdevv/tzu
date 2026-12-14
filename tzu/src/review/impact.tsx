import { ArrowRight } from 'lucide-react'
import type { Run, Snapshot, Terms } from '@/engine/types'
import { Budget, costCell } from '@/review/budget'
import type { Group } from '@/review/evidence'
import { count, percent, selectedMonth, time } from '@/review/summary'
import { clockName, goal, metricName, period, serviceName } from '@/ui/format'

export type Inspect = (index: number, group?: Group, service?: string) => void
type TableProps = {
  snapshot?: Snapshot
  runs: Run[]
  month: string
  inspect?: Inspect
  hideCosts?: boolean
}
export function Comparison({ runs, month, inspect, hideCosts, snapshot }: TableProps) {
  const services = Array.from(new Set(runs.flatMap((r) => r.terms.limits.map((l) => l.service))))
  const mixed = runs.some((r) => r.terms.metric !== runs[0]?.terms.metric)
  const same = runs.every((r) => r.terms.target === runs[0]?.terms.target)
  const costs = runs.some((r) => r.terms.staffing) && !hideCosts
  return (
    <table className="comparison" aria-label="Contract comparison">
      <thead>
        <tr>
          <th>Terms</th>
          {runs.map(({ terms }) => (
            <th key={terms.label}>{terms.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {mixed && (
          <tr>
            <th>Measure</th>
            {runs.map((r) => (
              <td key={r.terms.label}>{metricName(r.terms)}</td>
            ))}
          </tr>
        )}
        {services.map((service) => (
          <tr key={service}>
            <th>
              {serviceName(service, snapshot)}{' '}
              {!mixed && (runs[0]?.terms.metric ? 'resolution' : 'reply')}
            </th>
            {runs.map(({ terms: t }, i) => {
              const minutes = t.limits.find((x) => x.service === service)?.minutes
              return (
                <td key={t.label} className={minutes === null ? 'attention' : ''}>
                  {inspect && minutes === null ? (
                    <button
                      className="bare"
                      type="button"
                      onClick={() => inspect(i, 'excluded', service)}
                    >
                      Excluded
                    </button>
                  ) : (
                    time(minutes)
                  )}
                </td>
              )
            })}
          </tr>
        ))}
        {runs.some((r) => r.terms.calendar) && (
          <tr>
            <th>Clock</th>
            {runs.map((r) => (
              <td key={r.terms.label}>{clockName(r.terms)}</td>
            ))}
          </tr>
        )}
        {!same && (
          <tr>
            <th>Target</th>
            {runs.map((r) => (
              <td key={r.terms.label}>{goal(r.terms.target)}</td>
            ))}
          </tr>
        )}
        <tr>
          <th>On time{same && <small>{goal(runs[0]?.terms.target ?? 0)} target</small>}</th>
          {runs.map((r, i) => {
            const m = selectedMonth(r, month)
            const body = (
              <>
                <strong>{percent(m.rate)}</strong>
                <small>
                  {count(m)}
                  {m.provisional ? ' · Provisional' : ''}
                </small>
              </>
            )
            return (
              <td key={r.terms.label}>
                {inspect ? (
                  <button
                    className="bare score"
                    type="button"
                    aria-label={r.terms.label + ' · ' + count(m) + ' on time'}
                    onClick={() => inspect(i)}
                  >
                    {body}
                  </button>
                ) : (
                  body
                )}
              </td>
            )
          })}
        </tr>
        {costs && (
          <tr>
            <th>
              Operating cost<small>Est. per month</small>
            </th>
            {runs.map((r, i) => (
              <td key={r.terms.label}>
                {costCell(
                  r.terms.staffing,
                  runs.length === 3 ? runs[0]?.terms.staffing : undefined,
                  i === 0 && runs.length === 3,
                )}
              </td>
            ))}
          </tr>
        )}
      </tbody>
    </table>
  )
}
export function Impact({
  snapshot,
  runs,
  review,
  locked,
  fixedBaseline,
  lead,
  month,
  select,
  inspect,
  edit,
  update,
}: {
  runs: Run[]
  snapshot: Snapshot
  review: string
  locked: boolean
  fixedBaseline: boolean
  lead: { title: string; detail: string }
  month: string
  select: (m: string) => void
  inspect: Inspect
  edit: () => void
  update: (terms: Terms[]) => void
}) {
  const first = runs[0]
  if (!first) return null
  const proposal = runs.length - 2
  return (
    <>
      <div className="tc-row">
        <h2>{lead.title}</h2>
        {first.monthly.length > 1 && (
          <select aria-label="Review month" value={month} onChange={(e) => select(e.target.value)}>
            {first.monthly.map((m) => (
              <option value={m.month} key={m.month}>
                {period(m.month)}
              </option>
            ))}
          </select>
        )}
      </div>
      <p className="takeaway">{lead.detail}</p>
      <Comparison snapshot={snapshot} runs={runs} month={month} inspect={inspect} />
      <div className="actions impact-actions">
        <Budget
          runs={runs}
          update={update}
          locked={locked}
          fixedBaseline={fixedBaseline}
          review={review}
        />
        <button
          type="button"
          className="tc-primary"
          onClick={locked ? () => inspect(proposal) : edit}
        >
          {locked ? 'View evidence' : 'Edit counteroffer'}
          <ArrowRight size={16} />
        </button>
      </div>
    </>
  )
}
