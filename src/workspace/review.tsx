import { type ComponentType, lazy, Suspense, useEffect, useState } from 'react'
import { Reading, useReading } from '@/review/assistant'
import { InitialReview } from '@/review/initial'
import { DeliveryReview } from '@/review/investigation'
import { LinkedTerms } from '@/review/links'
import { Active, Alerts } from '@/review/monitor'
import { Schedule } from '@/review/schedule'
import { SavedStatement } from '@/review/statement'
import type { Obligation, PageReading } from '@/shared/insights'
import type { Configuration, Effective, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Changes } from '@/ui/changes'
import { type Client, collectResult, reviewPath } from '@/ui/client'
import { ContractLinks, OriginalPage } from '@/ui/contract-links'
import { Heading, useDesk } from '@/ui/desk'
import { wording } from '@/ui/format'
import { Spinner } from '@/ui/spinner'
import type { Session } from '@/ui/types'
import { ContractText, ReviewHistory } from '@/workspace/contract'

const Service = lazy(async () => ({ default: (await import('@/review/service')).Service }))

export type ScopeProps = {
  data: ReviewData
  term?: Obligation
  reading?: PageReading
  cancel: () => void
  client: Client
  forecast?: boolean
  prior?: Session
  recovered?: Configuration
  rule?: Effective
}

