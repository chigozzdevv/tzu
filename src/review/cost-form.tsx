import { useState } from 'react'
import { monthAt } from '@/engine/clock'
import type { Terms } from '@/engine/types'
import { shiftMonth } from '@/forecast/demand'
import { type Basis, type CostPlan, estimates, hoursKey } from '@/review/estimates'
import { Operations } from '@/review/operations'
import { measures } from '@/review/receipts'
import { money } from '@/shared/portfolio'
import { type Field, type Figures, fields, labels, teamKey, validCurrency } from '@/shared/staffing'
import { period } from '@/ui/format'

const rates = ['currency', 'base', 'hourly'] as const
const keyLabel = (field: Field) => (field === 'currency' ? 'Currency' : labels[field])
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
function givenText(key: Field, value: number | string, currency?: string) {
  if (typeof value === 'string') return value
  const n = number.format(value)
  if (key === 'base') return (currency ? money(value, currency) : n) + ' base per month'
  if (key === 'hourly') return (currency ? money(value, currency) : n) + ' per extra hour'
  if (key === 'capacity') return n + 'h before commitments'
  return labels[key].split(' ')[0] + ' ' + n + 'h/month'
}

function Known({ basis }: { basis: Basis }) {
  const groups = new Map<string, string[]>()
  for (const key of fields) {
    const source = basis.sources[key]
    const value = basis.values[key]
    if (!source || value === undefined) continue
    const entries = groups.get(source) ?? []
    entries.push(givenText(key, value, basis.values.currency))
    groups.set(source, entries)
  }
  if (!groups.size) return null
  return (
    <div className="known-costs">
      {[...groups].map(([source, entries]) => (
        <p key={source}>
          <strong>{source}</strong> {entries.join(' · ')}
        </p>
      ))}
    </div>
  )
}

function numeric(field: Field, values: Figures, label: string = keyLabel(field), required = true) {
  return (
    <label key={field + String(values[field])}>
      {label}
      <input
        type="number"
        min="0"
        max={1e10}
        step="0.01"
        required={required}
        name={field}
        defaultValue={values[field]}
      />
    </label>
  )
}

