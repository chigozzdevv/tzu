import { useEffect, useRef, useState } from 'react'
import { monthAt } from '@/engine/clock'
import { shiftMonth } from '@/forecast/demand'
import type { Output } from '@/shared/invoke'
import type { Configuration, Progress } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Dialog } from '@/ui/overlay'
import { customerMatch, customerMatches, JiraPicker, useOrganizations } from '@/web/jira-picker'
import { RequestCheck } from '@/web/request-check'
import { canRestoreDraft, confirmedProposal, sameScope } from '@/web/reuse'
import { type Draft, Rules } from '@/web/rules'
import { Team } from '@/web/team'
import type { ScopeProps } from '@/workspace/review'

const parseIds = (csv: string) => [...new Set(csv.split(/[\s,]+/).filter(Boolean))]
function defaultAssumption(field: string, service: string, resolutionOnly: boolean) {
  const group =
    service === 'priority'
      ? 'priority at creation'
      : service === 'requestType'
        ? 'request type'
        : 'a custom field'
  return [
    field === 'project' ? 'Entire project.' : 'Customer matched by Jira field.',
    'Grouped by ' + group + '.',
    resolutionOnly
      ? 'Measure from creation to recorded resolution in Jira.'
      : 'Use recorded Jira events.',
    'No additional exceptions applied.',
  ].join(' ')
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
}: ScopeProps) {
  const {
    source,
    review: { id: review },
  } = data
  const [dates, setDates] = useState<{ from: string; through: string }>()
  const [draft, setDraft] = useState<Draft>()
  const working = useRef<{
    draft: Draft
    settings: Configuration
    snapshot: NonNullable<Progress['snapshot']>
  }>()
  const [confirmed, setConfirmed] = useState<ReturnType<typeof confirmedProposal>>()
  const [checking, inspect] = useState(false)
  const [choosing, changePassage] = useState(false)
  const [edited, remember] = useState<Configuration>()
  const prev = edited ?? prior?.analysis.settings ?? recovered
  const linked = data.amendment?.scope
  const compatible =
    linked &&
    (!reading?.reading?.project || reading.reading.project === linked.project) &&
    (!reading?.reading?.customer || reading.reading.customer === linked.customer)
  const original =
    rule && rule.run === data.watch?.run ? data.activeScope : compatible ? linked : undefined
  const known = prev?.scope ?? original
  const [zone, setZone] = useState(known?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [asOf, setAsOf] = useState(() => monthAt(Date.now(), zone))
  const lastMonth = shiftMonth(asOf, -1)
  const history = forecast && !edited && prev
  const from = dates?.from ?? (history ? shiftMonth(asOf, -6) : (prev?.scope.from ?? lastMonth))
  const through = dates?.through ?? (history ? lastMonth : (prev?.scope.through ?? lastMonth))
  const key = 'tzu.cursor.' + review + (rule?.id ?? '')
  const [cursor, save] = useState(() => position(key))
  const [progress, setProgress] = useState<Progress>()
  const suggestions =
    reading?.reading?.terms.filter((t) => t.kind === 'reply' || t.kind === 'resolution') ?? []
  const candidates = source.passages.filter(
    (p) =>
      !p.blocked &&
      !p.withdrawn &&
      ((!data.ai && p.state === 'candidate') ||
        suggestions.some((t) => t.passage === p.id) ||
        prev?.passage === p.id),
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
  const [project, chooseProject] = useState(
    known?.project ??
      reading?.reading?.project ??
      (reading?.projects.length === 1 ? reading.projects[0]?.key : undefined) ??
      '',
  )
  const [discovered, setProjects] = useState<Output<'projects'>>([])
  const [findingProjects, setFindingProjects] = useState(
    !reading?.projects.length && !known?.project && !client.local,
  )
  const projects = reading?.projects.length ? reading.projects : discovered
  const picked = useRef(false)
  useEffect(() => {
    if (!findingProjects) return
    let live = true
    void client
      .call('projects', { review })
      .then((rows) => {
        if (!live) return
        setProjects(rows)
        if (rows.length === 1 && !picked.current)
          chooseProject((value) => value || rows[0]?.key || '')
      })
      .catch(() => {
        /* The project key can still be entered manually. */
      })
      .finally(() => {
        if (live) setFindingProjects(false)
      })
    return () => {
      live = false
    }
  }, [review, client, findingProjects])
  const [locating, locate] = useState(false)
  const checkedProjects = useRef(false)
  useEffect(() => {
    const customer = reading?.reading?.customer
    if (
      !reading?.automatic ||
      !customer ||
      project ||
      known ||
      picked.current ||
      checkedProjects.current ||
      projects.length < 2 ||
      projects.length > 8
    )
      return
    let live = true
    locate(true)
    async function find() {
      const matching: string[] = []
      for (let i = 0; i < projects.length; i += 3) {
        const group = projects.slice(i, i + 3)
        const results = await Promise.all(
          group.map((p) => client.call('organizations', { review, project: p.key })),
        )
        if (!live || results.some((d) => !d)) return
        for (const [n, directory] of results.entries()) {
          const key = group[n]?.key
          if (!key || !directory) return
          const matches = customerMatches(directory.organizations, customer)
          if (matches.length > 1) return
          if (matches.length === 1) matching.push(key)
        }
      }
      if (live && !picked.current && matching.length === 1) chooseProject(matching[0] ?? '')
    }
    void find()
      .catch(() => undefined)
      .finally(() => {
        if (!live) return
        checkedProjects.current = true
        locate(false)
      })
    return () => {
      live = false
    }
  }, [reading, project, known, projects, client, review])
  const projectChoices = projects.map(({ key, name }) => ({ id: key, name: name.trim() }))
  const selectedProject = projectChoices.find((p) => p.id === project)
  const savedProject = !!project && !projects.length && project === known?.project && !client.local
  const projectName = selectedProject?.name
  const [field, setField] = useState(
    known?.organization
      ? ''
      : (known?.customerField ??
          (reading?.reading?.projectScope && reading.reading.project === project ? 'project' : '')),
  )
  const [organization, setOrganization] = useState(known?.organization)
  const directory = useOrganizations(
    client,
    review,
    selectedProject || (savedProject && known?.customerField) ? project : '',
  )
  const organizations = directory?.organizations ?? []
  const selectedCustomer = field
    ? undefined
    : organization === undefined
      ? customerMatch(organizations, reading?.reading?.customer)
      : organizations.find((o) => o.id === organization)
  const customerField = selectedCustomer && directory ? directory.field : field
  const [customerChanged, markCustomer] = useState(false)
  function chooseCustomer(id: string, nextField = '') {
    markCustomer(true)
    setOrganization(id)
    setField(nextField)
  }
  const stale =
    !!organization &&
    !field &&
    directory !== undefined &&
    (!selectedCustomer ||
      (!customerChanged &&
        known?.project === project &&
        known.organization === organization &&
        (known.customerField !== customerField || known.customer !== selectedCustomer.name)))
  function changeProject(value: string) {
    if (value === project) return
    picked.current = true
    if (!value && savedProject) setFindingProjects(true)
    const single = formRef.current?.elements.namedItem('single')
    if (single instanceof HTMLInputElement) single.value = ''
    chooseProject(value)
    setOrganization(undefined)
    setField(reading?.reading?.projectScope && reading.reading.project === value ? 'project' : '')
    markCustomer(true)
  }
  const [service, setService] = useState(known?.serviceField ?? 'requestType')
  const [manualResolution, setManualResolution] = useState(!!prev?.resolutionOnly)
  const { busy, task, error } = useActivity()
  const stop = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  function changeZone(input: HTMLInputElement) {
    setZone(input.value)
    try {
      setAsOf(monthAt(Date.now(), input.value.trim()))
      input.setCustomValidity('')
    } catch {
      input.setCustomValidity('Enter a time zone such as Africa/Lagos or UTC.')
    }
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
    const selectedProject = item.key.split('-')[0] ?? ''
    changeProject(selectedProject)
    field('single').value = item.key
    field('single').closest('details')?.setAttribute('open', '')
    setDates({ from: month, through: month })
  }
  useEffect(
    () => () => {
      stop.current = true
    },
    [],
  )
  const clause = source.passages.find((p) => p.id === passage)
  const matches = suggestions.filter((t) => t.passage === passage)
  const active = term?.passage === passage ? term : matches.length === 1 ? matches[0] : undefined
  const effective = prior?.decisions.filter((d) => d.status === 'active').at(-1)
  const previous =
    rule?.terms ??
    (effective ? prior?.results[effective.selected]?.terms : prior?.results[0]?.terms) ??
    (compatible ? data.amendment?.terms : undefined)
  const previousScope = prior?.analysis.settings.scope ?? original
  const manual = passage === 'manual' && !previous
  const samePassage = prev?.passage === passage
  const priorResolution =
    samePassage &&
    !!prior?.analysis.scenarios.length &&
    prior.analysis.scenarios.every((t) => t.metric === 'resolution')
  const resolution = manual
    ? manualResolution
    : active
      ? active.kind === 'resolution'
      : (clause?.metric ?? rule?.terms.metric) === 'resolution' ||
        (samePassage && !!prev.resolutionOnly) ||
        priorResolution
  // A current first-reply benchmark also needs evidence, even for a resolution proposal.
  const resolutionOnly =
    resolution &&
    (!previous || previous.metric === 'resolution') &&
    !(samePassage && prior && !priorResolution)
  const automatic = defaultAssumption(customerField, service, resolutionOnly)
  const savedNote =
    prev &&
    !customerChanged &&
    zone === prev.scope.zone &&
    prev.passage === passage &&
    project === prev.scope.project &&
    prev.scope.customerField === customerField &&
    prev.scope.organization === selectedCustomer?.id &&
    prev.scope.serviceField === service &&
    prev.assumption !== defaultAssumption(customerField, service, !!prev.resolutionOnly)
      ? prev.assumption
      : ''
  function reset(next?: Draft) {
    working.current =
      next && progress?.settings && progress.snapshot
        ? { draft: next, settings: progress.settings, snapshot: progress.snapshot }
        : undefined
    setDraft(undefined)
    setConfirmed(undefined)
    const saved = progress?.settings
    if (saved) {
      remember(saved)
      markCustomer(false)
      select(saved.passage)
      chooseProject(saved.scope.project)
      setField(saved.scope.organization ? '' : saved.scope.customerField)
      setOrganization(saved.scope.organization)
      setService(saved.scope.serviceField)
      setDates({ from: saved.scope.from, through: saved.scope.through })
      setZone(saved.scope.zone)
      setManualResolution(!!saved.resolutionOnly)
    }
    match(undefined)
    save('')
    position(key, '')
    setProgress(undefined)
  }
  function collect(input?: Configuration, recheck?: Draft) {
    stop.current = false
    if (recheck && input && progress?.snapshot) {
      working.current = { draft: recheck, settings: input, snapshot: progress.snapshot }
      setDraft(recheck)
    }
    task(async () => {
      let item = input
        ? await client.call('start', { review, settings: input })
        : await client.call('resume', { review, collection: cursor })
      for (;;) {
        const selected = active?.passage === item.settings?.passage ? active : undefined
        const restored =
          working.current && canRestoreDraft(working.current, item)
            ? working.current.draft
            : undefined
        if (item.snapshot) {
          setDraft(restored)
          working.current = undefined
          match(undefined)
        }
        const reuse =
          selected || restored ? undefined : confirmedProposal(prior?.analysis, source, item)
        if (item.snapshot) setConfirmed(reuse)
        if (
          !reuse &&
          item.snapshot &&
          data.ai &&
          item.settings?.passage !== 'manual' &&
          !selected?.question &&
          !restored &&
          !stop.current
        ) {
          check(true)
          try {
            match(
              await client.call('match', {
                review,
                snapshot: item.snapshot.id,
                ...(item.settings?.resolutionOnly || selected?.kind === 'resolution'
                  ? { metric: 'resolution' as const }
                  : selected && { metric: 'reply' as const }),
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
    if (!project || !customerField || stale) return
    setDraft(undefined)
    const values = new FormData(form)
    const val = (name: string) => String(values.get(name) ?? '').trim()
    const single = val('single').toUpperCase()
    collect({
      passage,
      ...(resolutionOnly && { resolutionOnly: true }),
      ...(rule ? { effective: rule.id } : {}),
      assumption: val('assumption') || automatic,
      ...(single ? { single } : {}),
      scope: {
        project: project.trim().toUpperCase(),
        customer: selectedCustomer?.name ?? val('customer'),
        customerField: customerField.trim(),
        ...(selectedCustomer && { organization: selectedCustomer.id }),
        serviceField: service.trim(),
        from: val('from'),
        through: val('through'),
        zone: val('zone'),
        support: parseIds(val('support')),
        bots: parseIds(val('bots')),
      },
    })
  }
  const attempted = useRef(false)
  const investigate = !!(
    reading?.automatic &&
    term &&
    active === term &&
    !term.question &&
    !term.working &&
    term.minutes &&
    term.target !== undefined &&
    !known &&
    !prior &&
    !rule &&
    !recovered &&
    !data.runs.length &&
    !choosing &&
    !cursor &&
    !progress &&
    !busy &&
    !error &&
    !attempted.current
  )
  const waiting = locating || (investigate && !!project && directory === undefined && !field)
  useEffect(() => {
    if (
      !investigate ||
      waiting ||
      !resolutionOnly ||
      !selectedProject ||
      !customerField ||
      stale ||
      attempted.current ||
      picked.current ||
      customerChanged ||
      dates ||
      !clause ||
      !reading?.reading
    )
      return
    if (
      !selectedCustomer &&
      (!reading.reading.projectScope || field !== 'project' || project !== reading.reading.project)
    )
      return
    attempted.current = true
    collect({
      passage,
      resolutionOnly: true,
      assumption: automatic,
      scope: {
        project,
        customer:
          selectedCustomer?.name ?? reading.reading.customer ?? selectedProject.name.slice(0, 100),
        customerField,
        ...(selectedCustomer && { organization: selectedCustomer.id }),
        serviceField: service,
        from,
        through,
        zone,
        support: [],
        bots: [],
      },
    })
  })
  if (waiting) return <p role="status">Finding matching Jira requests…</p>
  if (progress?.snapshot && progress.settings && !busy)
    return (
      <Rules
        client={client}
        assisted={data.ai}
        automatic={!!reading?.automatic && !!term && !edited && !prev && !prior && !rule && !known}
        review={review}
        source={source}
        settings={progress.settings}
        term={active?.passage === progress.settings.passage ? active : undefined}
        context={context}
        confirmed={confirmed}
        collectionError={error}
        snapshot={progress.snapshot}
        draft={draft}
        checkReplies={(next, form) => {
          const saved = progress.settings
          if (!saved) return
          const values = new FormData(form)
          const { resolutionOnly: _, ...input } = saved
          const scope = saved.scope
          collect(
            {
              ...input,
              assumption:
                saved.assumption ===
                defaultAssumption(scope.customerField, scope.serviceField, true)
                  ? defaultAssumption(scope.customerField, scope.serviceField, false)
                  : saved.assumption,
              scope: {
                ...scope,
                support: parseIds(String(values.get('support') ?? '')),
                bots: parseIds(String(values.get('bots') ?? '')),
              },
            },
            next,
          )
        }}
        previous={
          data.rules?.find((r) => r.id === progress.settings?.effective)?.terms ??
          (previousScope && sameScope(previousScope, progress.settings.scope)
            ? previous
            : undefined)
        }
        reset={reset}
      />
    )
  return (
    <section className="tc-card setup">
      <h2>
        {rule || prior || recovered
          ? 'Refresh results'
          : reading?.automatic && term
            ? busy
              ? 'Checking Jira requests'
              : !project
                ? 'Choose a Jira project'
                : !customerField
                  ? 'Which requests are covered?'
                  : !resolutionOnly
                    ? 'Who counts as support?'
                    : 'Review evidence'
            : 'Choose Jira requests'}
      </h2>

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
                  <button type="button" onClick={() => reset()}>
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
            initial={
              (formRef.current?.elements.namedItem('single') as HTMLInputElement | null)?.value ||
              (prev?.scope.project === project && prev.single) ||
              project
            }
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
        {findingProjects && !project ? (
          <p role="status">Finding Jira projects…</p>
        ) : savedProject || (projects.length && (!project || selectedProject)) ? (
          <JiraPicker
            title="Jira project"
            project
            choices={projectChoices}
            selected={savedProject ? { id: project, name: project } : selectedProject}
            choose={changeProject}
          />
        ) : (
          <label>
            Service project key
            <input
              name="project"
              placeholder="Project key"
              required
              value={project}
              onChange={(e) => changeProject(e.target.value.toUpperCase())}
            />
          </label>
        )}
        {project &&
          (directory === undefined && !field ? (
            <p role="status">Finding customers in Jira…</p>
          ) : !field && (organizations.length > 0 || stale) ? (
            <div className="jira-customers">
              {stale && (
                <p role="alert">
                  The saved organization changed or is unavailable. Check your Jira access or choose
                  the customer again.
                </p>
              )}
              {organizations.length > 0 && (
                <JiraPicker
                  key={project}
                  title="Customer"
                  choices={organizations}
                  selected={stale ? undefined : selectedCustomer}
                  choose={chooseCustomer}
                />
              )}
              {(!selectedCustomer || stale) && (
                <div className="tc-actions">
                  <button
                    type="button"
                    className="tc-link"
                    onClick={() => chooseCustomer('', 'project')}
                  >
                    Entire project
                  </button>
                  <button
                    type="button"
                    className="tc-link"
                    onClick={() => chooseCustomer('', 'customfield_')}
                  >
                    Match a customer field
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="tc-fields">
              <label>
                Customer requests
                <select
                  required
                  aria-label="Customer scope"
                  value={field === 'project' ? 'project' : field ? 'custom' : ''}
                  onChange={(e) =>
                    chooseCustomer(
                      '',
                      e.target.value === 'custom' ? 'customfield_' : e.target.value,
                    )
                  }
                >
                  <option value="">
                    {organizations.length ? 'Jira organization' : 'Choose scope'}
                  </option>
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
              {field && (
                <label>
                  {field === 'project' ? 'Customer name' : 'Customer value or option ID'}
                  <input
                    name="customer"
                    onChange={(e) => markCustomer(e.target.value.trim() !== prev?.scope.customer)}
                    required
                    maxLength={100}
                    key={field + ':' + project}
                    defaultValue={
                      (known?.project === project && known.customerField === field
                        ? known.customer
                        : undefined) ??
                      reading?.reading?.customer ??
                      (field === 'project' && projectName && projectName.length <= 100
                        ? projectName
                        : '')
                    }
                  />
                </label>
              )}
            </div>
          ))}
        <details
          className="adjust date-settings"
          onInvalid={(event) => {
            event.currentTarget.open = true
          }}
        >
          <summary>
            Review period · {from === through ? from : from + ' – ' + through} · {zone}
          </summary>
          <div className="tc-fields">
            <label>
              From
              <input
                type="month"
                onChange={(e) => setDates({ from: e.target.value, through })}
                name="from"
                required
                value={from}
              />
            </label>
            <label>
              Through
              <input
                type="month"
                onChange={(e) => setDates({ from, through: e.target.value })}
                name="through"
                required
                value={through}
              />
            </label>
            <label>
              Customer time zone
              <input name="zone" required value={zone} onChange={(e) => changeZone(e.target)} />
            </label>
          </div>
        </details>
        {manual && (
          <label>
            Measure
            <select
              value={manualResolution ? 'resolution' : 'reply'}
              onChange={(e) => setManualResolution(e.target.value === 'resolution')}
            >
              <option value="reply">First public reply</option>
              <option value="resolution">Jira resolution</option>
            </select>
          </label>
        )}
        {passage && !!project && !resolutionOnly && (
          <Team
            key={project}
            review={review}
            project={project}
            discover={!!projectName}
            client={client}
            initial={project === known?.project ? known.support : undefined}
            bots={project === known?.project ? known.bots : undefined}
          />
        )}
        <details className="adjust" open={!!edited?.single}>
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
              key={JSON.stringify([
                passage,
                project,
                customerField,
                selectedCustomer?.id,
                service,
                savedNote,
              ])}
              name="assumption"
              maxLength={1200}
              placeholder={automatic}
              defaultValue={savedNote}
            />
          </label>
        </details>
        <div className="actions">
          <button type="button" onClick={cancel} className="tc-link" disabled={busy}>
            Cancel
          </button>
          <button
            type="submit"
            className="tc-primary"
            disabled={busy || !!cursor || !project || !customerField || stale}
          >
            Preview matching requests
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
