import { useEffect, useRef } from 'react'
import { availableHours } from '@/engine/options'
import { type Forecast, recommended } from '@/forecast/simulate'
import type { CostPlan } from '@/review/estimates'
import { Roster } from '@/review/roster'
import { percent } from '@/review/summary'
import type { ForecastState } from '@/review/use-forecast'
import { money } from '@/shared/portfolio'
import { period } from '@/ui/format'
import { Spinner } from '@/ui/spinner'
import type { Session } from '@/ui/types'

function Outcomes({ result, costs }: { result: Forecast; costs: CostPlan }) {
  const { rows, trials, goal } = result
  const options = rows.map((row) => {
    const choice = recommended(row.options, goal)
    const rate =
      costs.runs.find((r) => r.terms.label === row.label)?.terms.staffing ?? costs.basis.values
    const { currency, hourly, pool, capacity } = rate
    const price =
      choice && currency && hourly !== undefined
        ? { amount: choice.hours * hourly, currency }
        : undefined
    const remaining =
      choice && !costs.teamIssue
        ? availableHours({ pool, capacity, hours: choice.hours }, costs.peers)?.remaining
        : undefined
    return { ...row, choice, price, remaining }
  })
  const proposal = options.find((row) => row.label === 'Proposal')?.price
  const offer = options.find((row) => row.label === 'Counteroffer')?.price
  const priced = options.some((row) => row.price)
  const gap = offer && proposal?.currency === offer.currency ? offer.amount - proposal.amount : 0
  return (
    <>
      <table aria-label="Staffing forecast">
        <thead>
          <tr>
            <th>Terms</th>
            <th>
              On target<small>Regular shifts</small>
            </th>
            <th>
              Extra hours<small>To reach {goal}%</small>
            </th>
            {priced && <th>Extra cost</th>}
          </tr>
        </thead>
        <tbody>
          {options.map(({ label, options, choice, price, remaining }) => {
            const regular = options[0]
            return (
              <tr key={label}>
                <th>{label}</th>
                <td>{regular && percent(regular.successes / trials)}</td>
                <td>
                  {!choice ? (
                    'Unmet'
                  ) : (
                    <>
                      <strong>{choice.hours}h</strong>
                      {choice.hours > 0 && (
                        <small>{percent(choice.successes / trials)} on target</small>
                      )}
                      {remaining !== undefined && remaining < 0 && (
                        <small className="attention">{-remaining}h short</small>
                      )}
                    </>
                  )}
                </td>
                {priced && <td>{price ? money(price.amount, price.currency) : '—'}</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      {gap !== 0 && offer && (
        <p>
          The counteroffer costs {money(Math.abs(gap), offer.currency)} {gap < 0 ? 'less' : 'more'}{' '}
          in extra shifts for {period(result.demand.month)}.
        </p>
      )}
      <small>
        On target shows how often the monthly commitment was met in {trials.toLocaleString('en-US')}{' '}
        simulations.{' '}
        {options.some((r) => !r.choice) && 'Unmet means no tested schedule reached your goal.'}
      </small>
      <details>
        <summary>Shift results</summary>
        <table aria-label="Simulated shifts">
          <thead>
            <tr>
              <th>Terms</th>
              <th>Extra people</th>
              <th>
                On time<small>Middle 80%</small>
              </th>
              <th>Months on target</th>
            </tr>
          </thead>
          <tbody>
            {rows.flatMap((r) =>
              r.options.map((o) => (
                <tr key={r.label + o.extra}>
                  <th>{r.label}</th>
                  <td>{o.extra}</td>
                  <td>
                    {percent(o.rate.median)}
                    <small>
                      {percent(o.rate.low)} – {percent(o.rate.high)}
                    </small>
                  </td>
                  <td>
                    {o.successes} / {trials}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
        <small>
          Requests queue in arrival order, including excluded work. Staff resume unfinished requests
          on their next shift. The same arrivals are used for every option.
        </small>
      </details>
    </>
  )
}

export function ForecastPanel({
  state,
  costs,
  session,
  collect,
}: {
  state: ForecastState
  costs: CostPlan
  session: Session
  collect?: () => void
}) {
  const { input, result, pending, problem, plan } = state
  const { editing: edit, edit: show } = state
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (edit) panel.current?.scrollIntoView({ block: 'start' })
  }, [edit])
  if (!input) return null
  if ('problem' in input) {
    const message = input.problem.replace(/20\d\d-\d\d/g, period)
    return (
      <div className="forecast-gap">
        <small>
          <strong>Forecast</strong> · {message}
        </small>
        {collect && (
          <button type="button" className="tc-link" onClick={collect}>
            Set history
          </button>
        )}
      </div>
    )
  }
  const { month, requests, error, tests, window } = input.demand
  return (
    <section ref={panel} className="forecast" aria-label="Workload forecast">
      <div className="tc-row">
        <div>
          <h3>{period(month)} forecast</h3>
          <p>
            <strong>{requests.median.toLocaleString('en-US')} requests</strong>
            {requests.low !== requests.high &&
              ' · Planning range ' + requests.low + '–' + requests.high}
          </p>
        </div>
        {!edit && !input.demand.repeat && (
          <button type="button" onClick={() => show(true)}>
            {plan ? 'Edit staffing' : 'Test staffing'}
          </button>
        )}
      </div>
      {input.demand.repeat && (
        <p>Based on the last complete month. Earlier tests did not support a staffing estimate.</p>
      )}
      {edit && !input.demand.repeat ? (
        <Roster
          snapshot={session.analysis.snapshot}
          tickets={input.tickets}
          metric={session.analysis.scenarios.at(-1)?.metric}
          effort={session.staffing?.effort ?? []}
          plan={plan}
          apply={(next) => {
            state.setPlan(next)
            show(false)
          }}
          cancel={() => show(false)}
        />
      ) : (
        <>
          {pending && <Spinner label="Simulating shifts" />}
          {problem && (
            <div role="status">
              {problem}{' '}
              <button type="button" className="tc-link" onClick={state.retry}>
                Retry
              </button>
            </div>
          )}
          {!!result?.backlog && (
            <small>{result.backlog} unfinished requests enter the queue first.</small>
          )}
          {result && <Outcomes result={result} costs={costs} />}
          <details>
            <summary>Forecast accuracy</summary>
            <p>
              Demand error was {percent(error)} across {tests.length} earlier months.
              {input.demand.repeat && input.demand.simulationError !== undefined
                ? ' The simulation had ' + percent(input.demand.simulationError) + ' error.'
                : input.demand.baselineError !== undefined &&
                  ' Repeating the last closed month gave ' +
                    percent(input.demand.baselineError) +
                    ' error.'}{' '}
              {input.demand.repeat
                ? 'The range reflects recent errors in repeating the last monthly total.'
                : 'The range includes variation in the simulations and recent forecast misses.'}
            </p>
            <table aria-label="Demand backtest">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Forecast</th>
                  <th>Actual</th>
                </tr>
              </thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.month}>
                    <th>{period(t.month)}</th>
                    <td>{Math.round(t.predicted)}</td>
                    <td>{t.actual}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <small>
              {input.demand.repeat
                ? ''
                : input.demand.seasonal
                  ? 'The same month last year performed best in earlier tests.'
                  : 'Simulations sample matching weekdays from the last ' +
                    window +
                    ' complete months.'}{' '}
              These tests measure demand only. Staffing depends on coverage, handling time and
              backlog.
            </small>
          </details>
        </>
      )}
    </section>
  )
}
