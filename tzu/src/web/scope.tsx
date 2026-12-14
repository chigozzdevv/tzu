import { useEffect, useRef, useState } from 'react'
import { monthAt } from '@/engine/clock'
import type { Output } from '@/shared/invoke'
import type { Configuration, Effective, Progress, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import type { Session } from '@/ui/types'
import type { Client } from '@/web/client'
import { RequestCheck } from '@/web/request-check'
import { Rules } from '@/web/rules'

const parseIds = (csv: string) => [...new Set(csv.split(/[\s,]+/).filter(Boolean))]
function lastMonth() {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7)
}
function position(key: string, update?: string) {
  try {
    if (update === '') sessionStorage.removeItem(key)
    else if (update) sessionStorage.setItem(key, update)
    return sessionStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function ScopeForm({
  data,
  client,
  prior,
  rule,
}: {
  data: ReviewData
  client: Client
  prior?: Session
  rule?: Effective
}) {
  const {
    source,
    review: { id: review },
  } = data
  const [edited, remember] = useState<Configuration>()
  const prev = edited ?? prior?.analysis.settings
  const key = 'tzu.cursor.' + review + (rule?.id ?? '')
  const [cursor, save] = useState(() => position(key))
  const [progress, setProgress] = useState<Progress>()
  const candidates = source.passages.filter((p) => p.state === 'candidate')
  const [passage, select] = useState(
    rule?.passage ??
      prev?.passage ??
      (candidates.length === 1 ? candidates[0]?.id : candidates.length === 0 ? 'manual' : '') ??
      '',
  )
  const [field, setField] = useState(prev?.scope.customerField ?? '')
  const [service, setService] = useState(prev?.scope.serviceField ?? 'requestType')
  const { busy, task, error } = useActivity()
  const stop = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  function selectRequest(item: Output<'probe'>) {
    const field = (name: string) => {
      const input = formRef.current?.elements.namedItem(name)
      if (!(input instanceof HTMLInputElement)) throw Error('Reopen this mapping to continue.')
      return input
    }
    const zone = field('zone').value.trim()
    let month: string
    try {
      month = monthAt(item.created, zone)
    } catch {
      throw Error('Set a valid customer time zone before selecting a request.')
    }
    field('project').value = item.key.split('-')[0] ?? ''
    field('single').value = item.key
    field('from').value = month
    field('through').value = month
  }
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  const clause = source.passages.find((p) => p.id === passage)
  const effective = prior?.decisions.filter((d) => d.status === 'active').at(-1)
  function reset() {
    const saved = progress?.settings
    if (saved) {
      remember(saved)
      select(saved.passage)
      setField(saved.scope.customerField)
      setService(saved.scope.serviceField)
    }
    save('')
    position(key, '')
    setProgress(undefined)
  }
  function collect(input?: Configuration) {
    stop.current = false
    task(async () => {
      let item = input
        ? await client.call('start', { review, settings: input })
        : await client.call('resume', { review, collection: cursor })
      for (;;) {
        setProgress(item)
        const next = item.snapshot ? '' : item.collection
        save(next)
        position(key, next)
        if (!next || stop.current) break
        item = await client.call('resume', { review, collection: next })
      }
    })
  }
  function submit(form: HTMLFormElement) {
    const values = new FormData(form)
    const val = (name: string) => String(values.get(name) ?? '').trim()
    const single = val('single').toUpperCase()
    const assumption = val('assumption')
    collect({
      passage,
      ...(rule ? { effective: rule.id } : {}),
      assumption,
      ...(single ? { single } : {}),
      scope: {
        project: val('project').toUpperCase(),
        customer: val('customer'),
        customerField: field.trim(),
        serviceField: service.trim(),
        from: val('from'),
        through: val('through'),
        zone: val('zone'),
        support: parseIds(val('support')),
        bots: parseIds(val('bots')),
      },
    })
  }
  if (progress?.snapshot && progress.settings)
    return (
      <Rules
        client={client}
        review={review}
        source={source}
        settings={progress.settings}
        snapshot={progress.snapshot}
        previous={
          data.rules?.find((r) => r.id === progress.settings?.effective)?.terms ??
          (effective ? prior?.results[effective.selected]?.terms : prior?.results[0]?.terms)
        }
        reset={reset}
      />
    )
  return (
    <section className="tc-card">
      <h2>
        {rule
          ? 'Refresh against effective terms'
          : prior
            ? 'Refresh from saved mapping'
            : 'Collect historical requests'}
      </h2>
      <p>Select the project, customer and support team for this review.</p>
      {(busy || cursor) && (
        <div className="tc-record">
          <p role="status">
            {progress
              ? progress.done + ' of ' + progress.total + ' requests checked.'
              : busy
                ? 'Checking access and reading requests…'
                : 'An unfinished import can be resumed for up to one hour.'}
          </p>
          {cursor && (
            <div className="tc-actions">
              {busy ? (
                <button
                  type="button"
                  onClick={() => {
                    stop.current = true
                  }}
                >
                  Pause after batch
                </button>
              ) : (
                <>
                  <button type="button" className="tc-primary" onClick={() => collect()}>
                    Resume import
                  </button>
                  <button type="button" onClick={reset}>
                    Start over
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {!rule && !cursor && !busy && (
        <RequestCheck review={review} client={client} choose={selectRequest} />
      )}
      <form
        ref={formRef}
        hidden={!!cursor}
        onSubmit={(e) => {
          e.preventDefault()
          submit(e.currentTarget)
        }}
      >
        <label>
          Confirmed source
          <select
            disabled={!!rule}
            value={passage}
            onChange={(e) => select(e.target.value)}
            required
          >
            <option value="">Select a passage or choose manual entry</option>
            {source.passages
              .filter((p) => p.state === 'candidate')
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.location} · {p.text.slice(0, 85)}
                </option>
              ))}
            <option value="manual">Manual scenario</option>
          </select>
        </label>
        {clause && <blockquote>{clause.text}</blockquote>}
        <div className="tc-fields">
          <label>
            Service project key
            <input name="project" placeholder="HELP" required defaultValue={prev?.scope.project} />
          </label>
          <label>
            Customer field
            <input
              value={field}
              onChange={(e) => setField(e.target.value)}
              placeholder="customfield_10001 or project"
              required
              pattern="project|customfield_[0-9]+"
            />
          </label>
          <label>
            {field === 'project' ? 'Customer name' : 'Customer value or option ID'}
            <input name="customer" required maxLength={100} defaultValue={prev?.scope.customer} />
          </label>
          <label>
            Service field
            <input
              value={service}
              onChange={(e) => setService(e.target.value)}
              required
              pattern="requestType|customfield_[0-9]+"
            />
          </label>
        </div>
        <small>
          Use “project” only for a project dedicated to one customer. “requestType” uses the JSM
          type ID and flags changes found in history. Use a single Jira custom field for the value
          at creation if types can change.
        </small>
        <div className="tc-fields">
          <label>
            Support account IDs
            <input
              name="support"
              required
              defaultValue={prev?.scope.support.join(', ')}
              placeholder="Comma separated"
            />
          </label>
          <label>
            Bot account IDs
            <input name="bots" defaultValue={prev?.scope.bots.join(', ')} placeholder="Optional" />
          </label>
        </div>
        <div className="tc-fields">
          <label>
            From
            <input
              type="month"
              name="from"
              required
              defaultValue={prev?.scope.from ?? lastMonth()}
            />
          </label>
          <label>
            Through
            <input
              type="month"
              name="through"
              required
              defaultValue={prev?.scope.through ?? lastMonth()}
            />
          </label>
          <label>
            Customer time zone
            <input
              name="zone"
              required
              defaultValue={prev?.scope.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
            />
          </label>
          <label>
            Single request preview
            <input name="single" placeholder="Optional · HELP-12" defaultValue={edited?.single} />
          </label>
        </div>
        <label>
          Assumptions and mapping evidence
          <textarea
            name="assumption"
            maxLength={1200}
            required
            placeholder="Explain how you verified the customer, service and support roster for this period."
            defaultValue={prev?.assumption}
          />
        </label>
        <div>
          <button type="submit" className="tc-primary" disabled={busy || !!cursor}>
            Preview matching requests
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
