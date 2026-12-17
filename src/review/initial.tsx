import { createContext, type ReactNode, useState } from 'react'
import type { Run, Snapshot } from '@/engine/types'
import type { Model } from '@/reports/model'
import { Evidence } from '@/review/evidence'
import { ReportView } from '@/review/report'
import { time } from '@/review/summary'
import { Tabs, useTabs } from '@/review/tabs'
import { WorkEvidence } from '@/review/work-evidence'
import type { Obligation } from '@/shared/insights'
import { dateLabel, money } from '@/shared/portfolio'
import type { ReviewData } from '@/shared/review'
import { useDesk } from '@/ui/desk'
import { goal, pct, period } from '@/ui/format'

type Preview = { run: Run; snapshot: Snapshot }
export const RequestPreview = createContext<((value?: Preview) => void) | null>(null)

function finding(term: Obligation) {
  if (term.kind === 'reply' || term.kind === 'resolution') {
    return [
      term.kind === 'reply' ? 'First reply' : 'Resolution',
      term.minutes && time(term.minutes),
      term.working && 'Business hours',
      term.target !== undefined && goal(term.target),
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (term.amount !== undefined && term.currency && !term.question) {
    const charge = Math.round(term.amount * 100) + Math.round((term.charge ?? 0) * 100)
    if (term.kind === 'lease' && term.months)
      return money((charge * term.months) / 100, term.currency) + ' over ' + term.months + ' months'
    return money(charge / 100, term.currency) + (term.kind === 'lease' ? ' per month' : '')
  }
  return term.subject
}
export function InitialReview({
  data,
  term,
  select,
  tools,
  scope,
  proceed,
}: {
  data: ReviewData
  term: Obligation
  select?: ReactNode
  tools: ReactNode
  scope?: ReactNode
  proceed: () => void
}) {
  const { client } = useDesk()
  const tabs = useTabs()
  const { tab, go } = tabs
  const [preview, setPreview] = useState<Preview>()
  const timing = term.kind === 'reply' || term.kind === 'resolution'
  const summary = finding(term)
  const month = preview?.run.monthly[0]
  const result =
    month && month.rate !== null
      ? period(month.month) +
        ' · ' +
        month.met +
        ' of ' +
        (month.met + month.missed) +
        ' requests on time (' +
        pct(month.rate) +
        ')'
      : undefined
  const gap = timing
    ? !data.jira
      ? 'Connect Jira to check past requests against this target.'
      : 'Request history has yet to be verified.'
    : term.kind === 'other'
      ? 'This commitment needs a manual review.'
      : 'Check the dates before approving the schedule.'
  const model = (audience: string): Model => ({
    title: data.source.title,
    context: audience + ' · Contract review',
    warning: result ? 'Preview based on the selected requests.' : gap,
    sections: [
      { heading: 'Impact', lines: [summary, ...(result ? [result] : [])] },
      { heading: 'Contract', lines: [term.quote, ...(term.question ? [term.question] : [])] },
    ],
  })
  const action =
    term.kind !== 'other' && (!timing || data.jira) && !scope ? (
      <button
        type="button"
        className="tc-primary"
        onClick={() => {
          go('Impact')
          proceed()
        }}
      >
        {timing ? 'Test in Jira' : 'Review dates'}
      </button>
    ) : null
  return (
    <Tabs
      {...tabs}
      preserve
      data={data}
      active={false}
      tools={tools}
      subtitle={month ? period(month.month) : term.due ? dateLabel(term.due) : term.subject}
    >
      <div className="initial-impact" hidden={tab !== 'Impact'}>
        {select}
        {!scope && (
          <>
            <h2>{summary}</h2>
            <p className="takeaway">{term.quote}</p>
            {term.question && <p>{term.question}</p>}
            {!action && <p>{gap}</p>}
            <div className="actions">
              {action}
              <button
                type="button"
                className={action ? 'tc-link' : 'tc-primary'}
                onClick={() => go('Evidence')}
              >
                View evidence
              </button>
            </div>
          </>
        )}
        <RequestPreview.Provider value={setPreview}>{scope}</RequestPreview.Provider>
      </div>
      {tab === 'Evidence' &&
        (preview ? (
          <Evidence run={preview.run} snapshot={preview.snapshot} />
        ) : (
          <WorkEvidence data={{ checked: Date.now(), gaps: [] }} term={term} />
        ))}
      {(tab === 'Decision' || tab === 'Counteroffer') && (
        <>
          <p>{preview ? 'Save the verified proposal in Impact to continue.' : gap}</p>
          {action ?? (
            <button type="button" className="tc-primary" onClick={() => go('Impact')}>
              View impact
            </button>
          )}
        </>
      )}
      {tab === 'Report' && (
        <ReportView
          build={(s) => model(s.audience)}
          draft={async (s) => {
            const latest = await client.call('open', { review: data.review.id })
            if (latest.changed || latest.source.digest !== data.source.digest || !latest.canEdit)
              throw Error('Reopen the contract to verify this report.')
            return model(s.audience)
          }}
        />
      )}
    </Tabs>
  )
}
