import { type ReactNode, useState } from 'react'
import type { AuditEvent, ReviewData, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'

export function ContractText({ source, expanded }: { source: Source; expanded: boolean }) {
  const paragraphs = source.passages.filter((p) => p.text !== 'Embedded content requires review.')
  const firstIsTitle =
    source.kind !== 'combined' && paragraphs.length > 1 && paragraphs[0]?.text === source.title
  return (
    <details className="passages" open={expanded}>
      <summary>Contract text</summary>
      <article aria-label="Contract text">
        {paragraphs.slice(firstIsTitle ? 1 : 0).map((p) => (
          <p key={p.id}>{p.text}</p>
        ))}
        {paragraphs.length < source.passages.length && (
          <small>Embedded content is outside this review.</small>
        )}
      </article>
    </details>
  )
}

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

function HistoryItem({
  name,
  created,
  children,
}: {
  name: string
  created?: number
  children: ReactNode
}) {
  return (
    <div className="tc-row history-item">
      <div>
        <strong>{name}</strong>
        {created && <time dateTime={new Date(created).toISOString()}>{date.format(created)}</time>}
      </div>
      <div className="tc-actions">{children}</div>
    </div>
  )
}

export function ReviewHistory({
  data,
  reuse,
  busy,
}: {
  data: ReviewData
  reuse?: (run: string) => void
  busy: boolean
}) {
  const { client } = useDesk()
  const { runs, review, plan, runDates } = data
  return (
    <section className="tc-card history">
      <h2>Review history</h2>
      {plan && (
        <HistoryItem
          name={plan.plan.kind === 'lease' ? 'Payment schedule' : 'Delivery schedule'}
          created={plan.created}
        >
          <button
            type="button"
            onClick={() => client.navigate(reviewPath(review.id) + '/schedule')}
          >
            View schedule
          </button>
        </HistoryItem>
      )}
      {runs.map((id, index) => (
        <HistoryItem
          key={id}
          name={
            runDates?.[id]
              ? 'Service levels'
              : index === 0
                ? 'Latest review'
                : 'Review ' + (runs.length - index)
          }
          created={runDates?.[id]}
        >
          {reuse && (
            <button type="button" className="tc-link" disabled={busy} onClick={() => reuse(id)}>
              Reuse settings
            </button>
          )}
          <button type="button" onClick={() => client.navigate(reviewPath(review.id, id))}>
            View results
          </button>
        </HistoryItem>
      ))}
      {data.canEdit && !client.local && <Activity review={review.id} />}
    </section>
  )
}

function Activity({ review }: { review: string }) {
  const { client } = useDesk()
  const { task, busy, error } = useActivity()
  const [rows, set] = useState<AuditEvent[]>()
  return (
    <details
      className="adjust"
      onToggle={(e) => {
        if (e.currentTarget.open) task(async () => set(await client.call('audit', { review })))
      }}
    >
      <summary>Activity log</summary>
      {error && <p role="alert">{error}</p>}
      {rows?.map((row) => (
        <div className="tc-row audit-event" key={row.id}>
          <span>
            {row.action}
            {row.revision ? ' · ' + row.revision : ''}
          </span>
          <small>Owner · {date.format(row.at)}</small>
        </div>
      ))}
      {busy && <small role="status">Loading activity…</small>}
      {rows && !rows.length && <small>No recorded activity.</small>}
    </details>
  )
}
