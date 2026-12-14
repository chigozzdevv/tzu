import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Active, Alerts } from '@/review/monitor'
import { Schedule } from '@/review/schedule'
import { Service } from '@/review/service'
import type { Effective, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, collectResult, reviewPath } from '@/ui/client'
import { Heading, useDesk } from '@/ui/desk'
import { wording } from '@/ui/format'
import type { Session } from '@/ui/types'
import { Access } from '@/web/access'
import { ScopeForm } from '@/web/scope'

type Props = { client: Client; review: string; run?: string; report?: string; mode?: string }
export function Review({ client, review, run, report, mode }: Props) {
  const { items } = useDesk()
  const [setup, configure] = useState(false)
  const [data, load] = useState<ReviewData>()
  const [ready, setReady] = useState<Session>()
  const [rule, selectRule] = useState<Effective>()
  const [prior, refresh] = useState<Session>()
  const [message, setMessage] = useState('Checking source access…')
  const [blocked, lock] = useState('')
  const { task, busy, error } = useActivity()
  useEffect(() => {
    let live = true
    let timer: number | undefined
    async function check(first: boolean) {
      try {
        const latest = await client.call('open', { review })
        if (!live) return
        if (latest.changed) {
          load(latest)
          setReady(undefined)
          refresh(undefined)
          return
        }
        const selected = run ?? prior?.analysis.id
        if (selected) {
          const result = await collectResult(client, review, selected, () => {
            if (live) setMessage('Calculating monthly results…')
          })
          if (!live) return
          if (first && run) setReady(result)
          if (timer) window.clearTimeout(timer)
          timer = window.setTimeout(
            () => lock('Evidence expired. Collect a new snapshot.'),
            Math.max(1, result.expires - Date.now()),
          )
        }
        load(latest)
      } catch (e) {
        if (live) lock(e instanceof Error ? e.message : 'Unable to verify access.')
      }
    }
    void check(true)
    function recheck() {
      if (!document.hidden) void check(false)
    }
    document.addEventListener('visibilitychange', recheck)
    return () => {
      live = false
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [client, review, run, prior])

  if (blocked)
    return (
      <div>
        <p role="alert">{blocked}</p>
        <button type="button" onClick={() => client.navigate('/')}>
          Dashboard
        </button>
      </div>
    )
  if (!data || (run && !ready && !data.changed)) return <p role="status">{message}</p>
  const { source, canEdit, changed } = data
  const watch = items.find((r) => r.id === review)?.watch ?? data.watch
  if (!changed) {
    if (run && ready) return <Service data={data} initial={ready} report={report} />
    if (mode === 'schedule') return <Schedule data={data} />
    if (watch && mode === 'active') return <Active data={data} watch={watch} />
    if (watch && mode === 'alerts')
      return <Alerts title={source.title} review={review} watch={watch} />
  }
  return (
    <div>
      <Heading
        title={source.title}
        status={watch ? 'Active' : changed ? 'Source changed' : 'In review'}
      >
        {source.id !== 'direct' && !client.local && (
          <button
            type="button"
            className="bare"
            aria-label="Open in Confluence"
            onClick={() => client.open('/wiki/pages/viewpage.action?pageId=' + source.id)}
          >
            <ExternalLink size={16} />
          </button>
        )}
      </Heading>
      {changed ? (
        <section>
          <p>The published page changed. Previous results are locked.</p>
          {canEdit && !source.kind && (
            <button
              type="button"
              className="tc-primary"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  const saved = await client.call('create', {
                    page: source.id,
                    version: source.version,
                  })
                  client.navigate(reviewPath(saved.review))
                })
              }
            >
              Review updated page
            </button>
          )}
          {source.kind && <p>Start a new review with the updated page and your attached terms.</p>}
        </section>
      ) : (
        <>
          <details
            className="passages"
            open={source.passages.length <= 3 && !data.runs.length && !setup}
          >
            <summary>Contract wording</summary>
            {source.passages.map((p) => (
              <blockquote key={p.id}>{p.text}</blockquote>
            ))}
          </details>
          {canEdit && !watch && !setup && !prior && !rule && (
            <div className="tc-actions start-review">
              {data.jira && (
                <button type="button" className="tc-primary" onClick={() => configure(true)}>
                  Test service levels
                </button>
              )}
              <button
                type="button"
                className={data.jira ? '' : 'tc-primary'}
                onClick={() => client.navigate(reviewPath(review) + '/schedule')}
              >
                {data.plan ? 'Review schedule' : 'Review payments or delivery'}
              </button>
            </div>
          )}
          {watch && (
            <button
              type="button"
              className="tc-link"
              onClick={() => client.navigate(reviewPath(review) + '/active')}
            >
              View active terms
            </button>
          )}
          {!data.jira && !data.runs.length && (
            <p>
              {client.local
                ? 'Open Tzu in Atlassian to test service levels against Jira requests.'
                : 'Connect Jira to test service levels against request history.'}
            </p>
          )}
          {canEdit && data.jira && (setup || prior || rule) && (
            <ScopeForm
              data={data}
              client={client}
              prior={prior}
              rule={rule}
              key={rule?.id ?? prior?.analysis.id ?? 'new'}
            />
          )}
        </>
      )}
      {canEdit && !!data.rules?.length && !changed && (
        <section className="tc-card">
          <h2>Confirmed terms</h2>
          {data.rules.map((entry, i) => (
            <div key={entry.id} className="tc-record">
              <strong>
                {i ? 'Earlier version' : 'Latest version'} ·{' '}
                {new Date(entry.created).toLocaleDateString()}
              </strong>
              <p>{wording(entry.terms)}</p>
              {data.jira && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    task(async () => {
                      const saved = data.runs.includes(entry.run)
                        ? await collectResult(client, review, entry.run)
                        : undefined
                      selectRule(entry)
                      refresh(saved)
                    })
                  }
                >
                  Refresh against these terms
                </button>
              )}
            </div>
          ))}
          {rule && (
            <button
              type="button"
              className="tc-link"
              onClick={() => {
                selectRule(undefined)
                refresh(undefined)
              }}
            >
              Cancel refresh
            </button>
          )}
        </section>
      )}
      {data.runs.length > 0 && (
        <section className="tc-card">
          <h2>Saved runs</h2>
          {data.runs.map((id, i) => (
            <div className="tc-row tc-record" key={id}>
              <button
                type="button"
                className="tc-link"
                onClick={() => client.navigate(reviewPath(review, id))}
              >
                {i ? 'Earlier run ' + String(data.runs.length - i) : 'Latest run'}
              </button>
              {canEdit && data.jira && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    task(async () => {
                      selectRule(undefined)
                      refresh(await collectResult(client, review, id))
                    })
                  }
                >
                  Reuse mapping
                </button>
              )}
            </div>
          ))}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {canEdit && <Access client={client} review={review} installation={data.installation} />}
    </div>
  )
}
