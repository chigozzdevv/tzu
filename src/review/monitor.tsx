import {
  ArrowRight,
  Bell,
  BellOff,
  ClipboardCheck,
  FilePenLine,
  FileText,
  History,
  RefreshCw,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { todayAt } from '@/monitor/rules'
import { Actuals } from '@/review/actuals'
import { Switch } from '@/review/decision'
import { DeliveryStatus } from '@/review/delivery-status'
import type { Group } from '@/review/evidence'
import { Evidence } from '@/review/evidence'
import { LinkedTerms } from '@/review/links'
import { ReviewNote } from '@/review/review-note'
import { Statement } from '@/review/statement'
import { percent, time } from '@/review/summary'
import { dateLabel, type EventKind, type LiveResult, money, type Watch } from '@/shared/portfolio'
import type { ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { DeleteAction, Share } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'
import { clockName, goal, hour, metricName, period, serviceName, timestamp } from '@/ui/format'
import { Dialog, More } from '@/ui/overlay'
import { Spinner } from '@/ui/spinner'

const rules: Record<EventKind, string> = {
  breach: 'Missed monthly target',
  forecast: 'Results outside the forecast range',
  risk: 'Monthly target at risk',
  miss: 'Three missed deadlines in seven days',
  payment: 'Monthly payment',
  due: 'Milestones and notice dates',
  renewal: 'Renewal approaching',
}
export function Alerts({
  title,
  review,
  watch,
  close,
}: {
  title: string
  review: string
  watch: Watch
  close?: () => void
}) {
  const { client, back, reload } = useDesk()
  const exit = close ?? back
  const labels = {
    ...rules,
    ...(watch.terms
      ? {
          risk: goal(watch.terms.target) + ' monthly target at risk',
          breach: 'Month ends below ' + goal(watch.terms.target),
          miss: '3 late ' + (watch.terms.metric ? 'resolutions' : 'replies') + ' in 7 days',
        }
      : { due: watch.plan?.plan.kind === 'lease' ? 'Notice dates' : 'Delivery milestones' }),
  }
  if (watch.delivery) {
    labels.risk = 'Delivery at risk'
    labels.breach = 'Delivery target missed'
    labels.due = 'Deadlines, scope changes and completed targets'
  }
  const [policy, set] = useState(watch.policy)
  const { busy, task, error } = useActivity()
  const available: EventKind[] = watch.terms
    ? ['risk', 'miss', 'breach', 'forecast']
    : watch.delivery
      ? ['risk', 'breach', 'due']
      : watch.plan?.plan.kind === 'lease'
        ? ['payment', 'due']
        : ['due']
  if (policy.renewal) available.push('renewal')
  return (
    <Dialog title="Alerts" close={exit}>
      <p>{title}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          task(async () => {
            await client.call('alerts', { review, watch: watch.id, policy })
            reload()
            exit()
          })
        }}
      >
        <Switch
          label="Hourly checks and inbox alerts"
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
                {labels[key]}
              </label>
            ))}
            {available.some(
              (k) => policy.rules.includes(k) && ['renewal', 'payment', 'due'].includes(k),
            ) && (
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
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="tc-link" onClick={exit}>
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
    </Dialog>
  )
}
export function Active({ data, watch }: { data: ReviewData; watch: Watch }) {
  const { access, client, items, tabs, reload } = useDesk()
  const { id } = data.review
  const { task, busy, error, note, setNote } = useActivity()
  const [result, setLive] = useState<LiveResult | null>(null)
  const [problem, warn] = useState('')
  const status = items.find((r) => r.id === id)?.watch
  const live = status?.missing ? null : result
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
  const [report, read] = useState(false)
  const [detail, expand] = useState<{ service?: string; group: Group }>()
  const [popup, setPopup] = useState<'alerts' | 'share' | 'links'>()
  const [selected, pick] = useState('')

  const latest =
    live?.result.monthly.find((m) => m.month === selected) ??
    live?.result.monthly.filter((m) => m.covered || m.scope || m.excluded).at(-1) ??
    live?.result.monthly.at(-1)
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
  function decision(tab = 'Decision') {
    const dest = watch.delivery
      ? reviewPath(id)
      : run
        ? reviewPath(id, run)
        : reviewPath(id) + '/schedule'
    tabs.set(dest, tab)
    client.navigate(dest)
  }
  function nextDue(first: string, months: number) {
    const current = todayAt(
      client.sandbox && watch.checked ? watch.checked : Date.now(),
      watch.zone,
    )
    const start = todayAt(Date.parse(first + 'T12:00Z'), 'UTC')
    for (let i = 0; i < months; i++) {
      const date = start.add({ months: i }).toString()
      if (date >= current.toString()) return dateLabel(date)
    }
    return 'Term ended'
  }
  function check() {
    task(async () => {
      await client.call('refresh', { review: id })
      queue({ after: checked ?? 0 })
      setNote('Check queued.')
    })
  }
  const url = reviewPath(id)
  const gap = latest && (latest.unknown || latest.scope || live?.snapshot.gaps.length)
  const label = latest?.missed
    ? 'View ' +
      latest.missed +
      ' late ' +
      (watch.terms?.metric
        ? latest.missed === 1
          ? 'resolution'
          : 'resolutions'
        : latest.missed === 1
          ? 'reply'
          : 'replies')
    : 'View requests'
  if (report && live && latest)
    return (
      <Statement
        key={live.snapshot.id + latest.month}
        data={data}
        live={live}
        month={latest.month}
        close={() => read(false)}
      />
    )
  if (detail && live && latest)
    return (
      <>
        <Heading
          title={data.source.title}
          status="Active"
          backLabel="Back to monitoring"
          onBack={() => expand(undefined)}
        />
        <Evidence
          key={JSON.stringify(detail)}
          run={live.result}
          verify={
            data.canEdit && watch.policy.enabled && !client.local
              ? {
                  review: id,
                  queued: () => {
                    expand(undefined)
                    queue({ after: checked ?? 0 })
                    setNote('Check queued.')
                  },
                }
              : undefined
          }
          snapshot={live.snapshot}
          month={latest.month}
          service={detail.service}
          initial={detail.group}
          context={period(latest.month)}
        />
      </>
    )
  return (
    <section className="monitor">
      <Heading title={data.source.title} status="Active">
        <div className="contract-links">
          {(!watch.terms || watch.policy.enabled || pending) && (
            <button
              type="button"
              className="bare tool"
              aria-label="Alerts"
              title="Alerts"
              onClick={() => setPopup('alerts')}
            >
              {watch.policy.enabled ? <Bell size={18} /> : <BellOff size={18} />}
            </button>
          )}
          <More>
            <button type="button" onClick={() => client.navigate(url + '/source')}>
              <FileText />
              View contract
            </button>
            {(run || plan || watch.delivery) && (
              <button type="button" onClick={() => decision()}>
                <ClipboardCheck />
                View decision
              </button>
            )}
            {watch.policy.enabled && !client.local && (
              <button
                type="button"
                disabled={busy || (!!queued && !queued.waiting)}
                onClick={check}
              >
                <RefreshCw />
                Check now
              </button>
            )}
            {data.canEdit && !client.local && (
              <button type="button" onClick={() => setPopup('links')}>
                <FilePenLine />
                Manage obligations
              </button>
            )}
            <button type="button" onClick={() => client.navigate(url + '/history')}>
              <History />
              Review history
            </button>
            {access && data.canEdit && !data.replacedBy && (
              <button type="button" onClick={() => setPopup('share')}>
                <Users />
                Share review
              </button>
            )}
            {data.canEdit && <DeleteAction id={id} title={data.source.title} active />}
          </More>
        </div>
      </Heading>
      {popup === 'alerts' && (
        <Alerts
          title={data.source.title}
          review={id}
          watch={watch}
          close={() => setPopup(undefined)}
        />
      )}
      {popup === 'share' && <Share data={data} close={() => setPopup(undefined)} />}
      {popup === 'links' && (
        <Dialog title="Manage obligations" close={() => setPopup(undefined)}>
          <div className="link-options">
            <LinkedTerms options data={data} />
          </div>
        </Dialog>
      )}
      <div className="account-line">
        {data.canEdit && <span>Owner · You</span>}
        {watch.policy.renewal && <span>Renews {dateLabel(watch.policy.renewal)}</span>}
      </div>
      {status?.missing ? (
        <p role="alert">Previously checked requests are missing. Check Jira access and retry.</p>
      ) : (
        status?.late && (
          <p role="alert">
            The hourly check is overdue. A manual check only refreshes these results.
          </p>
        )
      )}
      {!status?.missing && !status?.late && watch.issue && (
        <p role="alert">
          Monitoring needs attention. Check access and unresolved requests before relying on these
          results.
        </p>
      )}
      {watch.delivery && <DeliveryStatus key={checked} review={id} />}
      {watch.terms &&
        (pending ? (
          <Spinner />
        ) : (
          <>
            <div className="performance">
              <div>
                <h2>
                  {problem ||
                    (!watch.policy.enabled
                      ? 'Monitoring is off'
                      : verifiedEmpty
                        ? 'No matching requests'
                        : !latest
                          ? checked
                            ? 'No current results'
                            : 'Waiting for the first check'
                          : gap
                            ? 'Incomplete evidence'
                            : latest.rate === null
                              ? latest.pending
                                ? watch.terms.metric === 'resolution'
                                  ? 'Waiting for resolution'
                                  : 'Waiting for replies'
                                : 'No covered requests'
                              : percent(latest.rate) + ' on time')}
                </h2>
                {live && latest && !verifiedEmpty ? (
                  <p>
                    {live.result.monthly.length > 1 ? (
                      <select
                        aria-label="Performance month"
                        value={latest.month}
                        onChange={(e) => pick(e.target.value)}
                      >
                        {live.result.monthly.map((m) => (
                          <option key={m.month} value={m.month}>
                            {period(m.month)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      period(latest.month)
                    )}{' '}
                    ·{' '}
                    {gap
                      ? latest.unknown + latest.scope + ' unverified'
                      : latest.provisional
                        ? 'Provisional'
                        : latest.passed === null
                          ? 'No measured rate'
                          : latest.passed
                            ? latest.met * 10000 === watch.terms.target * latest.covered
                              ? 'Met the'
                              : 'Above the'
                            : 'Below the'}{' '}
                    {gap || latest.provisional || latest.passed === null ? '· ' : ''}
                    {goal(watch.terms.target)} target
                  </p>
                ) : (
                  <p>
                    {metricName(watch.terms)} ·{' '}
                    {summarized
                      ? limits.length + ' request types · ' + time(limits[0]?.minutes)
                      : limits
                          .map(
                            (l) =>
                              serviceName(l.service, live?.snapshot) + ' ' + time(l.minutes, true),
                          )
                          .join(' · ')}{' '}
                    · {goal(watch.terms.target)} monthly
                  </p>
                )}
              </div>
              {!watch.policy.enabled ? (
                <button type="button" className="tc-primary" onClick={() => setPopup('alerts')}>
                  Enable alerts
                </button>
              ) : (
                !!live?.snapshot.tickets.length && (
                  <button
                    type="button"
                    className="tc-primary"
                    onClick={() =>
                      expand({ group: gap ? 'unknown' : latest?.missed ? 'missed' : 'all' })
                    }
                  >
                    {gap ? 'Review requests' : label}
                    <ArrowRight size={15} />
                  </button>
                )
              )}
            </div>
            {live && latest && !verifiedEmpty && (
              <Performance
                live={live}
                month={latest.month}
                open={(service) => expand({ service, group: 'missed' })}
              />
            )}
            {watch.terms.calendar && <small>{clockName(watch.terms)}</small>}
            <ReviewNote text={live?.investigation} />
          </>
        ))}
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
      {data.canEdit && !client.local && (watch.plan || watch.terms?.staffing) && (
        <Actuals key={watch.id} review={id} watch={watch} />
      )}
      {plan && price && (client.local || !data.canEdit) && (
        <>
          <div className="obligation">
            <span>
              <strong>{plan.kind === 'lease' ? 'Monthly payment' : 'Delivery'}</strong>
              {plan.kind === 'lease' && (
                <small>{money(price.amount + price.charge, plan.currency)}</small>
              )}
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
      <LinkedTerms data={data} />
      {(error || note) && <p role="status">{error || note}</p>}
      <div className="actions">
        <small>
          {!watch.policy.enabled
            ? 'Hourly checks off'
            : checked
              ? (watch.origin === 'manual' ? 'Manual check · ' : 'Last checked ') +
                timestamp(checked, watch.zone)
              : 'First check pending'}
        </small>
        {((live && latest) || run || plan || watch.delivery) && (
          <button
            type="button"
            className="tc-link"
            onClick={() => (live && latest ? read(true) : decision('Report'))}
          >
            {(live && latest) || plan ? 'View report' : 'Original review report'}
            <ArrowRight size={15} />
          </button>
        )}
      </div>
    </section>
  )
}
function Performance({
  live,
  month,
  open,
}: {
  live: LiveResult
  month: string
  open: (service: string) => void
}) {
  const { result, snapshot } = live
  const ids = new Map(snapshot.tickets.map((t) => [t.id, t.service]))
  const data = new Map<string, { total: number; met: number; late: number; unverified: number }>()
  for (const row of result.rows) {
    const service = ids.get(row.id)
    if (row.month !== month || !service) continue
    const item = data.get(service) ?? { total: 0, met: 0, late: 0, unverified: 0 }
    item.total++
    if (row.status === 'met') item.met++
    if (row.status === 'missed') item.late++
    if (['pending', 'scope', 'unknown'].includes(row.status)) item.unverified++
    data.set(service, item)
  }
  return (
    <table className="performance-table" aria-label={period(month) + ' performance'}>
      <thead>
        <tr>
          <th>{metricName(result.terms)}</th>
          <th>Deadline</th>
          <th>On time</th>
          <th>Late</th>
        </tr>
      </thead>
      <tbody>
        {result.terms.limits.map((l) => {
          const item = data.get(l.service)
          const name = serviceName(l.service, snapshot)
          if (!item) return null
          return (
            <tr key={l.service}>
              <th scope="row">
                {name}
                {!!item.unverified && <small>{item.unverified} unresolved</small>}
              </th>
              <td>{l.minutes ? time(l.minutes) : 'Excluded'}</td>
              <td>
                {l.minutes && item.met + item.late
                  ? item.met + ' of ' + (item.met + item.late)
                  : '—'}
              </td>
              <td>
                {!l.minutes ? (
                  '—'
                ) : item.late ? (
                  <button
                    type="button"
                    className="tc-link"
                    aria-label={'View ' + item.late + ' late ' + name + ' requests'}
                    onClick={() => open(l.service)}
                  >
                    {item.late}
                  </button>
                ) : (
                  '0'
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
