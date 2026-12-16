import { useEffect, useState } from 'react'
import { reconcile } from '@/clauses/bind'
import { time } from '@/review/summary'
import type { Brief, Finding, Obligation, PageReading } from '@/shared/insights'
import type { ReviewData } from '@/shared/review'
import type { Client } from '@/ui/client'
import { goal } from '@/ui/format'
import { Spinner } from '@/ui/spinner'

export function useReading(client: Client, id: string, enabled: boolean) {
  const [page, show] = useState<PageReading>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let live = true
    async function read() {
      if (attempt > 0) show(undefined)
      let offset = 0
      const merged: PageReading = { projects: [] }
      for (;;) {
        const part = await client.call('interpret', { review: id, offset })
        if (!live) return
        if (offset === 0) merged.projects = part.projects
        if (part.problem) {
          merged.problem = part.problem
          // An unread page might supersede a term found earlier.
          delete merged.reading
          break
        }
        if (part.reading) {
          if (!merged.reading) merged.reading = part.reading
          else {
            merged.reading.terms.push(...part.reading.terms)
            merged.reading.customer ??= part.reading.customer
          }
        }
        if (!part.next || part.next <= offset) break
        offset = part.next
      }
      if (merged.reading) {
        merged.reading.terms = reconcile(merged.reading.terms)
        if (offset > 0) delete merged.reading.projectScope
      }
      show(merged)
    }
    void read().catch(() => {
      if (live) show({ projects: [], problem: 'AI could not finish reading this document.' })
    })
    return () => {
      live = false
    }
  }, [client, id, enabled, attempt])
  return { page, retry: () => retry((a) => a + 1) }
}
export function useBrief(
  client: Client,
  review: string,
  run: string,
  enabled: boolean,
  saved?: Brief,
) {
  const [finding, show] = useState<Finding & { id: string; review: string; attempt: number }>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!enabled || saved) return
    let live = true
    client
      .call('analyze', { review, run })
      .then((f) => {
        if (live) show({ ...f, id: run, review, attempt })
      })
      .catch(() => {
        if (live) show({ problem: 'Couldn’t load the summary.', id: run, review, attempt })
      })
    return () => {
      live = false
    }
  }, [client, review, run, enabled, saved, attempt])
  const current =
    finding?.id === run && finding.review === review && finding.attempt === attempt
      ? finding
      : undefined
  return {
    brief: enabled ? (saved ?? current?.brief) : undefined,
    status: {
      pending: enabled && !saved && !current,
      problem: enabled && !saved ? current?.problem : undefined,
      retry: () => retry((i) => i + 1),
    },
  }
}

export function Reading({
  data,
  page,
  retry,
  choose,
}: {
  data: ReviewData
  page?: PageReading
  retry: () => void
  choose: (term: Obligation) => void
}) {
  if (!page) return <Spinner label="Reading the contract" />
  const reading = page.reading
  return (
    <div className="reading">
      {page.problem && (
        <p role="status">
          {page.problem}{' '}
          <button className="tc-link" type="button" onClick={retry}>
            Try again
          </button>
        </p>
      )}
      {reading && (
        <>
          <h2>
            {reading.terms.length ? 'What would you like to review?' : 'No commitment identified'}
          </h2>
          {reading.terms.length !== 1 && <p>{reading.summary}</p>}
          {reading.terms.map((t, i) => {
            const timing = t.kind === 'resolution' || t.kind === 'reply'
            const supported = timing ? data.jira : t.kind !== 'other'
            return (
              <div className="obligation" key={t.passage + String(i)}>
                <div>
                  <strong>{t.subject}</strong>
                  {timing && (
                    <small>
                      {[
                        t.kind === 'reply' ? 'First reply' : 'Resolution',
                        t.minutes ? time(t.minutes) : '',
                        t.working ? 'Business hours' : '',
                        t.target !== undefined ? goal(t.target) : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                  <p>{t.quote}</p>
                  {t.question && <small>{t.question}</small>}
                </div>
                {supported ? (
                  <button
                    className={reading.terms.length === 1 ? 'tc-primary' : undefined}
                    type="button"
                    onClick={() => choose(t)}
                  >
                    {timing ? 'Test in Jira' : 'Review dates'}
                  </button>
                ) : (
                  <small>Needs review</small>
                )}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
