import { useEffect, useState } from 'react'
import { Reading, useReading } from '@/review/assistant'
import { LinkedTerms } from '@/review/links'
import { Active, Alerts } from '@/review/monitor'
import { Schedule } from '@/review/schedule'
import { Service } from '@/review/service'
import type { Obligation } from '@/shared/insights'
import type { Effective, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, collectResult, reviewPath } from '@/ui/client'
import { OriginalPage } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'
import { wording } from '@/ui/format'
import { Spinner } from '@/ui/spinner'
import type { Session } from '@/ui/types'
import { Access } from '@/web/access'
import { ContractText, ReviewHistory } from '@/web/contract'
import { ScopeForm } from '@/web/scope'

type Props = { client: Client; review: string; run?: string; report?: string; mode?: string }
export function Review({ client, review, run, report, mode }: Props) {
  const { items } = useDesk()
  const [term, choose] = useState<Obligation>()
  const [schedule, startSchedule] = useState(false)
  const [setup, configure] = useState(false)
  const [data, load] = useState<ReviewData>()
  const reading = useReading(
    client,
    review,
    !!data?.ai && !data.changed && !run && !mode && !data.watch,
  )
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
          if (run && (first || !latest.canEdit)) setReady(result)
          if (timer) window.clearTimeout(timer)
          const expires = result.expires
          function checkExpiry() {
            const remaining = expires - Date.now()
            if (remaining <= 0) lock('Evidence expired. Collect a new snapshot.')
            else timer = window.setTimeout(checkExpiry, Math.min(remaining, 2147483647))
          }
          checkExpiry()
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
  if (!data || (run && !ready && !data.changed)) return <Spinner label={message} />
  const { source, canEdit, changed } = data
  const watch = items.find((r) => r.id === review)?.watch ?? data.watch
  const overview = !setup && !prior && !rule
  const hasResults = data.runs.length > 0 || !!data.plan
  if (!changed) {
    if (run && ready && !prior)
      return (
        <Service
          key={JSON.stringify(data.grants)}
          data={data}
          initial={ready}
          report={report}
          collect={refresh}
        />
      )
    if (mode === 'schedule' || schedule)
      return (
        <Schedule
          data={data}
          term={term}
          cancel={schedule ? () => startSchedule(false) : undefined}
        />
      )
    if (watch && mode === 'active') return <Active data={data} watch={watch} />
    if (watch && mode === 'alerts')
      return <Alerts title={source.title} review={review} watch={watch} />
  }
  return (
    <div>
      <Heading
        title={source.title}
        status={
          data.replacedBy
            ? 'Replaced'
            : watch
              ? 'Active'
              : changed
                ? 'Source changed'
                : data.link?.kind === 'amendment'
                  ? 'Amendment'
                  : 'In review'
        }
      >
        <OriginalPage source={source} />
      </Heading>
      {data.replacedBy && (
        <button
          type="button"
          onClick={() => client.navigate(reviewPath(data.replacedBy ?? review) + '/active')}
        >
          Open current terms
        </button>
      )}
      {data.link && !watch && !data.replacedBy && (
        <button
          type="button"
          className="tc-link"
          onClick={() => client.navigate(reviewPath(data.link?.parent ?? review) + '/active')}
        >
          {data.link.kind === 'amendment' ? 'View original terms' : 'View related terms'}
        </button>
      )}
      {changed ? (
        <section>
          <p>The published page changed. Previous results are locked.</p>
          {data.activeSource && <LinkedTerms data={data} />}
          {canEdit && !data.activeSource && !source.kind && (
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
          {source.kind && !data.activeSource && (
            <p>Start a new review with the updated page and your attached terms.</p>
          )}
        </section>
      ) : (
        <>
          {data.ai && !mode && !watch && overview && (
            <Reading
              data={data}
              {...reading}
              choose={(selected) => {
                choose(selected)
                if (selected.kind === 'reply' || selected.kind === 'resolution') configure(true)
                else startSchedule(true)
              }}
            />
          )}
          {overview && (
            <ContractText
              source={source}
              expanded={
                mode === 'source' || (!data.ai && source.passages.length <= 3 && !hasResults)
              }
            />
          )}
          {overview && hasResults && (
            <ReviewHistory
              data={data}
              busy={busy}
              reuse={
                canEdit && data.jira
                  ? (id) =>
                      task(async () => {
                        refresh(await collectResult(client, review, id))
                      })
                  : undefined
              }
            />
          )}
          {canEdit &&
            !watch &&
            overview &&
            (data.jira || !data.plan) &&
            (!data.ai || mode || reading.page) && (
              <section className={hasResults ? 'tc-card new-analysis' : 'start-review'}>
                {hasResults && <h2>New analysis</h2>}
                <div className="tc-actions">
                  {data.jira && (
                    <button
                      type="button"
                      className={hasResults ? '' : 'tc-primary'}
                      onClick={() => {
                        choose(undefined)
                        configure(true)
                      }}
                    >
                      {hasResults ? 'Service levels' : 'Test service levels'}
                    </button>
                  )}
                  {!data.plan && (
                    <button
                      type="button"
                      className={data.jira || hasResults ? '' : 'tc-primary'}
                      onClick={() => client.navigate(reviewPath(review) + '/schedule')}
                    >
                      {hasResults ? 'Payments or delivery' : 'Review payments or delivery'}
                    </button>
                  )}
                </div>
              </section>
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
          {!data.jira && !hasResults && (
            <p>
              {client.local
                ? 'Open Tzu in Atlassian to test service levels against Jira requests.'
                : 'Connect Jira to test service levels against request history.'}
            </p>
          )}
          {canEdit && data.jira && (setup || prior || rule) && (
            <ScopeForm
              data={data}
              term={term}
              reading={reading.page}
              cancel={() => {
                configure(false)
                choose(undefined)
                refresh(undefined)
                selectRule(undefined)
              }}
              client={client}
              forecast={!!run && !!prior}
              prior={prior}
              rule={rule}
              key={rule?.id ?? prior?.analysis.id ?? 'new'}
            />
          )}
        </>
      )}
      {canEdit && !setup && !prior && !!data.rules?.length && !changed && (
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
      {error && <p role="alert">{error}</p>}
      {(canEdit || data.replacedBy) && overview && (
        <Access
          archived={!!data.replacedBy}
          client={client}
          review={review}
          installation={data.installation}
        />
      )}
    </div>
  )
}
