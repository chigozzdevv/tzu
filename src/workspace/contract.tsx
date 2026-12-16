import { useState } from 'react'
import type { AuditEvent, ReviewData, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { period } from '@/ui/format'

export function ContractText({
  source,
  expanded,
  standalone = false,
}: {
  source: Source
  expanded: boolean
  standalone?: boolean
}) {
  const paragraphs = source.passages.filter((p) => p.text !== 'Embedded content requires review.')
  const firstIsTitle =
    source.kind !== 'combined' && paragraphs.length > 1 && paragraphs[0]?.text === source.title
  const text = (
    <article aria-label="Contract text">
      {paragraphs.slice(firstIsTitle ? 1 : 0).map((p) => (
        <p key={p.id}>{p.text}</p>
      ))}
      {paragraphs.length < source.passages.length && (
        <small>Embedded content is outside this review.</small>
      )}
    </article>
  )
  if (standalone) return <div className="passages">{text}</div>
  return (
    <details className="passages" open={expanded}>
      <summary>Contract text</summary>
      {text}
    </details>
  )
}

const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

type RecordLink = {
  label: string
  action: string
  path: string
  created?: number
  run?: string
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
  const { client, tabs } = useDesk()
  const { runs, review, plan, runDates, reports = [] } = data
  const path = reviewPath(review.id)
  const rows: RecordLink[] = runs.map((run, index) => ({
    run,
    created: runDates?.[run],
    path: reviewPath(review.id, run),
    label: data.archivedRuns?.includes(run)
      ? 'Service levels · Read-only'
      : runDates?.[run]
        ? 'Service levels'
        : index === 0
          ? 'Latest review'
          : 'Review ' + (runs.length - index),
    action: 'View results',
  }))
  if (plan)
    rows.push({
      created: plan.created,
      path: path + '/schedule',
      label: plan.plan.kind === 'lease' ? 'Payment schedule' : 'Delivery schedule',
      action: 'View schedule',
    })
  for (const file of reports) {
    const label =
      file.settings.audience + ' report' + (file.month ? ' · ' + period(file.month) : '')
    rows.push({
      created: file.created,
      path: file.month ? path + '/statements/' + file.id : reviewPath(review.id, file.run, file.id),
      label,
      action: 'Open ' + label,
    })
  }
  rows.sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
  return (
    <section className="history" aria-label="Review history">
      {rows.map(({ path, label, action, created, run }) => (
        <div className="history-item" key={path}>
          <button
            type="button"
            className="bare history-link"
            aria-label={action}
            onClick={() => {
              if (run || path.endsWith('/schedule')) tabs.set(path, 'Impact')
              client.navigate(path)
            }}
          >
            <span>{label}</span>
            {created && (
              <time dateTime={new Date(created).toISOString()}>{date.format(created)}</time>
            )}
          </button>
          {run && reuse && (
            <button type="button" className="tc-link" disabled={busy} onClick={() => reuse(run)}>
              Reuse settings
            </button>
          )}
        </div>
      ))}
      {!rows.length && <p>No results or reports yet.</p>}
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