type Props = {
  scope?: ComponentType<ScopeProps>
  client: Client
  review: string
  run?: string
  report?: string
  mode?: string
}
export function Review({ scope: ScopeForm, client, review, run, report, mode }: Props) {
  const { items } = useDesk()
  const [otherTerms, showOther] = useState(false)
  const [term, choose] = useState<Obligation>()
  const [schedule, startSchedule] = useState(false)
  const [setup, configure] = useState(false)
  const [dismissed, dismiss] = useState(false)
  const [data, load] = useState<ReviewData>()
  const reading = useReading(
    client,
    review,
    !!data?.ai && !data.changed && !run && !mode && !data.watch,
  )
  const [recovered, reuse] = useState<Configuration>()
  const [ready, setReady] = useState<Session>()
  const [rule, selectRule] = useState<Effective>()
  const [prior, refresh] = useState<Session>()
  const [message, setMessage] = useState('Checking source access…')
  const [blocked, lock] = useState('')
  const [unverified, markUnverified] = useState(false)
  const { task, busy, error } = useActivity()
  useEffect(() => {
    let live = true
    let timer: number | undefined
    async function check(first: boolean) {
      try {
        const latest = await client.call('open', {
          review,
          ...((mode === 'history' || mode === 'statement') && { history: true }),
        })
        if (!live) return
        if (latest.changed) {
          load(latest)
          setReady(undefined)
          refresh(undefined)
          return
        }
        if (recovered) {
          if (!latest.canEdit) throw Error('Access unavailable.')
          load(latest)
          return
        }
        const selected = run ?? prior?.analysis.id
        if (selected) {
          const result = await collectResult(
            client,
            review,
            selected,
            () => {
              if (live) setMessage('Calculating monthly results…')
            },
            run && latest.canEdit && !client.local
              ? () => {
                  if (live) {
                    markUnverified(true)
                    setReady(undefined)
                    load(undefined)
                    refresh(undefined)
                  }
                }
              : undefined,
            report,
          )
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
        if (live) {
          reuse(undefined)
          lock(e instanceof Error ? e.message : 'Unable to verify access.')
        }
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
  }, [client, review, run, mode, prior, recovered, report])

  if (blocked)
    return (
      <div>
        <p role="alert">
          {unverified
            ? 'Jira could not verify the saved requests. The previous results are locked.'
            : blocked}
        </p>
        {run && unverified && (
          <button
            type="button"
            className="tc-primary"
            disabled={busy}
            onClick={() =>
              task(async () => {
                const input = await client.call('recover', { review, run })
                const latest = await client.call('open', { review })
                if (!latest.canEdit || latest.changed)
                  throw Error('Reopen the contract to review the latest terms.')
                setReady(undefined)
                markUnverified(false)
                reuse(input)
                load(latest)
                lock('')
              })
            }
          >
            Refresh from Jira
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        {run && (
          <button
            type="button"
            className="tc-link"
            onClick={() => client.navigate(reviewPath(review))}
          >
            Reopen contract
          </button>
        )}
        <button type="button" onClick={() => client.navigate('/')}>
          Dashboard
        </button>
      </div>
    )
  if (ScopeForm && data?.canEdit && recovered && !data.changed)
    return (
      <>
        <Heading title={data.source.title} />
        <ScopeForm
          data={data}
          client={client}
          recovered={recovered}
          cancel={() => client.navigate(reviewPath(review))}
        />
      </>
    )
  if (!data || (run && !ready && !data.changed)) return <Spinner label={message} />
  const { source, canEdit, changed } = data
  const watch = items.find((r) => r.id === review)?.watch ?? data.watch
  const hasResults = data.runs.length > 0 || !!data.plan
  const terms = reading.page?.reading?.terms
  const first = terms?.length === 1 ? terms[0] : undefined
  const automatic = !!(
    ScopeForm &&
    !dismissed &&
    !otherTerms &&
    !setup &&
    !mode &&
    !hasResults &&
    !prior &&
    !rule &&
    !watch &&
    !data.amendment &&
    data.jira &&
    data.canEdit &&
    reading.page?.automatic &&
    first &&
    (first.kind === 'reply' || first.kind === 'resolution')
  )
  const overview = !automatic && !setup && !prior && !rule
  if (!changed) {
    if (mode === 'statement')
      return (
        <SavedStatement
          data={data}
          item={data.reports.find((item) => item.month && item.id === report)}
        />
      )
    if (run && ready && !prior)
      return (
        <Suspense fallback={<Spinner label={message} />}>
          <Service
            key={JSON.stringify(data.grants)}
            data={data}
            initial={ready}
            report={report}
            collect={refresh}
          />
        </Suspense>
      )
    if (mode === 'schedule' || schedule)
      return (
        <Schedule
          data={data}
          term={term}
          cancel={schedule ? () => startSchedule(false) : undefined}
        />
      )
    const selected =
      term ?? data.delivery?.term ?? terms?.find((t) => t.inquiry && t.work) ?? terms?.[0]
    const delivery = selected?.inquiry ? selected : undefined
    const picker =
      !watch && selected && terms && terms.length > 1 ? (
        <div className="delivery-context">
          <label>
            Commitment
            <select
              value={terms.findIndex(
                (t) => t === selected || (!!t.inquiry && t.inquiry === selected.inquiry),
              )}
              onChange={(e) => {
                const next = terms[Number(e.target.value)]
                if (!next) return
                choose(next)
                dismiss(false)
                configure(false)
              }}
            >
              {terms.map((t, i) => (
                <option key={t.inquiry ?? t.passage + t.quote + t.kind} value={i}>
                  {t.subject}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null
    const tools = !watch ? (
      <button
        type="button"
        onClick={() => {
          configure(false)
          dismiss(true)
          showOther(true)
        }}
      >
        Review other terms
      </button>
    ) : null
    if (
      !mode &&
      overview &&
      !run &&
      !otherTerms &&
      delivery?.inquiry &&
      delivery.work &&
      data.canEdit &&
      (!watch || watch.delivery)
    ) {
      return (
        <DeliveryReview
          key={delivery.inquiry}
          review={{ ...data, watch }}
          inquiry={delivery.inquiry}
          term={delivery}
          context={picker}
          tools={tools}
        />
      )
    }
    if (
      !mode &&
      !run &&
      !otherTerms &&
      !hasResults &&
      !watch &&
      !prior &&
      !rule &&
      !data.amendment &&
      canEdit &&
      selected &&
      !selected.inquiry &&
      data.ai &&
      !data.rules?.length &&
      (overview || setup || automatic)
    ) {
      return (
        <InitialReview
          key={selected.passage + selected.kind + selected.quote}
          data={data}
          term={selected}
          select={picker}
          tools={tools}
          proceed={() => {
            choose(selected)
            if (selected.kind === 'reply' || selected.kind === 'resolution') configure(true)
            else startSchedule(true)
          }}
          scope={
            ScopeForm && data.jira && (automatic || setup) ? (
              <ScopeForm
                data={data}
                term={selected}
                reading={reading.page}
                client={client}
                cancel={() => {
                  dismiss(true)
                  configure(false)
                }}
              />
            ) : null
          }
        />
      )
    }
    if (watch && mode === 'active') return <Active data={data} watch={watch} />
    if (watch && mode === 'alerts')
      return <Alerts title={source.title} review={review} watch={watch} />
  }
  if (!changed && overview && (mode === 'history' || mode === 'source'))
    return (
      <>
        <Heading title={source.title}>
          <OriginalPage source={source} />
        </Heading>
        <div className="rail">
          <div>
            {(['source', 'history'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className="bare"
                aria-pressed={mode === k}
                onClick={() => client.navigate(reviewPath(review) + '/' + k)}
              >
                {k === 'source' ? 'Contract' : 'History'}
              </button>
            ))}
          </div>
        </div>
        {mode === 'history' ? (
          <ReviewHistory
            data={data}
            busy={busy}
            reuse={
              canEdit && data.jira
                ? (id) => task(async () => refresh(await collectResult(client, review, id)))
                : undefined
            }
          />
        ) : (
          <ContractText source={source} expanded standalone />
        )}
        {error && <p role="alert">{error}</p>}
      </>
    )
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
        {changed ? <OriginalPage source={source} /> : <ContractLinks data={data} />}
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
          {data.previous ? (
            <details open className="passages">
              <summary>Wording changes</summary>
              <article className="source-changes">
                <Changes
                  before={data.previous.passages.map((p) => p.text).join('\n\n')}
                  after={source.passages.map((p) => p.text).join('\n\n')}
                />
              </article>
            </details>
          ) : (
            canEdit && (
              <p>
                The earlier wording could not be verified. Check the published page in Confluence.
              </p>
            )
          )}
          {data.activeSource && <LinkedTerms data={data} />}
          {canEdit && !data.activeSource && (
            <button
              type="button"
              className="tc-primary"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  const saved = await client.call('updatedPage', {
                    review,
                    digest: source.digest,
                    version: source.version,
                  })
                  client.navigate(reviewPath(saved.review))
                })
              }
            >
              Review updated page
            </button>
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
                if (selected.inquiry) {
                  showOther(false)
                  return
                }
                if (selected.kind === 'reply' || selected.kind === 'resolution') configure(true)
                else startSchedule(true)
              }}
            />
          )}
          {overview && !data.ai && (
            <ContractText
              source={source}
              expanded={
                mode === 'source' || (!data.ai && source.passages.length <= 3 && !hasResults)
              }
            />
          )}
          {overview && hasResults && !data.ai && (
            <button
              type="button"
              className="tc-primary"
              onClick={() =>
                client.navigate(
                  data.runs[0]
                    ? reviewPath(review, data.runs[0])
                    : reviewPath(review) + '/schedule',
                )
              }
            >
              View results
            </button>
          )}
          {canEdit &&
            !watch &&
            overview &&
            (data.jira || !data.plan) &&
            (!data.ai || mode || reading.page) && (
              <details className="manual-start" open={!reading.page?.reading?.terms.length}>
                <summary>Review other terms</summary>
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
              </details>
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
          {!data.jira &&
            !hasResults &&
            (!data.ai ||
              reading.page?.reading?.terms.some(
                (t) => t.kind === 'reply' || t.kind === 'resolution',
              )) && (
              <p>
                {client.local
                  ? 'Open Tzu in Atlassian to test service levels against Jira requests.'
                  : 'Connect Jira to test service levels against request history.'}
              </p>
            )}
          {ScopeForm && canEdit && data.jira && (setup || automatic || prior || rule) && (
            <ScopeForm
              data={data}
              term={automatic ? first : term}
              reading={reading.page}
              cancel={() => {
                dismiss(true)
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
    </div>
  )
}