export function CostForm({
  plan,
  edit,
  apply,
  cancel,
}: {
  plan: CostPlan
  edit: boolean
  apply: (values: Terms[]) => void
  cancel: () => void
}) {
  const { runs, fixed, inputs, peers } = plan
  const [team, pick] = useState(plan.basis.values.pool ?? '')
  const [all, showAll] = useState(edit)
  const [error, warn] = useState('')
  const [imported, select] = useState<
    NonNullable<ReturnType<typeof measures>> & { prior: string }
  >()
  function clearImport() {
    if (imported) pick(imported.prior)
    select(undefined)
  }
  const connection = inputs.connection
  const month = connection ? monthAt(Date.now(), connection.zone) : ''
  const basis = estimates(runs, fixed, inputs, peers, team)
  const { values, conflicts } = basis
  if (imported && teamKey(team) === teamKey(imported.team)) {
    if (imported.cost !== undefined) {
      values.base = imported.cost
      values.currency = 'USD'
      basis.sources.currency = basis.sources.base = 'Gusto'
    }
    if (imported.capacity !== undefined) {
      values.capacity = imported.capacity
      basis.sources.capacity = 'Deputy'
    }
  }
  const needed = (key: Field) => all || values[key] === undefined
  const missingRates = rates.filter(needed)
  const extra = runs.filter(
    ({ terms: t }) => !(fixed && t.label === 'Current') && needed(hoursKey(t.label)),
  )
  const teams = [...new Set(peers.flatMap(({ staff }) => (staff.pool ? [staff.pool] : [])))]
  const selectTeam = all || !plan.basis.values.pool
  const offerTeam =
    !all &&
    selectTeam &&
    (teams.length > 0 || values.capacity !== undefined || conflicts.includes('pool'))
  const logged = inputs.jira?.logged
  const teamField = (
    <label>
      Team
      <input
        name="pool"
        list="staffing-teams"
        value={team}
        maxLength={100}
        onChange={(e) => {
          select(undefined)
          pick(e.target.value)
        }}
      />
      <datalist id="staffing-teams">
        {teams.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </label>
  )
  function submit(form: HTMLFormElement) {
    const data = new FormData(form)
    const get = (key: Field) => (data.has(key) ? String(data.get(key)).trim() : values[key])
    const currency = String(get('currency') ?? '').toUpperCase()
    if (!validCurrency(currency)) return warn('Enter a three-letter currency code.')
    const pool = team.trim()
    const capacity = get('capacity')
    const check = capacity !== '' && capacity !== undefined
    if (check && !pool) return warn('Select a team to check its available hours.')
    const required: Field[] = [
      ...rates,
      ...runs.flatMap<Field>(({ terms: t }) =>
        fixed && t.label === 'Current' ? [] : [hoursKey(t.label)],
      ),
    ]
    if (required.some((key) => get(key) === undefined || get(key) === ''))
      return warn('Complete the missing staffing figures.')
    const result = runs.map(({ terms }) =>
      fixed && terms.label === 'Current'
        ? terms
        : {
            ...terms,
            staffing: {
              currency,
              base: Number(get('base')),
              hourly: Number(get('hourly')),
              hours: Number(get(hoursKey(terms.label))),
              ...(pool && { pool }),
              ...(pool && check && { capacity: Number(capacity) }),
            },
          },
    )
    apply(result)
  }
  return (
    <>
      {connection && (
        <Operations key={connection.review} {...connection} team={team} clear={clearImport}>
          {(feed) => {
            const figures = measures(feed, shiftMonth(month, -1), team, values.currency)
            if (!figures) return <small>Choose the connected team to use these figures.</small>
            if (figures.cost === undefined && figures.capacity === undefined)
              return (
                <small>
                  Use last month’s USD payroll or next month’s shifts for this estimate.
                </small>
              )
            return (
              <>
                {figures.cost !== undefined && (
                  <small>
                    Use {period(shiftMonth(month, -1))} company payroll as the monthly base only if
                    it covers this team alone and excludes extra hours.
                  </small>
                )}
                {figures.capacity !== undefined && (
                  <small>
                    Use {period(shiftMonth(month, 1))} shifts only for a dedicated extra-hours pool
                    before commitments.
                  </small>
                )}
                <button
                  type="button"
                  onClick={() => {
                    select({ ...figures, prior: imported?.prior ?? team })
                    pick(feed.team)
                    showAll(true)
                  }}
                >
                  Use in estimate
                </button>
              </>
            )
          }}
        </Operations>
      )}
      {imported && (
        <small role="status">
          Imported {imported.cost !== undefined && 'Gusto payroll'}
          {imported.cost !== undefined && imported.capacity !== undefined && ' and '}
          {imported.capacity !== undefined && 'Deputy shifts'}. Review before applying.{' '}
          <button className="tc-link" type="button" onClick={clearImport}>
            Undo
          </button>
        </small>
      )}
      <form
        className="cost-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit(e.currentTarget)
        }}
      >
        {offerTeam && (
          <div className="team-rate">
            {teamField}
            {teams.length > 0 && <small>Choose an existing team to reuse its rates.</small>}
          </div>
        )}
        {!all && <Known basis={basis} />}
        {!all && conflicts.length > 0 && (
          <small role="status">
            Check conflicting or unclear figures for{' '}
            {conflicts.map((k) => keyLabel(k).toLowerCase()).join(', ')}.
          </small>
        )}
        {!all && inputs.jira?.unavailable && (
          <small>Some Jira figures could not be verified.</small>
        )}
        {!!missingRates.length && (
          <div className={'tc-fields' + (missingRates.length === 3 ? ' staffing-rates' : '')}>
            {missingRates.map((field) =>
              field === 'currency' ? (
                <label key={field}>
                  Currency
                  <input
                    key={values.currency ?? ''}
                    name="currency"
                    required
                    maxLength={3}
                    placeholder="USD"
                    defaultValue={values.currency}
                  />
                </label>
              ) : (
                numeric(field, values)
              ),
            )}
          </div>
        )}
        {!!extra.length && (
          <fieldset>
            <legend>Estimated extra hours per month</legend>
            <div className="tc-fields">
              {extra.map(({ terms }) => numeric(hoursKey(terms.label), values, terms.label))}
            </div>
            {logged && (
              <small>
                Jira recorded {number.format(logged.seconds / 3600)}h of work across {logged.count}{' '}
                of {logged.total} {logged.total === 1 ? 'request' : 'requests'}. Enter only the
                additional hours needed.
              </small>
            )}
          </fieldset>
        )}
        {((selectTeam && !offerTeam) || needed('capacity')) && (
          <details open={!!teamKey(team) && !all && needed('capacity')}>
            <summary>Check shared capacity</summary>

            <small>
              Use total capacity before commitments. Tzu subtracts hours on active contracts with
              the same team name.
            </small>
            <div className="tc-fields">
              {selectTeam && !offerTeam && teamField}
              {needed('capacity') && numeric('capacity', values, labels.capacity, false)}
            </div>
          </details>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="tc-actions">
          <button type="submit">Apply estimate</button>
          {!all && Object.keys(basis.sources).length > 0 && (
            <button className="tc-link" type="button" onClick={() => showAll(true)}>
              Edit figures
            </button>
          )}
          {edit && (
            <button className="tc-link" type="button" onClick={cancel}>
              Cancel
            </button>
          )}
        </div>
      </form>
    </>
  )
}
