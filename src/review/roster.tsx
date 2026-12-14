import { useState } from 'react'
import type { Snapshot, Terms, Ticket } from '@/engine/types'
import type { Schedule, Shift } from '@/forecast/roster'
import { type Effort, recordedEffort } from '@/forecast/simulate'
import { serviceName } from '@/ui/format'

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const clock = (value?: number) =>
  value === undefined ? '' : new Date(value * 60000).toISOString().slice(11, 16)
function slot(data: FormData, name: string): Shift {
  const time = (key: string) =>
    Date.parse('2000-01-01T' + data.get(name + key) + ':00Z') / 60000 - Date.UTC(2000, 0, 1) / 60000
  const days = data.getAll(name + 'day').map(Number)
  const start = time('start'),
    end = time('end') || 1440
  if (!days.length) throw Error('Select the working days for each shift.')
  if (start >= end) throw Error('Split overnight shifts at midnight.')
  return { start, end, days, people: Number(data.get(name + 'people')) }
}
function ShiftFields({
  name,
  value,
  remove,
}: {
  name: string
  value?: Shift
  remove?: () => void
}) {
  const extra = name === 'extra'
  return (
    <fieldset className="shift">
      <legend>{extra ? 'Extra shift' : 'Regular shift'}</legend>
      <div className="shift-days">
        {weekdays.map((day, i) => (
          <label key={day}>
            <input
              type="checkbox"
              name={name + 'day'}
              defaultChecked={value?.days.includes(i + 1)}
              value={i + 1}
            />
            <span>{day}</span>
          </label>
        ))}
      </div>
      <div className="shift-time">
        <label>
          {extra ? 'Max people' : 'People'}
          <input
            type="number"
            min={1}
            max={extra ? 10 : 100}
            name={name + 'people'}
            defaultValue={value?.people}
            required
          />
        </label>
        <label>
          Start
          <input type="time" name={name + 'start'} defaultValue={clock(value?.start)} required />
        </label>
        <label>
          End
          <input type="time" name={name + 'end'} defaultValue={clock(value?.end)} required />
        </label>
      </div>
      {remove && (
        <button type="button" className="tc-link" onClick={remove}>
          Remove shift
        </button>
      )}
    </fieldset>
  )
}

export function Roster({
  snapshot,
  tickets,
  effort,
  metric,
  plan,
  apply,
  cancel,
}: {
  snapshot: Snapshot
  tickets: Ticket[]
  effort: Effort[]
  metric?: Terms['metric']
  plan?: Schedule
  apply: (next: Schedule) => void
  cancel: () => void
}) {
  const [shifts, change] = useState(() => plan?.shifts.map((_, i) => i) ?? [0])
  const [extra, test] = useState(!!plan?.extra)
  const [problem, warn] = useState('')
  const { totals } = recordedEffort(tickets, effort, metric)
  const services = [...new Set(tickets.map((t) => t.service as string))]
  function submit(data: FormData) {
    try {
      const closed = String(data.get('closed') ?? '')
        .split(/[,\s]+/)
        .filter(Boolean)
      if (
        closed.length > 100 ||
        closed.some(
          (d) =>
            !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
            !Number.isFinite(Date.parse(d)) ||
            new Date(d).toISOString().slice(0, 10) !== d,
        )
      )
        throw Error('Use valid closure dates in YYYY-MM-DD format.')
      const handling = services.map((service, i) =>
        totals.has(service) ? { service } : { service, minutes: Number(data.get('effort' + i)) },
      )
      apply({
        handling: handling.map((h, i) => ({
          ...h,
          ...(data.get('backlog' + i) && { backlog: Number(data.get('backlog' + i)) }),
        })),
        shifts: shifts.map((i) => slot(data, 'shift' + i)),
        ...(extra && { extra: slot(data, 'extra') }),
        closed: [...new Set(closed)],
        goal: Number(data.get('goal')),
      })
    } catch (error) {
      warn(error instanceof Error ? error.message : 'Check the schedule.')
    }
  }
  return (
    <form
      className="roster"
      onSubmit={(e) => {
        e.preventDefault()
        submit(new FormData(e.currentTarget))
      }}
    >
      <fieldset>
        <legend>Hands-on minutes per {metric ? 'resolution' : 'first reply'}</legend>
        <div className="tc-fields">
          {services.map((service, i) => {
            const recorded = totals.get(service)
            const name = serviceName(service, snapshot)
            return recorded ? (
              <div key={service}>
                <strong>{name}</strong>
                <small>
                  Jira · {recorded.count} measurements ·{' '}
                  {Number((recorded.sum / recorded.count).toFixed(2))} min average
                </small>
              </div>
            ) : (
              <label key={service}>
                {name}
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  max={43200}
                  required
                  name={'effort' + i}
                  defaultValue={plan?.handling.find((h) => h.service === service)?.minutes}
                />
              </label>
            )
          })}
        </div>
      </fieldset>
      <details className="adjust" open={!!plan?.handling.some((h) => h.backlog)}>
        <summary>Opening backlog</summary>
        <small>
          Include unfinished requests that will use these shifts. Each consumes the entered or
          recorded average handling time.
        </small>
        <div className="tc-fields">
          {services.map((service, i) => (
            <label key={service}>
              {serviceName(service, snapshot)}
              <input
                name={'backlog' + i}
                type="number"
                min={0}
                max={100000}
                defaultValue={plan?.handling.find((h) => h.service === service)?.backlog}
              />
            </label>
          ))}
        </div>
      </details>
      <div>
        <h3>Available coverage · {snapshot.zone}</h3>
        <small>
          Count people available after other work. Count any backlog once. Enter overnight coverage
          as two shifts ending and starting at midnight.
        </small>
      </div>
      {shifts.map((i, index) => (
        <ShiftFields
          key={i}
          name={'shift' + i}
          value={plan?.shifts[i]}
          remove={index ? () => change(shifts.filter((n) => n !== i)) : undefined}
        />
      ))}
      <div className="tc-actions">
        {shifts.length < 12 && (
          <button
            type="button"
            className="tc-link"
            onClick={() => change([...shifts, Math.max(...shifts, plan?.shifts.length ?? 0) + 1])}
          >
            Add regular shift
          </button>
        )}
        {!extra && (
          <button type="button" className="tc-link" onClick={() => test(true)}>
            Test extra coverage
          </button>
        )}
      </div>
      {extra && <ShiftFields name="extra" value={plan?.extra} remove={() => test(false)} />}
      <div className="tc-fields">
        <label>
          Days off (optional)
          <input
            name="closed"
            placeholder="YYYY-MM-DD, YYYY-MM-DD"
            defaultValue={plan?.closed.join(', ')}
          />
        </label>
        <label>
          Minimum share of months on target (%)
          <input type="number" min={1} max={100} required name="goal" defaultValue={plan?.goal} />
        </label>
      </div>
      <small>
        Test the monthly commitment across 1,000 simulated months. Each extra shift is paid in full
        on the selected days.
      </small>
      {problem && <p role="alert">{problem}</p>}
      <div className="actions">
        <button type="button" className="tc-link" onClick={cancel}>
          Cancel
        </button>
        <button type="submit" className="tc-primary">
          Run forecast
        </button>
      </div>
    </form>
  )
}
