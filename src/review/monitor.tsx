import { useEffect, useState } from 'react'
import { todayAt } from '@/monitor/rules'
import { Actuals } from '@/review/actuals'
import { Switch } from '@/review/decision'
import { Evidence } from '@/review/evidence'
import { LinkedTerms } from '@/review/links'
import { ReviewNote } from '@/review/review-note'
import { percent, time } from '@/review/summary'
import { dateLabel, type EventKind, type LiveResult, money, type Watch } from '@/shared/portfolio'
import type { ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { ContractLinks } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'
import { clockName, goal, hour, metricName, period, serviceName, timestamp } from '@/ui/format'

const rules: Record<EventKind, string> = {
  breach: 'Missed monthly target',
  forecast: 'Results outside the forecast range',
  risk: 'Monthly target at risk',
  miss: 'Three missed deadlines in seven days',
  payment: 'Monthly payment',
  due: 'Milestones and notice dates',
  renewal: 'Renewal approaching',
}
export function Alerts({ title, review, watch }: { title: string; review: string; watch: Watch }) {
  const { client, back, reload } = useDesk()
  const [policy, set] = useState(watch.policy)
  const { busy, task, error } = useActivity()
  const available: EventKind[] = watch.terms
    ? ['risk', 'miss', 'breach', 'forecast']
    : watch.plan?.plan.kind === 'lease'
      ? ['payment', 'due']
      : ['due']
  if (policy.renewal) available.push('renewal')
  return (
    <>
      <Heading title={title} status="Active" />
      <h2>Alerts</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          task(async () => {
            await client.call('alerts', { review, watch: watch.id, policy })
            reload()
            back()
          })
        }}
      >
        <Switch
          label="Enable alerts"
          checked={policy.enabled}
          onChange={(enabled) =>
            set({ ...policy, enabled, rules: policy.rules.length ? policy.rules : available })
          }
        />
        {policy.enabled && (
          <fieldset>
            {available.map((key) => (
              <label key={key} className="tc-check obligation">
                <input
                  type="checkbox"
                  checked={policy.rules.includes(key)}
                  onChange={(e) =>
                    set({
                      ...policy,
                      rules: e.target.checked
                        ? [...policy.rules, key]
                        : policy.rules.filter((k) => k !== key),
                    })
                  }
                />
                {rules[key]}
              </label>
            ))}
            {available.some((k) => ['renewal', 'payment', 'due'].includes(k)) && (
              <label className="reminder">
                Remind me
                <select
                  value={policy.lead}
                  onChange={(e) => set({ ...policy, lead: Number(e.target.value) })}
                >
                  {[1, 3, 7, 14, 30, 60, 90].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'day' : 'days'} before
                    </option>
                  ))}
                </select>
              </label>
            )}
            <small>New alerts appear in your Tzu inbox.</small>
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="tc-link" onClick={back}>
            Cancel
          </button>
          <button
            type="submit"
            className="tc-primary"
            disabled={busy || (policy.enabled && !available.some((k) => policy.rules.includes(k)))}
          >
            Save changes
          </button>
        </div>
      </form>
    </>
  )
}
export function Active({ data, watch }: { data: ReviewData; watch: Watch }) {
  const { client, items, tabs, reload } = useDesk()
  const { id } = data.review
  const { task, busy, error, note, setNote } = useActivity()
  const [live, setLive] = useState<LiveResult | null>(null)
  const [problem, warn] = useState('')
  const status = items.find((r) => r.id === id)?.watch
  const checked = status?.checked
  const [queued, queue] = useState<{ after: number; waiting?: boolean }>()
  const [pending, wait] = useState(false)
  useEffect(() => {
    if (!queued) return
    if (checked && checked > queued.after) {
      queue(undefined)
      setNote('')
      return
    }
    if (queued.waiting) return
    const timers = [4000, 12000, 30000].map((delay) => window.setTimeout(reload, delay))
    const stop = window.setTimeout(() => {
      queue({ ...queued, waiting: true })
      setNote('Check still pending. This page refreshes automatically.')
    }, 45000)
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
      window.clearTimeout(stop)
    }
  }, [checked, queued, reload, setNote])
  const [detail, expand] = useState(false)
  const latest = live?.result.monthly.at(-1)
  const next = live?.forecast?.next
  const previous = live?.forecast?.previous
  const plan = watch.plan?.plan
  const price = watch.plan?.choice === 'revise' ? plan?.offer : plan?.proposal
  useEffect(() => {
    let active = true
    if (watch.terms && (checked || client.local)) {
      wait(true)
      setLive(null)
      client
        .call('live', { review: id })
        .then((data) => {
          if (active) {
            warn('')
            wait(false)
            setLive(data)
          }
        })
        .catch(() => {
          if (active) {
            wait(false)
            setLive(null)
            warn('Unable to verify the latest requests.')
          }
        })
    }
    return () => {
      active = false
    }
  }, [client, id, watch.terms, checked])
  const verifiedEmpty =
    live && !live.snapshot.tickets.length && !live.snapshot.gaps.length ? live : undefined
  const limits = watch.terms?.limits ?? []
  const summarized =
    limits.length > 1 &&
    limits.every((l) => /^\d+$/.test(l.service) && l.minutes === limits[0]?.minutes) &&
    !live?.snapshot.tickets.length
  const run = watch.run && data.runs.includes(watch.run) ? watch.run : undefined
  function decision() {
    const dest = run ? reviewPath(id, run) : reviewPath(id) + '/schedule'
    tabs.set(dest, 'Decision')
    client.navigate(dest)
  }
  function nextDue(first: string, months: number) {
    const current = todayAt(Date.now(), watch.zone)
    const start = todayAt(Date.parse(first + 'T12:00Z'), 'UTC')
    for (let i = 0; i < months; i++) {
      const date = start.add({ months: i }).toString()
      if (date >= current.toString()) return dateLabel(date)
    }
    return 'Term ended'
  }
  return (
    <>
      <Heading title={data.source.title} status="Active">
        <button type="button" onClick={() => client.navigate(reviewPath(id) + '/alerts')}>
          Alerts
        </button>
      </Heading>
      {status?.late && (
        <p role="alert">
          The hourly check is overdue. A manual check only refreshes these results.
        </p>
      )}
      {!status?.late && watch.issue && (
        <p role="alert">
          Monitoring needs attention. Check access and unresolved requests before relying on these
          results.
        </p>
      )}
      {watch.terms && verifiedEmpty ? (
        <div className="monitor-lead">
          <h2>No matching requests</h2>
          <p>
            {verifiedEmpty.snapshot.from === verifiedEmpty.snapshot.through
              ? period(verifiedEmpty.snapshot.through)
              : period(verifiedEmpty.snapshot.from) +
                ' – ' +
                period(verifiedEmpty.snapshot.through)}{' '}
            · Monitoring began {dateLabel(todayAt(watch.started, watch.zone).toString())}
          </p>
        </div>
      ) : watch.terms && latest ? (
        <div className="monitor-lead">
          <h2>
            {latest.unknown || latest.scope || live?.snapshot.gaps.length
              ? 'Incomplete evidence'
              : latest.passed === false
                ? 'Below target'
                : latest.passed
                  ? 'Target met'
                  : latest.open
                    ? 'Month in progress'
                    : latest.provisional
                      ? 'Incomplete evidence'
                      : 'No covered requests'}
          </h2>
          <p>
            {period(latest.month)} ·{' '}
            {latest.rate === null ? 'No measured rate' : percent(latest.rate) + ' on time'} ·{' '}
            {goal(watch.terms.target)} target
          </p>
          <ReviewNote text={live?.investigation} />
        </div>
      ) : (
        <h2>Obligations</h2>
      )}
      {watch.terms && (
        <div className="obligation">
          <div>
            <strong>{metricName(watch.terms)}</strong>
            <small>
              {summarized
                ? limits.length + ' request types · ' + time(limits[0]?.minutes)
                : watch.terms.limits
                    .map(
                      (l) => serviceName(l.service, live?.snapshot) + ' ' + time(l.minutes, true),
                    )
                    .join(' · ')}
            </small>
            {watch.terms.calendar && <small>{clockName(watch.terms)}</small>}
          </div>
          <b>{goal(watch.terms.target)} monthly</b>
        </div>
      )}
      {watch.allocation && (
        <div className="obligation">
          <span>
            <strong>{period(watch.allocation.month)} · extra shift</strong>
            <small>
              {hour(watch.allocation.shift.start)}–{hour(watch.allocation.shift.end)} {watch.zone} ·
              Recorded shifts only
            </small>
          </span>
          <b>
            {watch.allocation.shift.people} of {watch.allocation.limit} people
          </b>
        </div>
      )}
      {!verifiedEmpty &&
        live?.result.monthly.map((m) => (
          <div key={m.month} className="obligation">
            <span>
              <strong>{period(m.month)}</strong>
              <small>
                {m.covered} covered · {m.missed} missed{m.provisional ? ' · Provisional' : ''}
              </small>
            </span>
            <b>
              {percent(m.rate)}
              {m.rate === null ? '' : ' on time'}
            </b>
          </div>
        ))}
      {previous && (
        <div className="obligation">
          <span>
            <strong>{period(previous.month)} forecast</strong>
            <small>
              {previous.volume.median} expected · {previous.actual} received
            </small>
            {previous.selected && previous.rate !== undefined ? (
              <small>
                {previous.selected.hours} extra hours planned ·{' '}
                {percent(previous.selected.rate.median)} projected on time ·{' '}
                {percent(previous.rate)} actual
              </small>
            ) : (
              previous.regular &&
              previous.rate !== undefined && (
                <small>
                  Regular shifts forecast · {percent(previous.regular.median)} projected ·{' '}
                  {percent(previous.rate)} actual
                </small>
              )
            )}
          </span>
          <b>
            {previous.actual < previous.volume.low
              ? 'Below range'
              : previous.actual > previous.volume.high
                ? 'Above range'
                : 'Within range'}
          </b>
        </div>
      )}
      {next && (
        <div className="obligation">
          <strong>{period(next.month)} forecast</strong>
          <span>
            <b>{next.volume.median} requests</b>
            {next.volume.low !== next.volume.high && (
              <small>
                Planning range · {next.volume.low}–{next.volume.high}
              </small>
            )}
          </span>
        </div>
      )}
      {live?.forecast?.problem && (
        <small>Forecast paused · {live.forecast.problem.replace(/20\d\d-\d\d/g, period)}</small>
      )}
      {!!live?.snapshot.tickets.length && (
        <>
          <button type="button" className="tc-link" onClick={() => expand(!detail)}>
            {detail
              ? 'Hide requests'
              : live.result.rows.some((r) => r.status === 'missed')
                ? 'View missed deadlines'
                : 'View requests'}
          </button>
          {detail && <Evidence run={live.result} snapshot={live.snapshot} initial="missed" />}
        </>
      )}
      {watch.terms && !live && (
        <p>
          {pending
            ? 'Checking requests…'
            : problem ||
              (!watch.policy.enabled
                ? 'Monitoring is off.'
                : !checked
                  ? 'Awaiting the first check.'
                  : 'No current results. Run another check.')}
        </p>
      )}
      {data.canEdit && !client.local && (watch.plan || watch.terms?.staffing) && (
        <Actuals key={watch.id} review={id} watch={watch} />
      )}
      {plan && price && (client.local || !data.canEdit) && (
        <>
          <div className="obligation">
            <span>
              <strong>{plan.kind === 'lease' ? 'Monthly payment' : 'Delivery'}</strong>
              <small>{money(price.amount + price.charge, plan.currency)}</small>
            </span>
            <b>{nextDue(price.due, plan.months)}</b>
          </div>
          {plan.dates.map((d) => (
            <div className="obligation" key={d.name + d.date}>
              <strong>{d.name}</strong>
              <b>{dateLabel(d.date)}</b>
            </div>
          ))}
        </>
      )}
      {watch.policy.renewal && (
        <div className="obligation">
          <strong>Renewal</strong>
          <b>{dateLabel(watch.policy.renewal)}</b>
        </div>
      )}
      <LinkedTerms data={data} />
      {watch.policy.enabled && checked && (
        <p>
          {status?.origin === 'scheduled'
            ? 'Hourly check'
            : status?.origin === 'manual'
              ? 'Manual check'
              : 'Last checked'}{' '}
          {timestamp(checked, watch.zone)}
          {status?.origin === 'manual' && status.scheduled && (
            <small>Last hourly check {timestamp(status.scheduled, watch.zone)}</small>
          )}
        </p>
      )}
      {(error || note) && <p role="status">{error || note}</p>}
      <div className="actions">
        {(run || plan) && (
          <button type="button" className="tc-link" onClick={decision}>
            View decision
          </button>
        )}
        <ContractLinks data={data} />
        {watch.policy.enabled && !client.local && (
          <button
            type="button"
            disabled={busy || (!!queued && !queued.waiting)}
            onClick={() =>
              task(async () => {
                await client.call('refresh', { review: id })
                queue({ after: checked ?? 0 })
                setNote('Check queued.')
              })
            }
          >
            Check now
          </button>
        )}
      </div>
    </>
  )
}
