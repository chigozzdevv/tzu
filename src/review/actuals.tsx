import { useEffect, useState } from 'react'
import { monthAt, monthStart } from '@/engine/clock'
import { shiftMonth } from '@/forecast/demand'
import { datesFor, todayAt } from '@/monitor/rules'
import { PayrollSettings, usePayroll } from '@/review/operations'
import { expense } from '@/review/receipts'
import { expenseColumns, readExpenses, variance } from '@/shared/expenses'
import {
  type Actual,
  dateLabel,
  type Expense,
  type Journal,
  money,
  recordKey,
  type Watch,
} from '@/shared/portfolio'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { period, timestamp } from '@/ui/format'

function ExpenseLine({ expense, watch }: { expense: Expense; watch: Watch }) {
  const staff = watch.terms?.staffing
  const delta = staff && variance(staff, expense)
  if (!staff || staff.currency !== expense.currency) return null
  if (!delta)
    return (
      <div className="obligation">
        <span>
          <strong>
            {period(expense.month)} · {money(expense.cost, expense.currency)}
          </strong>
          <small>
            {expense.hours} of {staff.hours} planned extra hours used
          </small>
          <small>{expense.reference}</small>
        </span>
      </div>
    )
  const diff =
    delta.cost === 0
      ? 'As estimated'
      : money(Math.abs(delta.cost), expense.currency) + (delta.cost > 0 ? ' over' : ' under')
  return (
    <div className="obligation">
      <span>
        <strong>
          {period(expense.month)} · {money(expense.cost, expense.currency)}
        </strong>
        <small>
          {money(delta.estimate, expense.currency)} estimated · {expense.hours} of {staff.hours}{' '}
          planned extra hours used
        </small>
        <small>{expense.reference}</small>
      </span>
      <b>{diff}</b>
    </div>
  )
}
export function Actuals({ review, watch }: { review: string; watch: Watch }) {
  const { client } = useDesk()
  const [journal, set] = useState<Journal>()
  const [past, history] = useState<Journal>()
  const [draft, edit] = useState<Actual>()
  const [batch, preview] = useState<Expense[]>()
  const { busy, error, note, task, setNote } = useActivity()
  const [problem, warn] = useState(false)
  const staff = watch.terms?.staffing
  const id = watch.id
  const payroll = usePayroll(review, !!staff && !past)
  const today = todayAt(Date.now(), watch.zone).toString()
  const last = shiftMonth(monthAt(Date.now(), watch.zone), -1)
  const dates = datesFor(watch)
  const price = watch.plan?.choice === 'revise' ? watch.plan.plan.offer : watch.plan?.plan.proposal
  const first = monthAt(watch.started, watch.zone)
  const start = monthStart(first, watch.zone) < watch.started ? shiftMonth(first, 1) : first
  useEffect(() => {
    let active = true
    client
      .call('actuals', { review, watch: id })
      .then((data) => {
        if (active) set(data)
      })
      .catch(() => {
        if (active) warn(true)
      })
    return () => {
      active = false
    }
  }, [client, review, id])
  if (problem) return <p role="alert">Reopen the contract to verify recorded results.</p>
  if (!journal) return <p role="status">Loading recorded results…</p>
  const records = (past ?? journal).records
  const entries = records.filter((r) => 'month' in r).sort((a, b) => b.month.localeCompare(a.month))
  function monthlyEntry(month: string, currency: string): Expense {
    const saved = entries.find((row) => row.month === month && row.currency === currency)
    if (saved)
      return { month, currency, cost: saved.cost, hours: saved.hours, reference: saved.reference }
    if (payroll.feed && staff?.pool && month >= start && month <= last) {
      const imported = expense(payroll.feed, month, currency, staff.pool)
      if (imported) return imported
    }
    return { month, currency, cost: Number.NaN, hours: Number.NaN, reference: '' }
  }
  function reviewImport(row: Expense) {
    const saved = entries.find(
      (entry) => entry.month === row.month && entry.currency === row.currency,
    )
    if (!saved || !staff?.pool || (Number.isFinite(row.cost) && Number.isFinite(row.hours)))
      return begin(row)
    const reference = row.reference + ' + ' + saved.reference
    begin({
      ...row,
      hours: Number.isFinite(row.hours) ? row.hours : saved.hours,
      cost: Number.isFinite(row.cost) ? row.cost : saved.cost,
      reference: reference.length <= 100 ? reference : '',
    })
  }
  const due = dates.map((d) => ({
    ...d,
    done: records.find((r) => 'item' in r && r.item === d.item),
  }))
  const next = due.find((d) => !d.done)
  const begin = (record?: Actual) => {
    edit(record)
    preview(undefined)
    setNote('')
  }
  const save = (values: Actual[]) =>
    task(async () => {
      const updated = await client.call('recordActuals', {
        review,
        watch: id,
        revision: journal.revision,
        records: values,
      })
      set(updated)
      begin()
      setNote('Saved to the contract history.')
    })
  function obligation(d: (typeof due)[number]) {
    const completed = d.done && 'completed' in d.done ? d.done : undefined
    return (
      <div className="obligation" key={d.item}>
        <span>
          <strong>
            {d.name} · {dateLabel(d.date)}
          </strong>
          {price && watch.plan?.plan.kind === 'lease' && d.item.startsWith('term-') && (
            <small>{money(price.amount + price.charge, watch.plan.plan.currency)}</small>
          )}
          {completed ? (
            <>
              <small>
                {completed.completed > d.date ? 'Completed late' : 'Completed'} ·{' '}
                {dateLabel(completed.completed)} · {completed.reference}
              </small>
              <small>Owner confirmed · {timestamp(completed.created, watch.zone)}</small>
            </>
          ) : (
            <small>
              {d.date < today
                ? 'Confirmation overdue'
                : d.date === today
                  ? 'Due today'
                  : 'Upcoming'}
            </small>
          )}
        </span>
        {d === next ? (
          <small>Next due</small>
        ) : (
          !past && (
            <button
              className="tc-link"
              type="button"
              onClick={() =>
                begin({
                  item: d.item,
                  completed: completed?.completed ?? today,
                  reference: completed?.reference ?? '',
                })
              }
            >
              {completed
                ? 'Correct'
                : watch.plan?.plan.kind === 'delivery'
                  ? 'Confirm delivery'
                  : d.item.startsWith('term-')
                    ? 'Confirm payment'
                    : 'Confirm notice'}
            </button>
          )
        )}
      </div>
    )
  }
  return (
    <>
      {journal.revision > 1 && (
        <label>
          Recorded results
          <select
            value={past?.revision ?? journal.revision}
            disabled={busy}
            onChange={(e) => {
              const revision = Number(e.target.value)
              task(async () => {
                begin()
                history(
                  revision === journal.revision
                    ? undefined
                    : await client.call('actuals', { review, watch: id, revision }),
                )
              })
            }}
          >
            {Array.from({ length: journal.revision }, (_, i) => journal.revision - i).map(
              (revision) => (
                <option key={revision} value={revision}>
                  {revision !== journal.revision ? 'Revision ' + revision : 'Latest'}
                </option>
              ),
            )}
          </select>
        </label>
      )}
      {watch.plan && (
        <>
          {next && (
            <div className="performance">
              <div>
                <h2>
                  {next.name}{' '}
                  {next.date < today
                    ? 'is overdue'
                    : next.date === today
                      ? 'is due today'
                      : 'due ' + dateLabel(next.date)}
                </h2>
              </div>
              {!past && (
                <button
                  type="button"
                  className="tc-primary"
                  onClick={() => begin({ item: next.item, completed: today, reference: '' })}
                >
                  {watch.plan.plan.kind === 'delivery'
                    ? 'Confirm delivery'
                    : next.item.startsWith('term-')
                      ? 'Confirm payment'
                      : 'Confirm notice'}
                </button>
              )}
            </div>
          )}
          {next ? (
            <>
              <h3>
                {watch.plan.plan.kind === 'lease'
                  ? 'Payment and notice dates'
                  : 'Delivery schedule'}
              </h3>
              {obligation(next)}
            </>
          ) : (
            <p>
              {dates.length
                ? 'All scheduled items confirmed.'
                : 'No dates fall in the active period.'}
            </p>
          )}
          {due.length > (next ? 1 : 0) && (
            <details className="adjust">
              <summary>Full schedule</summary>
              {due.filter((d) => d !== next).map(obligation)}
            </details>
          )}
        </>
      )}
      {staff && !past && (
        <PayrollSettings review={review} zone={watch.zone} team={staff.pool} state={payroll}>
          {(feed) => {
            const candidates = [...new Set(feed.receipts.map((r) => r.data.month))]
              .filter((m) => m >= start && m <= last)
              .flatMap((m) => expense(feed, m, staff.currency, staff.pool) ?? [])
            return candidates.length ? (
              <>
                <small>
                  Check the pay period and contract hours. Saved figures fill gaps for the same team
                  and month.
                </small>
                {candidates.map((row) => (
                  <button
                    type="button"
                    key={row.month}
                    disabled={busy}
                    onClick={() => reviewImport(row)}
                  >
                    Review {period(row.month)}
                  </button>
                ))}
              </>
            ) : (
              <small>Use matching team totals for a full closed month after activation.</small>
            )
          }}
        </PayrollSettings>
      )}
      {staff && start <= last && (
        <details className="adjust">
          <summary>
            Operating costs{entries.length ? ' · ' + entries.length + ' recorded' : ''}
          </summary>
          {entries.map((r) => (
            <ExpenseLine key={r.month} expense={r} watch={watch} />
          ))}
          {!past && (
            <>
              <div className="actions">
                <button
                  type="button"
                  disabled={payroll.loading || payroll.busy}
                  onClick={() => begin(monthlyEntry(last, staff.currency))}
                >
                  Record a month
                </button>
                <label>
                  Import CSV
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (!file) return
                      task(async () => {
                        begin()
                        if (file.size > 65536) throw Error('Choose a CSV file under 64 KB.')
                        const rows = readExpenses(await file.text())
                        if (
                          rows.some(
                            (r) =>
                              r.currency !== staff.currency || r.month < start || r.month > last,
                          )
                        )
                          throw Error(
                            'Use ' +
                              staff.currency +
                              ' and full closed months from ' +
                              period(start) +
                              ' to ' +
                              period(last) +
                              '.',
                          )
                        preview(rows)
                      })
                    }}
                  />
                </label>
              </div>
              <small>CSV columns · {expenseColumns}</small>
              {batch && (
                <>
                  {batch.map((r) => (
                    <ExpenseLine key={r.month} expense={r} watch={watch} />
                  ))}
                  {batch.some((r) => records.some((a) => recordKey(a) === r.month)) && (
                    <p>Matching months will be revised. Earlier entries stay in history.</p>
                  )}
                  <div className="actions">
                    <button type="button" onClick={() => begin()}>
                      Cancel
                    </button>
                    <button
                      className="tc-primary"
                      type="button"
                      disabled={busy}
                      onClick={() => save(batch)}
                    >
                      Save import
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </details>
      )}
      {draft && !past && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save([draft])
          }}
        >
          <div className="tc-fields">
            {'item' in draft ? (
              <label>
                {dates.find((d) => d.item === draft.item)?.name} completed on
                <input
                  type="date"
                  required
                  min={todayAt(watch.started, watch.zone).toString()}
                  max={today}
                  value={draft.completed}
                  onChange={(e) => edit({ ...draft, completed: e.target.value })}
                />
              </label>
            ) : (
              <>
                {draft.reference.match(/^(Gusto|Deputy)\b/) && (
                  <small>Check that these team totals apply to this contract before saving.</small>
                )}
                <label>
                  Month
                  <input
                    type="month"
                    required
                    min={start}
                    max={last}
                    value={draft.month}
                    onChange={(e) => edit(monthlyEntry(e.target.value, draft.currency))}
                  />
                </label>
                <label>
                  Extra hours
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={Number.isFinite(draft.hours) ? draft.hours : ''}
                    onChange={(e) => edit({ ...draft, hours: e.target.valueAsNumber })}
                  />
                </label>
                <label>
                  Operating cost ({draft.currency})
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={Number.isFinite(draft.cost) ? draft.cost : ''}
                    onChange={(e) => edit({ ...draft, cost: e.target.valueAsNumber })}
                  />
                </label>
              </>
            )}
            <label>
              Evidence reference
              <input
                required
                maxLength={100}
                value={draft.reference}
                onChange={(e) => edit({ ...draft, reference: e.target.value })}
              />
            </label>
          </div>
          {records.some((r) => recordKey(r) === recordKey(draft)) && (
            <small>This revises a previous entry. The original stays in history.</small>
          )}
          <div className="actions">
            <button type="button" onClick={() => begin()}>
              Cancel
            </button>
            <button type="submit" disabled={busy || !draft.reference.trim()} className="tc-primary">
              Save confirmation
            </button>
          </div>
        </form>
      )}
      {(error || note) && <p role="status">{error || note}</p>}
    </>
  )
}
