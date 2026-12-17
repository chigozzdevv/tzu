import { useState } from 'react'
import { Decision, type Selection } from '@/review/decision'
import { RevisedClause } from '@/review/offer'
import { PlanForm, PriceFields, readPrice } from '@/review/plan-form'
import { ReportPanel, useReportDraft } from '@/review/report'
import { ScenarioHeader } from '@/review/scenario-header'
import { Tabs, useTabs } from '@/review/tabs'
import type { Obligation } from '@/shared/insights'
import { dateLabel, money, type Plan, type Price, planTotal } from '@/shared/portfolio'
import type { ReportSettings, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Heading, useDesk } from '@/ui/desk'

function terms(plan: Plan, price: Price) {
  const amount = money(price.amount + price.charge, plan.currency)
  if (plan.kind === 'delivery')
    return 'Delivery is due by ' + dateLabel(price.due) + ' at a total cost of ' + amount + '.'
  return (
    'The monthly payment is ' +
    amount +
    ', including a service charge of ' +
    money(price.charge, plan.currency) +
    ', for ' +
    plan.months +
    ' months starting ' +
    dateLabel(price.due) +
    '.'
  )
}
export function Schedule({
  data,
  term,
  cancel,
}: {
  data: ReviewData
  term?: Obligation
  cancel?: () => void
}) {
  const { client, reload, back, items } = useDesk()
  const {
    source,
    review: { id: review },
  } = data
  const watch = items.find((r) => r.id === review)?.watch ?? data.watch
  const [record, set] = useState(watch?.plan ?? data.plan)
  const [editing, edit] = useState(!record)
  const [draft, offer] = useState<Price>()
  const tabs = useTabs()
  const editor = useReportDraft()
  const { tab, go } = tabs
  const { task, error, busy } = useActivity()
  const locked = !!watch || !data.canEdit
  async function submit(plan: Plan, value?: Selection) {
    const next = await client.call('plan', {
      review,
      plan,
      revision: record?.revision ?? 0,
      notify: value?.notify ?? false,
      reason: value?.reason ?? '',
      ...(value?.choice ? { choice: value.choice } : {}),
    })
    set(next)
    edit(false)
    offer(undefined)
    reload()
  }
  if (!record || editing)
    return (
      <>
        <Heading title={source.title} status="In review" />
        {error && <p role="alert">{error}</p>}
        {locked ? (
          <p>Only the owner can set these terms.</p>
        ) : (
          <PlanForm
            source={source}
            term={term}
            initial={record?.plan}
            previous={data.amendment?.plan}
            save={(p) => task(() => submit(p))}
            busy={busy}
            cancel={() => (record ? edit(false) : (cancel ?? back)())}
          />
        )}
      </>
    )
  const { plan, choice, reason, notify } = record
  const lease = plan.kind === 'lease'
  const cash = (v: number) => money(v, plan.currency)
  const cost = (price: Price) => planTotal(plan, price)
  const delta = plan.current ? cost(plan.proposal) - cost(plan.current) : null
  const headline =
    delta === null
      ? 'The proposal costs ' + cash(cost(plan.proposal))
      : delta === 0
        ? 'The total cost stays the same'
        : 'The proposal ' + (delta < 0 ? 'saves ' : 'adds ') + cash(Math.abs(delta))
  const prices = [...(plan.current ? [plan.current] : []), plan.proposal, plan.offer]
  const wording = source.passages.find((p) => p.id === plan.passage)?.text ?? ''
  const revised = terms(plan, draft ?? plan.offer)
  const current = plan.current
  const selection = choice ? { choice, reason, notify } : undefined
  const sections = [
    {
      heading: 'Decision',
      lines: [
        choice
          ? choice === 'defer'
            ? 'Deferred'
            : terms(plan, choice === 'approve' ? plan.proposal : plan.offer)
          : 'Pending',
        ...(reason ? [reason] : []),
      ],
    },
    { heading: 'Proposal', lines: [terms(plan, plan.proposal)] },
    { heading: 'Counteroffer', lines: [terms(plan, plan.offer)] },
    {
      heading: 'Operating cost',
      lines: [
        headline,
        'Proposal · ' + cash(cost(plan.proposal)),
        'Counteroffer · ' + cash(cost(plan.offer)),
      ],
    },
  ]
  if (plan.dates.length)
    sections.push({
      heading: 'Obligations',
      lines: plan.dates.map((d) => d.name + ' · ' + dateLabel(d.date)),
    })
  const reportModel = (opts: ReportSettings) => ({
    title: source.title,
    context: opts.audience + ' · ' + plan.currency,
    warning: '',
    sections: opts.audience === 'Negotiation' ? sections.slice(1, 3) : sections,
  })
  return (
    <Tabs
      {...tabs}
      data={data}
      active={!!watch}
      subtitle={lease ? plan.months + ' months' : 'Delivery'}
    >
      {error && <p role="alert">{error}</p>}
      {tab === 'Impact' && (
        <>
          <h2>{headline}</h2>
          <p>
            {lease ? 'Over ' + plan.months + ' months. ' : ''}
            {terms(plan, plan.proposal)}
          </p>
          <table className="comparison">
            <thead>
              <tr>
                <th>Terms</th>
                {current && <ScenarioHeader label="Current" />}
                <ScenarioHeader label="Proposal" />
                <ScenarioHeader label="Counteroffer" />
              </tr>
            </thead>
            <tbody>
              {[
                [lease ? 'Monthly rent' : 'Delivery cost', (p: Price) => cash(p.amount)],
                [lease ? 'Service charge' : 'Other costs', (p: Price) => cash(p.charge)],
                [lease ? 'First payment' : 'Due date', (p: Price) => dateLabel(p.due)],
                [lease ? plan.months + ' months' : 'Total', (p: Price) => cash(cost(p))],
              ].map((row) => {
                const [key, render] = row as [string, (p: Price) => string]
                return (
                  <tr key={key}>
                    <th>{key}</th>
                    {prices.map((p, i) => (
                      <td key={key + String(i)}>{render(p)}</td>
                    ))}
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="actions">
            {!locked && (
              <button type="button" className="tc-link" onClick={() => edit(true)}>
                Edit terms
              </button>
            )}
            <button type="button" className="tc-primary" onClick={() => go('Counteroffer')}>
              {locked ? 'View' : 'Edit'} counteroffer
            </button>
          </div>
        </>
      )}
      {tab === 'Evidence' && (
        <>
          <blockquote>{wording}</blockquote>
          {current && (
            <>
              <h3>Current terms</h3>
              <p>{terms(plan, current)}</p>
            </>
          )}
          {plan.dates.map((d) => (
            <div className="obligation" key={d.name + d.date}>
              <span>{d.name}</span>
              <b>{dateLabel(d.date)}</b>
            </div>
          ))}
          <div className="actions">
            <button type="button" className="tc-primary" onClick={() => go('Counteroffer')}>
              Counteroffer
            </button>
          </div>
        </>
      )}
      {tab === 'Counteroffer' && (
        <form
          onChange={(e) => {
            if (e.currentTarget.checkValidity())
              offer(readPrice(new FormData(e.currentTarget), 'Counteroffer'))
          }}
          onSubmit={(e) => {
            e.preventDefault()
            const next = readPrice(new FormData(e.currentTarget), 'Counteroffer')
            task(async () => {
              if (!locked) await submit({ ...plan, offer: next })
              go('Decision')
            })
          }}
        >
          {!locked && (
            <PriceFields lease={lease} title="Counteroffer" price={draft ?? plan.offer} />
          )}
          <p>
            {cash(cost(draft ?? plan.offer))} total ·{' '}
            {cost(plan.proposal) === cost(draft ?? plan.offer)
              ? 'Same as the proposal'
              : cash(Math.abs(cost(plan.proposal) - cost(draft ?? plan.offer))) +
                (cost(plan.proposal) > cost(draft ?? plan.offer) ? ' less' : ' more') +
                ' than the proposal'}
          </p>
          <RevisedClause text={revised} original={wording} />
          <div className="actions">
            <button type="submit" disabled={busy} className="tc-primary">
              {locked ? 'View decision' : 'Save counteroffer'}
            </button>
          </div>
        </form>
      )}
      {tab === 'Decision' && (
        <Decision
          amendment={data.link?.kind === 'amendment'}
          review={review}
          watch={watch}
          plan={record}
          editable={data.canEdit}
          initial={selection}
          description={(c) =>
            c === 'defer'
              ? 'No terms will be activated.'
              : terms(plan, c === 'approve' ? plan.proposal : plan.offer)
          }
          record={(value) => submit(plan, value)}
          activate={async (enrollment) => {
            await client.call('confirmPlan', { review, id: record.id, enrollment })
          }}
          report={() => go('Report')}
          back={() => go('Counteroffer')}
        />
      )}
      {tab === 'Report' && (
        <ReportPanel
          editor={editor}
          build={reportModel}
          draft={async (opts) => {
            const current = await client.call('open', { review })
            if (current.changed || current.plan?.id !== record.id)
              throw Error('The schedule changed. Reopen the agreement before exporting.')
            return reportModel(opts)
          }}
        />
      )}
    </Tabs>
  )
}
