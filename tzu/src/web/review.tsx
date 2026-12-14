import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Effective, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { wording } from '@/ui/format'
import { Sandbox } from '@/ui/sandbox'
import type { Session } from '@/ui/types'
import { Access } from '@/web/access'
import { actionsFor, type Client, collectResult, reviewPath } from '@/web/client'
import { ScopeForm } from '@/web/scope'

type Props = { client: Client; review: string; run?: string; report?: string; mode?: string }
export function Review({ client, review, run, report }: Props) {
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
  const back = () => client.navigate(reviewPath(review))
  if (blocked)
    return (
      <div>
        <p role="alert">{blocked}</p>
        <button type="button" onClick={() => client.navigate('/')}>
          For you
        </button>
      </div>
    )
  if (!data || (run && !ready && !data.changed)) return <p role="status">{message}</p>
  const { source, canEdit, changed } = data
  if (run && ready && !changed)
    return (
      <Sandbox
        key={run}
        initial={ready}
        title={source.title}
        canEdit={canEdit}
        initialReport={report}
        actions={actionsFor(client, ready, data.installation)}
        back={back}
        passage={source.passages.find((p) => p.id === ready.analysis.settings.passage)?.text}
      />
    )
  return (
    <div className="tc-board">
      <div className="tc-row">
        <button type="button" className="tc-link" onClick={() => client.navigate('/contracts')}>
          All contracts
        </button>
        <button
          type="button"
          className="tc-link"
          onClick={() => client.open('/wiki/pages/viewpage.action?pageId=' + source.id)}
        >
          Open in Confluence <ExternalLink size={14} />
        </button>
      </div>
      <h1>{source.title}</h1>
      <div className="tc-row">
        <strong>
          Published page {source.id} · pinned v{data.review.version}
        </strong>
        <span>{canEdit ? 'Owner' : 'Read only'}</span>
      </div>
      {changed && (
        <section className="tc-card">
          <h2>Source changed</h2>
          <p>
            The page is now at version {source.version}. Previous results are locked. Review the
            current passage before starting another run.
          </p>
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
            Review version {source.version}
          </button>
        </section>
      )}
      <section className="tc-card">
        <h2>Published passages · v{source.version}</h2>
        <p>
          Only confirmed first public reply commitments use the 24/7 clock. Other obligations stay
          untested.
        </p>
        {(['candidate', 'clarify', 'unsupported'] as const).map((state) => {
          const rows = source.passages.filter((p) => p.state === state)
          return (
            <details key={state} open={state === 'candidate' && rows.length < 5}>
              <summary>
                {
                  {
                    candidate: 'Review for testing',
                    clarify: 'Needs clarification',
                    unsupported: 'Unsupported',
                  }[state]
                }{' '}
                ({rows.length})
              </summary>
              {rows.map((p) => (
                <blockquote key={p.id}>
                  <strong>
                    {p.location} · {p.id}
                  </strong>
                  <p>{p.text}</p>
                </blockquote>
              ))}
            </details>
          )
        })}
      </section>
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
                {i ? 'Earlier run' : 'Latest run'} · {id.slice(0, 12)}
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
      {!changed &&
        canEdit &&
        (data.jira ? (
          <ScopeForm
            data={data}
            client={client}
            prior={prior}
            rule={rule}
            key={rule?.id ?? prior?.analysis.id ?? 'new'}
          />
        ) : (
          <p className="tc-warn">
            Connect Jira on this site to collect requests. The sample is available in the sidebar.
          </p>
        ))}
      {canEdit && <Access client={client} review={review} />}
    </div>
  )
}
