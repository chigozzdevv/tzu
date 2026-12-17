import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { compare, labour, summary } from '@/reports/assessment'
import { deliverySummary, unitsOf } from '@/reports/delivery'
import { series } from '@/reports/series'
import { Chart } from '@/review/chart'
import { ScenarioHeader } from '@/review/scenario-header'
import type { Obligation } from '@/shared/insights'
import type { Investigation } from '@/shared/investigation'
import { dateLabel, money } from '@/shared/portfolio'
import { period } from '@/ui/format'

export function DeliveryImpact({
  term,
  data,
  evidence,
  children,
}: {
  term: Obligation
  data: Investigation
  children?: ReactNode
  evidence?: () => void
}) {
  const { result: r, work, selection: s } = data
  const other = s?.offer && compare(data, s.offer)
  const plot = r && term.work && data.quantity ? series(term.work, r, data.quantity) : undefined
  const scored = (d?: Investigation) =>
    d?.result && d.result.status !== 'insufficient'
      ? d.result.met + ' of ' + d.result.periods.length
      : undefined
  const deadline = (d?: Investigation) =>
    d?.days ? d.days + (d.days === 1 ? ' day' : ' days') : undefined
  const reserved = !!(r?.reserved || other?.result?.reserved)
  const unit = term.work ? unitsOf(term.work.unit, 2).slice(2) : 'items'
  const existing =
    r?.reserved && r.status !== 'insufficient'
      ? r.periods.filter((p) => p.completed >= r.reserved).length + ' of ' + r.periods.length
      : undefined
  const rows: [
    string,
    (string | number | undefined)?,
    (string | number | undefined)?,
    (string | number | undefined)?,
  ][] = [
    [
      reserved ? 'New ' + unit : 'Quantity',
      reserved ? 0 : undefined,
      data.quantity,
      other?.quantity,
    ],
    ['Comparison window', deadline(data), deadline(data), deadline(other)],
    [
      'Total required',
      r?.reserved,
      r && data.quantity ? r.reserved + data.quantity : undefined,
      other?.result && other.quantity ? other.result.reserved + other.quantity : undefined,
    ],
    ['Periods meeting target', existing, scored(data), scored(other)],
    ['Estimated hours', r?.remainingHours, r?.estimatedHours, other?.result?.estimatedHours],
    ['Estimated labour cost', undefined, labour(data), other && labour(other)],
  ]
  const current = reserved || r?.remainingHours !== undefined
  const title =
    r?.status === 'short'
      ? 'Renegotiate the delivery target'
      : r?.status === 'consistent'
        ? 'The target fits past performance'
        : r?.status === 'mixed'
          ? 'Delivery has varied'
          : r
            ? 'Too little history to judge this deadline'
            : data.quantity && data.days
              ? summary(term, data)
              : term.subject
  return (
    <>
      <h2>{title}</h2>
      <p className="takeaway">
        {r && term.work ? deliverySummary(data, term.work.unit) : term.quote}
      </p>
      {r ? (
        <table className="comparison delivery-comparison" aria-label="Contract comparison">
          <thead>
            <tr>
              <th>{unit.charAt(0).toUpperCase() + unit.slice(1)}</th>
              {current && <ScenarioHeader label="Current" />}
              <ScenarioHeader label="Proposal" />
              {other && <ScenarioHeader label="Counteroffer" />}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter(
                ([name, ...values]) =>
                  (reserved || name !== 'Total required') && values.some((v) => v !== undefined),
              )
              .map(([key, base, proposal, alternative]) => (
                <tr key={key}>
                  <th scope="row">{key}</th>
                  {current && <td>{base ?? '—'}</td>}
                  <td>{proposal ?? '—'}</td>
                  {other && <td>{alternative ?? '—'}</td>}
                </tr>
              ))}
          </tbody>
        </table>
      ) : null}
      <div className="delivery-facts">
        {term.due && <p>Due {dateLabel(term.due)}</p>}
        {term.currency && term.amount !== undefined && (
          <p>Contract amount · {money(term.amount, term.currency)}</p>
        )}
        {work?.shifts && (
          <p>
            {work.team} · {work.shifts.hours} hours scheduled in {period(work.shifts.month)}
          </p>
        )}
        {work?.committed?.committed ? (
          <p>{work.committed.committed} hours a month reserved for other contracts.</p>
        ) : null}
        {data.other?.count ? (
          <small>{data.other.count} other work items compete for the team’s time.</small>
        ) : null}
        {work?.payroll && !labour(data) && (
          <p>
            {work.team} payroll · {money(work.payroll.cents / 100, 'USD')} in{' '}
            {period(work.payroll.month)}
          </p>
        )}
        {work?.worked && !labour(data) && (
          <p>
            {work.worked.hours} approved hours in {period(work.worked.month)}
          </p>
        )}
        {data.repository && !r && (
          <p>
            {data.repository.merged} merged pull requests through{' '}
            {dateLabel(data.repository.through)}.
          </p>
        )}
        {data.selected && (
          <p>
            Comparison based on {data.type?.name} tickets in {data.project?.key}.
          </p>
        )}
      </div>
      {plot && <Chart plot={plot} />}
      {r && term.work?.chart === 'table' && r.periods.length > 0 && (
        <table className="comparison delivery-comparison" aria-label="Completion history">
          <thead>
            <tr>
              <th>Period ending</th>
              <th>Completed</th>
            </tr>
          </thead>
          <tbody>
            {r.periods.map((p) => (
              <tr key={p.through}>
                <th scope="row">{dateLabel(p.through)}</th>
                <td>{p.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {children}
      {evidence && (
        <div className="actions">
          <button className="tc-primary" type="button" onClick={evidence}>
            View evidence <ArrowRight size={16} />
          </button>
        </div>
      )}
    </>
  )
}
