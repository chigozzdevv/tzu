import { useEffect, useId, useRef, useState } from 'react'
import type { Terms } from '@/engine/types'
import { shiftMonth } from '@/forecast/demand'
import { costInputs, type Draft, priceInputs } from '@/review/cost-inputs'
import { type Basis, type CostPlan, hoursKey } from '@/review/estimates'
import { PayrollSettings, usePayroll } from '@/review/operations'
import type { Feed } from '@/shared/operations'
import { money } from '@/shared/portfolio'
import { type Field, fields, labels, teamKey } from '@/shared/staffing'
import { period } from '@/ui/format'
import { Spinner } from '@/ui/spinner'

const labelOf = (key: Field) => (key === 'currency' ? 'Currency' : labels[key])

function Sources({ basis, edit }: { basis: Basis; edit: () => void }) {
  const groups = new Map<string, string[]>()
  const { values, sources } = basis
  const currency = values.currency
  for (const key of fields) {
    const value = values[key],
      source = sources[key]
    if (!source || value === undefined) continue
    if (key === 'currency' && (values.base !== undefined || values.hourly !== undefined)) continue
    const entries = groups.get(source) ?? []
    if (typeof value === 'string') entries.push(value)
    else if (key === 'base' || key === 'hourly') {
      const amount = currency ? money(value, currency) : value.toLocaleString('en-US')
      entries.push(key === 'base' ? amount + ' base' : amount + '/h')
    } else if (key === 'capacity') entries.push(value + 'h capacity')
    else entries.push(labels[key].split(' ')[0] + ' ' + value + 'h')
    groups.set(source, entries)
  }
  if (!groups.size) return null
  return (
    <div className="known-costs">
      <div>
        {[...groups].map(([source, entries]) => (
          <p key={source}>
            <strong>{source}</strong> {entries.join(' · ')}
          </p>
        ))}
      </div>
      <button type="button" className="tc-link" onClick={edit}>
        Edit figures
      </button>
    </div>
  )
}

type Props = {
  plan: CostPlan
  edit: boolean
  apply: (terms: Terms[]) => void
  cancel: () => void
  testStaffing?: () => void
}

