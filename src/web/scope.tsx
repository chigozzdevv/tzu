import { useEffect, useRef, useState } from 'react'
import { monthAt } from '@/engine/clock'
import { shiftMonth } from '@/forecast/demand'
import type { Obligation, PageReading } from '@/shared/insights'
import type { Output } from '@/shared/invoke'
import type { Configuration, Effective, Progress, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import type { Client } from '@/ui/client'
import { Dialog } from '@/ui/overlay'
import type { Session } from '@/ui/types'
import { RequestCheck } from '@/web/request-check'
import { Rules } from '@/web/rules'
import { Team } from '@/web/team'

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
  term,
  reading,
  cancel,
  client,
  prior,
  recovered,
  forecast,
  rule,
}: {
  data: ReviewData
  term?: Obligation
  reading?: PageReading
  cancel: () => void
  client: Client
  forecast?: boolean
  prior?: Session
  recovered?: Configuration
  rule?: Effective
}) {
  const {
    source,
    review: { id: review },
  } = data
  const [dates, setDates] = useState('')
  const [checking, inspect] = useState(false)
  const [choosing, changePassage] = useState(false)
  const [edited, remember] = useState<Configuration>()
  const prev = edited ?? prior?.analysis.settings ?? recovered
  const asOf = forecast && !edited && prev ? monthAt(Date.now(), prev.scope.zone) : undefined
  const key = 'tzu.cursor.' + review + (rule?.id ?? '')
  const [cursor, save] = useState(() => position(key))
  const [progress, setProgress] = useState<Progress>()
  const candidates = source.passages.filter(
    (p) =>
      p.state === 'candidate' ||
      reading?.reading?.terms.some((t) => t.passage === p.id) ||
      prev?.passage === p.id,
  )
  const [context, match] = useState<Output<'match'>>()
  const [matching, check] = useState(false)
  const [passage, select] = useState(
    rule?.passage ??
      prev?.passage ??
      term?.passage ??
      (candidates.length === 1 ? candidates[0]?.id : candidates.length === 0 ? 'manual' : '') ??
      '',
  )
  const [project, chooseProject] = useState(prev?.scope.project ?? reading?.reading?.project ?? '')
  const [field, setField] = useState(prev?.scope.customerField ?? '')
  const [service, setService] = useState(prev?.scope.serviceField ?? 'requestType')
  const { busy, task, error } = useActivity()
  const stop = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  function refreshDates() {
    if (!formRef.current) return
    const form = new FormData(formRef.current)
    const from = String(form.get('from') || ''),
      through = String(form.get('through') || '')
    setDates(from === through ? from : from + ' – ' + through)
  }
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
    chooseProject(item.key.split('-')[0] ?? '')
    field('single').value = item.key
    field('single').closest('details')?.setAttribute('open', '')
    field('from').value = month
    field('through').value = month
    setDates(month)
  }
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  const clause = source.passages.find((p) => p.id === passage)
  const active = term?.passage === passage ? term : undefined
  const effective = prior?.decisions.filter((d) => d.status === 'active').at(-1)
  function reset() {
    const saved = progress?.settings
    if (saved) {
      remember(saved)
      select(saved.passage)
      chooseProject(saved.scope.project)
      setField(saved.scope.customerField)
      setService(saved.scope.serviceField)
    }
    match(undefined)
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
        if (item.snapshot && data.ai && item.settings?.passage !== 'manual' && !stop.current) {
          check(true)
          try {
            if (active?.question) match({ problem: active.question })
            else
              match(
                await client.call('match', {
                  review,
                  snapshot: item.snapshot.id,
                  ...(active && {
                    metric:
                      active.kind === 'resolution' ? ('resolution' as const) : ('reply' as const),
                  }),
                }),
              )
          } catch {
            match({ problem: 'Check the service deadlines manually.' })
          } finally {
            check(false)
          }
        }
        if (stop.current && item.snapshot) return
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
    const assumption =
      val('assumption') ||
      (field === 'project' ? 'Dedicated project. ' : 'Customer matched by its Jira field. ') +
        (service === 'requestType'
          ? 'Service by request type.'
          : 'Service by the selected Jira field.')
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
        term={active}
        context={context}
        snapshot={progress.snapshot}
        previous={
          data.rules?.find((r) => r.id === progress.settings?.effective)?.terms ??
          (effective ? prior?.results[effective.selected]?.terms : prior?.results[0]?.terms)
        }
        reset={reset}
      />
    )
  return (
    <section className="tc-card setup">
      <h2>{rule || prior || recovered ? 'Refresh results' : 'Choose Jira requests'}</h2>

      {(busy || cursor) && (
        <div className="tc-record">
          <p role="status">
            {matching
              ? 'Matching deadlines to Jira services…'
              : progress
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
      {!rule && !cursor && !busy && checking && (
        <Dialog title="Check a Jira request" close={() => inspect(false)}>
          <RequestCheck
            review={review}
            client={client}
            choose={(item) => {
              selectRequest(item)
              inspect(false)
            }}
          />
        </Dialog>
      )}
      <form
        ref={formRef}
        hidden={!!cursor || busy}
        onSubmit={(e) => {
          e.preventDefault()
          submit(e.currentTarget)
        }}
      >
        {(!clause || choosing) && (
          <label>
            Confirmed source
            <select
              disabled={!!rule}
              value={passage}
              onChange={(e) => select(e.target.value)}
              required
            >
              <option value="">Select a passage or choose manual entry</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.location} · {p.text.slice(0, 85)}
                </option>
              ))}
              <option value="manual">Manual scenario</option>
            </select>
          </label>
        )}
        {clause && (
          <div className="chosen-term">
            <p>{active?.quote ?? clause.text}</p>
            {!rule && !choosing && (
              <button type="button" className="tc-link" onClick={() => changePassage(true)}>
                Change
              </button>
            )}
          </div>
        )}
        {active?.question && <p>{active.question}</p>}
        <div className="tc-fields">
          <label>
            Service project key
            <input
              name="project"
              list="service-projects"
              placeholder="Project key"
              required
              value={project}
              onChange={(e) => chooseProject(e.target.value.toUpperCase())}
            />
            <datalist id="service-projects">
              {reading?.projects.map((project) => (
                <option key={project.key} value={project.key}>
                  {project.name}
                </option>
              ))}
            </datalist>
          </label>
          <label>
            Customer requests
            <select
              required
              aria-label="Customer scope"
              value={field === 'project' ? 'project' : field ? 'custom' : ''}
              onChange={(e) =>
                setField(e.target.value === 'custom' ? 'customfield_' : e.target.value)
              }
            >
              <option value="">Choose scope</option>
              <option value="project">Entire project</option>
              <option value="custom">Match a customer field</option>
            </select>
          </label>
          {field && field !== 'project' && (
            <label>
              Customer field
              <input
                value={field}
                onChange={(e) => setField(e.target.value || 'customfield_')}
                required
                pattern="customfield_[0-9]+"
              />
            </label>
          )}
          <label>
            {field === 'project' ? 'Customer name' : 'Customer value or option ID'}
            <input
              name="customer"
              required
              maxLength={100}
              defaultValue={prev?.scope.customer ?? reading?.reading?.customer}
            />
          </label>
        </div>
        <details className="adjust date-settings">
          <summary>
            Review period ·{' '}
            {dates ||
              (asOf
                ? shiftMonth(asOf, -6) + ' – ' + shiftMonth(asOf, -1)
                : prev?.scope.from
                  ? prev.scope.from +
                    (prev.scope.through !== prev.scope.from ? ' – ' + prev.scope.through : '')
                  : lastMonth())}
          </summary>
          <div className="tc-fields">
            <label>
              From
              <input
                type="month"
                onChange={refreshDates}
                name="from"
                required
                defaultValue={asOf ? shiftMonth(asOf, -6) : (prev?.scope.from ?? lastMonth())}
              />
            </label>
            <label>
              Through
              <input
                type="month"
                onChange={refreshDates}
                name="through"
                required
                defaultValue={asOf ? shiftMonth(asOf, -1) : (prev?.scope.through ?? lastMonth())}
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
          </div>
        </details>
        <Team
          key={project}
          review={review}
          project={project}
          client={client}
          initial={project === prev?.scope.project ? prev.scope.support : undefined}
          bots={project === prev?.scope.project ? prev.scope.bots : undefined}
        />
        <details className="adjust" open={!!edited?.single || !!active?.question}>
          <summary>Evidence settings</summary>
          {!rule && (
            <button type="button" className="tc-link" onClick={() => inspect(true)}>
              Check access to a service request
            </button>
          )}
          <div className="tc-fields">
            <label>
              Group requests by
              <select
                value={service === 'priority' || service === 'requestType' ? service : 'custom'}
                onChange={(e) => setService(e.target.value === 'custom' ? '' : e.target.value)}
              >
                <option value="requestType">Request type</option>
                <option value="priority">Priority at creation</option>
                <option value="custom">Custom field</option>
              </select>
            </label>
            {service !== 'priority' && service !== 'requestType' && (
              <label>
                Service field
                <input
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  required
                  pattern="customfield_[0-9]+"
                />
              </label>
            )}
            <label>
              Single request preview
              <input name="single" placeholder="Optional · HELP-12" defaultValue={edited?.single} />
            </label>
          </div>
          <label>
            Assumptions
            <textarea
              name="assumption"
              maxLength={1200}
              required={!!active?.question}
              placeholder={
                active?.question
                  ? 'Explain how this exception is handled.'
                  : 'Record any assumptions for this review.'
              }
              defaultValue={prev?.assumption}
            />
          </label>
        </details>
        <div className="actions">
          <button type="button" onClick={cancel} className="tc-link" disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="tc-primary" disabled={busy || !!cursor}>
            Preview matching requests
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
