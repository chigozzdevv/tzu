import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Run, Snapshot, Terms } from '@/engine/types'
import { Budget, costCell } from '@/review/budget'
import { type CostPlan, costPlan } from '@/review/estimates'
import type { Group } from '@/review/evidence'
import { ScenarioHeader } from '@/review/scenario-header'
import { count, percent, selectedMonth, time, visibleRuns } from '@/review/summary'
import { clockName, goal, metricName, period, serviceName } from '@/ui/format'

export type Inspect = (index: number, group?: Group, service?: string) => void
type TableProps = {
  snapshot?: Snapshot
  runs: Run[]
  month: string
  inspect?: Inspect
  hideCosts?: boolean
  capacities?: CostPlan['capacities']
}
export function Comparison({
  runs: all,
  month,
  inspect,
  hideCosts,
  snapshot,
  capacities,
}: TableProps) {
  const runs = visibleRuns(all)
  const services = Array.from(new Set(runs.flatMap((r) => r.terms.limits.map((l) => l.service))))
  const hasBaseline = runs[0]?.terms.label === 'Current'
  const mixed = runs.some((r) => r.terms.metric !== runs[0]?.terms.metric)
  const same = runs.every((r) => r.terms.target === runs[0]?.terms.target)
  const provisional = runs.every((r) => selectedMonth(r, month).provisional)
  const costs = runs.some((r) => r.terms.staffing) && !hideCosts
  const extraOnly = runs.every((r) => r.terms.staffing?.base === undefined)
  return (
    <table className="comparison" aria-label="Contract comparison">
      <thead>
        <tr>
          <th>{mixed || !runs[0] ? 'Terms' : metricName(runs[0].terms)}</th>
          {runs.map(({ terms }) => (
            <ScenarioHeader key={terms.label} label={terms.label} />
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
            <th scope="row">{serviceName(service, snapshot)}</th>
            {runs.map(({ terms }, i) => {
              const minutes = terms.limits.find((limit) => limit.service === service)?.minutes
              return (
                <td key={terms.label} className={minutes === null ? 'attention' : ''}>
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
          <th>
            On time
            {same && <small>{goal(runs[0]?.terms.target ?? 0)} target</small>}
            {provisional && <small>Provisional</small>}
          </th>
          {runs.map((r, i) => {
            const m = selectedMonth(r, month)
            const measured = m.met + m.missed > 0
            const body = (
              <>
                <strong>{percent(m.rate)}</strong>
                {measured && <small>{count(m)}</small>}
                {!provisional && m.provisional && <small>Provisional</small>}
              </>
            )
            return (
              <td key={r.terms.label}>
                {inspect ? (
                  <button
                    className="bare score"
                    type="button"
                    aria-label={
                      r.terms.label +
                      ' · ' +
                      (measured ? count(m) + ' on time' : 'No measured requests')
                    }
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
        {capacities?.some(Boolean) && (
          <tr>
            <th>
              Capacity<small>Per month</small>
            </th>
            {runs.map(({ terms }, i) => {
              const balance = capacities[i]?.remaining
              return (
                <td
                  key={terms.label}
                  className={balance !== undefined && balance < 0 ? 'attention' : ''}
                >
                  {balance === undefined ? (
                    '—'
                  ) : (
                    <>
                      <strong>{Math.abs(balance)}h</strong>{' '}
                      <small>{balance < 0 ? 'short' : 'available'}</small>
                    </>
                  )}
                </td>
              )
            })}
          </tr>
        )}
        {costs && (
          <tr>
            <th>
              {extraOnly ? 'Extra coverage' : 'Operating cost'}
              <small>Est. per month</small>
            </th>
            {runs.map((r, i) => (
              <td key={r.terms.label}>
                {costCell(
                  r.terms.staffing,
                  hasBaseline ? runs[0]?.terms.staffing : undefined,
                  i === 0 && hasBaseline,
                )}
                {!extraOnly && r.terms.staffing && r.terms.staffing.base === undefined && (
                  <small>Extra only</small>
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
  forecast,
  testStaffing,
  snapshot,
  runs,
  costs,
  lead,
  insight,
  manual,
  month,
  select,
  inspect,
  edit,
  update,
}: {
  runs: Run[]
  snapshot: Snapshot
  costs: CostPlan
  forecast?: ReactNode
  testStaffing?: () => void
  insight?: ReactNode
  manual?: boolean
  lead: { title: string; detail: string }
  month: string
  select: (m: string) => void
  inspect: Inspect
  edit: () => void
  update: (terms: Terms[]) => void
}) {
  const { locked } = costs
  const historical = costs.inputs.forecast
    ? costPlan(runs, { ...costs.inputs, forecast: undefined }, costs.peers, costs.fixed, locked)
    : costs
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
      {lead.detail && <p className="takeaway">{lead.detail}</p>}
      {insight}
      <Comparison
        snapshot={snapshot}
        runs={historical.projected}
        month={month}
        inspect={inspect}
        capacities={historical.capacities}
      />
      {manual && <small className="scenario-note">Deadlines entered manually</small>}
      {forecast}
      <div className="actions impact-actions">
        <Budget plan={costs} update={update} testStaffing={testStaffing} />
        <button
          type="button"
          className="tc-primary"
          onClick={locked ? () => inspect(proposal) : edit}
        >
          {locked
            ? 'View evidence'
            : visibleRuns(runs).length === runs.length
              ? 'Edit counteroffer'
              : 'Create counteroffer'}
          <ArrowRight size={16} />
        </button>
      </div>
    </>
  )
}