export function CostForm({ plan, edit, apply, cancel, testStaffing }: Props) {
  const id = useId()
  const { runs, fixed, inputs, ratePeers } = plan
  const connection = inputs.connection
  const payroll = usePayroll(connection?.review, true)
  const { feed } = payroll
  const [chosen, pick] = useState<string>()
  const [custom, write] = useState<Draft>({})
  const [accepted, confirm] = useState<Feed>()
  const [all, showAll] = useState(edit)
  const [error, warn] = useState('')
  const details = useRef<HTMLDetailsElement>(null)
  const defaultTeam =
    plan.basis.values.pool ?? (plan.basis.conflicts.includes('pool') ? '' : (feed?.team ?? ''))
  const team = chosen ?? defaultTeam
  const useImport = !!feed && feed === accepted
  const { basis, cost, capacity, worked, current } = costInputs(
    plan,
    team,
    feed ?? undefined,
    useImport,
  )
  const { values, conflicts } = basis
  const draft: Draft = { ...custom }
  for (const field of fields) {
    if (values[field] !== undefined && (draft[field] === undefined || !all))
      draft[field] = String(values[field])
  }
  const totals = priceInputs(plan, draft, team.trim())
  const needs = (key: Field) => all || values[key] === undefined
  const options = runs.filter(({ terms }) => !(fixed && terms.label === 'Current'))
  const started =
    all ||
    (runs.length === 1 && !testStaffing) ||
    options.some(({ terms }) => draft[hoursKey(terms.label)] !== undefined)
  const missing = options.filter(({ terms }) => needs(hoursKey(terms.label)))
  const extra = missing.filter(({ terms }) => {
    const key = hoursKey(terms.label)
    return (
      runs.length === 1 || terms.staffing || draft[key] !== undefined || conflicts.includes(key)
    )
  })
  const add = missing.filter((r) => !extra.includes(r))
  const teams = [...new Set(ratePeers.flatMap(({ staff }) => (staff.pool ? [staff.pool] : [])))]
  const needsTeam = all || !defaultTeam
  const chooseTeam =
    !all && needsTeam && (conflicts.includes('pool') || values.capacity !== undefined)
  const optionalFields = needs('base') || needs('capacity') || (needsTeam && !chooseTeam)
  const settings = connection && <PayrollSettings {...connection} team={team} state={payroll} />
  const offerImport =
    !!feed && !!current && (cost !== undefined || capacity !== undefined || worked !== undefined)
  useEffect(() => {
    if (offerImport && details.current?.open) {
      details.current.open = false
      details.current.closest('dialog')?.scrollTo(0, 0)
    }
  }, [offerImport])
  if (payroll.loading || inputs.forecasting) return <Spinner label="Checking available figures" />
  function update(key: Field, value: string) {
    write({ ...custom, [key]: value })
    warn('')
  }
  function numeric(field: Field, label: string = labelOf(field), optional = false) {
    return (
      <label key={field}>
        {label}
        <input
          type="number"
          name={field}
          form={id}
          inputMode="decimal"
          min="0"
          max={1e10}
          step="0.01"
          required={!optional}
          value={draft[field] ?? ''}
          onChange={(e) => update(field, e.target.value)}
        />
      </label>
    )
  }
  const teamField = (
    <label>
      Team
      <input
        name="pool"
        list={id + '-teams'}
        value={team}
        maxLength={100}
        onChange={(e) => {
          const value = e.target.value
          if (teamKey(team) !== teamKey(value)) {
            confirm(undefined)
            if (
              teamKey(team) &&
              (teamKey(team) === teamKey(defaultTeam) ||
                teams.some((t) => teamKey(t) === teamKey(team)))
            )
              write({})
          }
          pick(value)
          warn('')
        }}
      />
      <datalist id={id + '-teams'}>
        {teams.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  )
  return (
    <div className="cost-form">
      {chooseTeam && (
        <div>
          {teamField}
          {!!teams.length && <small>Choose a team to reuse its rates.</small>}
        </div>
      )}
      {offerImport &&
        (useImport ? (
          <div className="tc-row" role="status">
            <strong>{team}</strong>
            <button
              type="button"
              className="tc-link"
              onClick={() => {
                confirm(undefined)
                warn('')
              }}
            >
              Undo
            </button>
          </div>
        ) : (
          <div className="linked-totals">
            <strong>{team}</strong>
            {cost !== undefined && (
              <p>
                Gusto · {period(shiftMonth(current, -1))} · {money(cost, 'USD')}
              </p>
            )}
            {capacity !== undefined && (
              <p>
                Deputy · {period(shiftMonth(current, 1))} · {capacity}h available
              </p>
            )}
            {worked !== undefined && (
              <p>
                Deputy · {period(shiftMonth(current, -1))} · {worked}h worked
              </p>
            )}
            <small>
              {cost !== undefined &&
                'Use payroll only if it covers this team and excludes extra hours. '}
              {capacity !== undefined && 'Shifts must be reserved for extra coverage. '}
              {worked !== undefined &&
                'Use approved hours only if they cover extra work on the current agreement.'}
            </small>
            <button
              type="button"
              className="tc-link"
              onClick={() => {
                const next = { ...custom }
                if (cost !== undefined) {
                  delete next.currency
                  delete next.base
                }
                if (capacity !== undefined) delete next.capacity
                if (worked !== undefined) delete next.current
                write(next)
                confirm(feed)
                warn('')
              }}
            >
              Use in estimate
            </button>
          </div>
        ))}
      {!all && <Sources basis={basis} edit={() => showAll(true)} />}
      {!all && conflicts.length > 0 && (
        <small role="status">
          Check conflicting figures for {conflicts.map((k) => labelOf(k).toLowerCase()).join(', ')}.
        </small>
      )}
      {payroll.failed && (
        <small role="status">Couldn’t verify payroll. Open Payroll and shifts to retry.</small>
      )}
      {!all && inputs.jira?.unavailable && <small>Some Jira figures could not be verified.</small>}
      {!started && (
        <>
          <small>
            {inputs.forecast
              ? 'None of the tested shifts met the staffing goal. Try a different schedule.'
              : testStaffing
                ? 'Test your shifts to estimate extra hours for each option.'
                : 'Jira timestamps alone can’t tell us how many extra staff hours to budget.'}
          </small>
          <div className="tc-actions">
            {testStaffing && (
              <button
                type="button"
                onClick={() => {
                  cancel()
                  testStaffing()
                }}
              >
                Test staffing
              </button>
            )}
            <button className="tc-link" type="button" onClick={() => update('proposal', '')}>
              Enter planned hours
            </button>
          </div>
        </>
      )}
      {started && (
        <form
          id={id}
          onSubmit={(e) => {
            e.preventDefault()
            if (!totals.terms) return warn(totals.error)
            apply(totals.terms)
          }}
        >
          {(needs('currency') || needs('hourly')) && (
            <div className="cost-rate">
              {needs('currency') && (
                <label>
                  Currency
                  <input
                    name="currency"
                    required
                    maxLength={3}
                    autoComplete="off"
                    placeholder="Code"
                    list={id + '-currencies'}
                    value={draft.currency ?? ''}
                    onChange={(e) => update('currency', e.target.value.toUpperCase())}
                  />
                  <datalist id={id + '-currencies'}>
                    {Intl.supportedValuesOf('currency').map((code) => (
                      <option key={code} value={code} />
                    ))}
                  </datalist>
                </label>
              )}
              {needs('hourly') && numeric('hourly')}
            </div>
          )}
          {extra.length === 1 && runs.length === 1
            ? numeric('proposal', 'Extra hours per month')
            : extra.length > 0 && (
                <fieldset>
                  <legend>Extra hours per month</legend>
                  <div className="cost-hours">
                    {extra.map(({ terms }) =>
                      numeric(hoursKey(terms.label), terms.label, !terms.staffing),
                    )}
                  </div>
                </fieldset>
              )}
          {!!add.length && (
            <div className="tc-actions">
              {add.map(({ terms }) => (
                <button
                  key={terms.label}
                  className="tc-link"
                  type="button"
                  onClick={() => update(hoursKey(terms.label), '')}
                >
                  Add {terms.label.toLowerCase()} hours
                </button>
              ))}
            </div>
          )}
        </form>
      )}
      {optionalFields ? (
        <details
          ref={details}
          className="cost-options"
          open={conflicts.includes('base') || conflicts.includes('capacity')}
        >
          <summary>Payroll and capacity</summary>
          <div className="cost-choices">
            {needs('base') && numeric('base', 'Monthly payroll excluding extra hours', true)}
            {((needsTeam && !chooseTeam) || needs('capacity')) && (
              <div className="cost-pool">
                {needsTeam && !chooseTeam && teamField}
                {needs('capacity') && numeric('capacity', 'Monthly extra hours available', true)}
              </div>
            )}
            {needsTeam && !chooseTeam && !!teams.length && (
              <small>Choose a team to reuse its rates.</small>
            )}
            {needs('capacity') && (
              <small>Tzu subtracts hours already promised to other contracts.</small>
            )}
            {settings}
          </div>
        </details>
      ) : (
        settings
      )}
      {totals.extra !== undefined && (
        <div className="cost-preview" aria-live="polite">
          <div className="tc-row">
            <span>{runs.length === 1 ? 'Extra coverage' : totals.label + ' · extra coverage'}</span>
            <strong>{money(totals.extra, totals.currency)}/mo</strong>
          </div>
          {totals.saving !== undefined && (
            <small>
              {totals.saving === 0
                ? 'The counteroffer costs the same.'
                : 'The counteroffer costs ' +
                  money(Math.abs(totals.saving), totals.currency) +
                  (totals.saving > 0 ? ' less' : ' more') +
                  ' per month.'}
            </small>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="cost-actions">
        <button type="button" className="tc-link" onClick={cancel}>
          Cancel
        </button>
        {started && (
          <button type="submit" form={id} className="tc-primary">
            Apply estimate
          </button>
        )}
      </div>
    </div>
  )
}
