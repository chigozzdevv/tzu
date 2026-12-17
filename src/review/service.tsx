import { ArrowRight, ListPlus, MessageSquareText } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { evaluateMonths } from '@/engine/evaluation'
import { changeLimit } from '@/engine/optimize'
import { fits, restoreCoverage, scenariosFor, suggest } from '@/engine/options'
import { replay } from '@/engine/replay'
import type { Run, Terms } from '@/engine/types'
import { allocationFor } from '@/forecast/allocation'
import { buildModel, forecastSection } from '@/reports/model'
import { useBrief } from '@/review/assistant'
import { Decision, type Selection } from '@/review/decision'
import { costPlan } from '@/review/estimates'
import { Evidence, type Group } from '@/review/evidence'
import { ForecastPanel } from '@/review/forecast'
import { Impact, type Inspect } from '@/review/impact'
import { Offer } from '@/review/offer'
import { ReviewQuery } from '@/review/query'
import { ReportPanel, useReportDraft } from '@/review/report'
import { ReviewNote } from '@/review/review-note'
import {
  count,
  margin,
  monthlyLines,
  recommendation,
  selectedMonth,
  time,
  visibleRuns,
  volume,
} from '@/review/summary'
import { Tabs, useTabs } from '@/review/tabs'
import { useCapacity } from '@/review/use-capacity'
import { useForecast } from '@/review/use-forecast'
import { poolMembers } from '@/shared/portfolio'
import type { Report, ReportSettings, ReviewData } from '@/shared/review'
import { documentFigures } from '@/shared/staffing'
import { useActivity } from '@/ui/activity'
import { actionsFor, collectResult, reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { period, periodRange, requestCount, serviceName, wording } from '@/ui/format'
import type { Session } from '@/ui/types'

function suggestion(initial: Session) {
  const { snapshot, scenarios } = initial.analysis
  const { baseline, proposal } = scenariosFor(scenarios)
  const restored = restoreCoverage(proposal, baseline)
  const best = suggest(snapshot, restored)
  return {
    ...(best ?? (restored !== proposal && fits(snapshot, restored) ? restored : proposal)),
    label: 'Counteroffer',
  }
}
function options(initial: Session, archived: boolean) {
  const { baseline, proposal, offer } = scenariosFor(initial.analysis.scenarios)
  const proposed =
    offer ?? (archived ? { ...proposal, label: 'Counteroffer' } : suggestion(initial))
  return [...(baseline ? [baseline] : []), proposal, proposed]
}
function useArchived(until?: number) {
  const [archived, setArchived] = useState(!!until && until <= Date.now())
  useEffect(() => {
    if (!until) return
    const remaining = until - Date.now()
    setArchived(remaining <= 0)
    if (remaining > 0) {
      const timer = window.setTimeout(() => setArchived(true), remaining)
      return () => window.clearTimeout(timer)
    }
  }, [until])
  return archived
}
export function Service({
  data,
  initial,
  report,
  collect,
}: {
  data: ReviewData
  initial: Session
  report?: string
  collect?: (session: Session) => void
}) {
  const { client, reload, items, saved: savePath, tabs: visited } = useDesk()
  const { snapshot, settings, review } = initial.analysis
  const { source, canEdit } = data
  const [session, store] = useState(initial)
  const archived = useArchived(session.editableUntil)
  const [terms, edit] = useState(() => options(initial, archived))
  const [dirty, mark] = useState(false)
  const resetOffer = useMemo(
    () => (dirty && !archived ? suggestion(initial) : undefined),
    [initial, dirty, archived],
  )
  const tabs = useTabs(report ? 'Report' : undefined)
  const { tab } = tabs
  const editor = useReportDraft()
  function go(target: typeof tab) {
    if (tab === 'Report' && target !== tab) editor.change(editor.settings)
    if (report && target !== 'Report') {
      const destination = reviewPath(review, initial.analysis.id)
      visited.set(destination, target)
      client.navigate(destination)
      return
    }
    tabs.go(target)
  }
  const { task, error, busy } = useActivity()
  const runs = useMemo(
    () =>
      terms.map((t, i) => {
        const label =
          i === terms.length - 1 ? 'Counteroffer' : i === terms.length - 2 ? 'Proposal' : 'Current'
        const saved = initial.analysis.scenarios[i] === t ? initial.results[i] : undefined
        const next = { ...t, label }
        return saved ? { ...saved, terms: next } : replay(snapshot, next)
      }),
    [initial, snapshot, terms],
  )
  const index = runs.length - 2
  const proposal = runs[index] as Run
  const offer = runs[index + 1] as Run
  const baseline = index ? runs[0]?.terms : undefined
  const noOffer = visibleRuns(runs).length !== runs.length
  const manual = settings.passage === 'manual'
  const { brief, status } = useBrief(
    client,
    review,
    session.analysis.id,
    (!!data.ai || !!(client.local && session.brief)) &&
      !!snapshot.tickets.length &&
      !dirty &&
      !report,
    session.brief,
  )
  const [month, select] = useState(() => recommendation(snapshot, proposal, baseline).month)
  const performance = useMemo(
    () => recommendation(snapshot, proposal, baseline, month),
    [snapshot, proposal, baseline, month],
  )
  const active = items.find((r) => r.id === review)?.watch ?? data.watch
  const watch = active?.run === session.analysis.id ? active : undefined
  const locked = !canEdit || !!watch || archived
  const forecast = useForecast(
    client,
    session,
    noOffer ? undefined : offer.terms,
    !locked && !report && !client.local,
  )
  const estimates = useMemo(
    () =>
      costPlan(
        runs,
        {
          connection:
            canEdit && !locked && !client.local ? { review, zone: snapshot.zone } : undefined,
          document:
            !locked && !settings.single && !manual
              ? documentFigures(source.passages)
              : { values: {}, conflicts: [] },
          jira: !locked && !manual ? session.staffing : undefined,
          forecast: forecast.result,
          forecasting: forecast.pending,
          savedOffer: scenariosFor(session.analysis.scenarios).offer,
        },
        canEdit ? poolMembers(items, review) : [],
        !!settings.effective,
        locked,
      ),
    [
      runs,
      session,
      items,
      review,
      settings,
      manual,
      locked,
      source,
      canEdit,
      forecast.result,
      forecast.pending,
      client.local,
      snapshot.zone,
    ],
  )
  const costs = useCapacity(client, review, estimates, !!data.grants && canEdit && !client.local)
  const panel = (
    <ForecastPanel
      state={forecast}
      session={session}
      costs={costs}
      collect={collect && !dirty && !active ? () => collect(session) : undefined}
    />
  )
  const capacity = costs.capacities[index]
  const future = costs.basis.sources.proposal === 'Forecast' ? forecast.result : undefined
  const lead = costs.teamIssue
    ? { month: performance.month, title: 'Verify shared capacity', detail: costs.teamIssue }
    : capacity && capacity.remaining < 0
      ? {
          month: performance.month,
          title: 'Hold off on signing',
          detail:
            (future
              ? 'The proposed shift exceeds available capacity by ' +
                Number((-capacity.remaining).toFixed(2)) +
                ' hours in ' +
                period(future.demand.month) +
                '.'
              : (proposal.terms.staffing?.pool ?? costs.basis.values.pool ?? 'The team') +
                ' would need ' +
                Number((-capacity.remaining).toFixed(2)) +
                ' more hours per month to cover the proposal' +
                (capacity.committed ? ' alongside existing agreements.' : '.')) +
            (performance.title.startsWith('The proposal meets') ? '' : ' ' + performance.detail),
        }
      : performance

  const [asking, ask] = useState(false)
  const [focus, pick] = useState<{
    visit: number
    index: number
    group?: Group
    service?: string
    ticket?: string
  }>({ index, visit: 0 })
  const inspect: Inspect = (index, group, service) => {
    pick((prev) => ({ index, group, service, visit: prev.visit + 1 }))
    go('Evidence')
  }
  const evidence = runs[focus.index] ?? proposal
  const recorded = dirty ? undefined : session.decisions.at(-1)
  const initialChoice: Selection | undefined = recorded
    ? {
        choice:
          recorded.status === 'active'
            ? recorded.selected === index + 1
              ? 'revise'
              : 'approve'
            : recorded.status,
        reason: recorded.reason,
        notify: !!recorded.notify,
      }
    : watch
      ? {
          choice: watch.terms?.label === 'Counteroffer' ? 'revise' : 'approve',
          reason: '',
          notify: watch.policy.enabled,
        }
      : undefined
  const original =
    source.passages.find((p) => p.id === settings.passage)?.text ??
    (source.digest === 'example' ? source.passages[0]?.text : undefined) ??
    wording(proposal.terms, snapshot)
  function update(next: Terms[]) {
    edit(next)
    mark(true)
  }
  async function persist() {
    if (dirty && archived) throw Error('Refresh results before saving edits.')
    if (locked) return session
    const scenarios = noOffer ? terms.slice(0, -1) : terms
    if (!dirty && session.results.length === scenarios.length) return session
    const saved = await client.call('save', { review, snapshot: snapshot.id, scenarios })
    const next = await collectResult(client, review, saved.id)
    store(next)
    savePath(reviewPath(review, saved.id))
    mark(false)
    reload()
    return next
  }
  async function record(input: Selection) {
    if (input.choice === 'approve') {
      if (costs.teamIssue) throw Error(costs.teamIssue)
      if (capacity && capacity.remaining < 0)
        throw Error('Resolve the shared staffing shortfall before approval.')
    }
    const state = await persist()
    const item = await client.call('decide', {
      review,
      run: state.analysis.id,
      revision: state.decisions.at(-1)?.revision ?? 0,
      selected: input.choice === 'revise' ? index + 1 : index,
      status: input.choice,
      reason: input.reason,
      notify: input.notify,
    })
    store({ ...state, decisions: [...state.decisions, item] })
    reload()
  }
  function describe(choice: Selection['choice']) {
    if (choice === 'defer') return 'No terms will be activated.'
    const r = choice === 'revise' ? offer : proposal
    const assessment = evaluateMonths(r.monthly)
    const m = assessment.gap ?? assessment.failed ?? selectedMonth(r, month)
    const clocks =
      r.terms.limits.every((l) => l.minutes === r.terms.limits[0]?.minutes) &&
      r.terms.limits.length > 2
        ? time(r.terms.limits[0]?.minutes) + ' across ' + r.terms.limits.length + ' request types'
        : r.terms.limits
            .map(
              (l) =>
                serviceName(l.service, snapshot) +
                (l.minutes ? ' in ' + time(l.minutes) : ' excluded'),
            )
            .join(', ')
    return (
      clocks +
      '. ' +
      (r.monthly.length > 1 ? period(m.month) + ' · ' : '') +
      (m.met + m.missed ? count(m) + ' requests on time. ' : '') +
      margin(m, r.terms.target)
    )
  }
  function summary(options: ReportSettings) {
    const sections = [
      {
        heading: 'Decision',
        lines: [
          initialChoice ? describe(initialChoice.choice) : 'Pending',
          ...(initialChoice?.reason ? [initialChoice.reason] : []),
        ],
      },
      { heading: 'Coverage', lines: [lead.detail || lead.title] },
      ...(!noOffer ? [{ heading: 'Counteroffer', lines: [wording(offer.terms, snapshot)] }] : []),
    ]
    if (forecast.result && options.audience !== 'Negotiation')
      sections.push(forecastSection(forecast.result))
    if (options.audience === 'Negotiation')
      sections.splice(0, 2, { heading: 'Proposed wording', lines: [original] })
    if (manual)
      sections.unshift({
        heading: 'Manual scenario',
        lines: ['The reviewer supplied the deadlines.'],
      })
    if (options.audience === 'Operations')
      sections.push({
        heading: 'Evidence',
        lines: [settings.assumption, snapshot.zone, ...snapshot.gaps],
      })
    const visible = visibleRuns(runs)
    const breakdown = visible.some(({ monthly }) =>
      monthly.some((m) => m.excluded || m.unknown || m.scope || m.pending || !volume(m)),
    )
    if (snapshot.from !== snapshot.through || breakdown)
      sections.push({ heading: 'Monthly results', lines: monthlyLines(visible) })
    return {
      title: source.title,
      insight:
        options.audience === 'Negotiation'
          ? undefined
          : options.audience === 'Executive'
            ? brief?.executive
            : brief?.operations,
      context: period(month) + ' · ' + requestCount(volume(selectedMonth(proposal, month))),
      warning: '',
      sections,
    }
  }
  const actions = actionsFor(client, session, data.installation)
  function documentFor(data: import('@/shared/invoke').Ready, item: Report) {
    if (data.published?.id === item.id) return data.published.model
    if (item.modelVersion) throw Error('Reopen this report to check its saved revision.')
    return buildModel(data, item)
  }
  async function savedModel(item: Report) {
    return documentFor(await actions.export(session, item), item)
  }
  async function exportDraft(options: ReportSettings) {
    const current = client.local
      ? session
      : await client.call('result', { review, run: session.analysis.id })
    if (!current || current.analysis.snapshot.id !== snapshot.id)
      throw Error('Reopen the review before exporting.')
    const visible = visibleRuns(runs)
    const maySeePrices = canEdit || current.results.some((r) => r.terms.staffing)
    if (!maySeePrices && visible.some((r) => r.terms.staffing))
      throw Error('Reopen this review to refresh cost access.')
    if (!canEdit && recorded && !current.decisions.some((d) => d.revision === recorded.revision))
      throw Error('Reopen the review to refresh decision access.')
    const preview = summary(options)
    const exportData = buildModel(
      { ...current, results: visible },
      {
        id: '',
        run: session.analysis.id,
        settings: options,
        created: Date.now(),
        revision: 0,
        ...(preview.insight ? { insight: preview.insight } : {}),
      },
    )
    return {
      ...exportData,
      title: source.title,
      context: preview.context,
      sections: [
        ...preview.sections.filter(
          (s) =>
            ['Decision', 'Coverage', 'Proposed wording'].includes(s.heading) ||
            s.heading.endsWith(' forecast'),
        ),
        ...exportData.sections,
      ],
    }
  }
  const protectedReport =
    !dirty && report && initial.analysis.id === session.analysis.id
      ? session.reports.find((r) => r.id === report)
      : undefined
  const periodLabel = periodRange(snapshot.from, snapshot.through)
  return (
    <Tabs
      {...tabs}
      tools={
        <>
          {!client.local && (
            <button type="button" onClick={() => ask(true)}>
              <MessageSquareText />
              Ask about this review
            </button>
          )}
          {tab === 'Report' &&
            !report &&
            canEdit &&
            snapshot.tickets.length > 0 &&
            !editor.settings.evidence && (
              <button
                type="button"
                disabled={editor.activity.busy}
                onClick={() => editor.change({ ...editor.settings, evidence: true })}
              >
                <ListPlus />
                Include Jira requests
              </button>
            )}
        </>
      }
      refresh={
        collect && (!dirty || archived) && !active && canEdit ? () => collect(session) : undefined
      }
      go={go}
      data={data}
      active={!!watch}
      subtitle={requestCount(snapshot.tickets.length) + ' · ' + periodLabel}
    >
      {asking && (
        <ReviewQuery
          session={session}
          original={original}
          proposal={proposal}
          locked={locked}
          go={go}
          test={(next) => update([...terms.slice(0, -1), next])}
          close={() => ask(false)}
          inspect={(row, group, ticket) => {
            select(row.month)
            pick((prev) => ({ index, group, ticket, visit: prev.visit + 1 }))
            go('Evidence')
          }}
        />
      )}
      {archived && canEdit && !active && !report && (
        <small>
          This result is read-only. Choose Refresh results in More actions to edit with fresh Jira
          evidence.
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      {tab === 'Impact' && (
        <Impact
          forecast={panel}
          testStaffing={
            forecast.canTest && !forecast.editing ? () => forecast.edit(true) : undefined
          }
          snapshot={snapshot}
          runs={runs}
          lead={lead}
          manual={manual}
          insight={
            <ReviewNote text={brief?.impact} status={status}>
              {brief && (!locked || brief.month !== month) && (
                <button
                  type="button"
                  className="tc-link"
                  onClick={() => {
                    select(brief.month)
                    inspect(index, brief.focus)
                  }}
                >
                  {brief.month === month
                    ? 'View evidence'
                    : 'View ' + period(brief.month) + ' evidence'}
                </button>
              )}
            </ReviewNote>
          }
          month={month}
          select={select}
          costs={costs}
          inspect={inspect}
          update={(values) =>
            update(values.map((value, i) => ({ ...value, label: terms[i]?.label ?? value.label })))
          }
          edit={() => go('Counteroffer')}
        />
      )}
      {tab === 'Evidence' && (
        <>
          {focus.index === index && (!brief || brief.month === month) && (
            <ReviewNote text={brief?.evidence} status={status} />
          )}
          <Evidence
            key={JSON.stringify([month, focus])}
            visit={focus.visit}
            ticketKey={focus.ticket}
            run={evidence}
            verify={
              !locked && !dirty && !client.local ? { review, run: session.analysis.id } : undefined
            }
            snapshot={snapshot}
            initial={focus.group}
            service={focus.service}
            month={month}
            context={[
              focus.index === index ? '' : evidence.terms.label,
              proposal.monthly.length > 1 ? period(month) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          />
          <div className="actions">
            <button type="button" className="tc-primary" onClick={() => go('Counteroffer')}>
              {locked ? 'View' : 'Edit'} counteroffer
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
      {tab === 'Counteroffer' && (
        <>
          <ReviewNote text={brief?.negotiation} status={status}>
            {brief?.alternative && !locked && (
              <button
                className="tc-link"
                type="button"
                onClick={() => {
                  const a = brief.alternative
                  if (a)
                    update([
                      ...terms.slice(0, -1),
                      {
                        ...changeLimit(
                          restoreCoverage(proposal.terms, baseline),
                          a.service,
                          a.minutes,
                        ),
                        label: 'Counteroffer',
                      },
                    ])
                }}
              >
                Test {time(brief.alternative.minutes)} for{' '}
                {serviceName(brief.alternative.service, snapshot)}
              </button>
            )}
          </ReviewNote>
          <Offer
            forecast={forecast.plan ? panel : null}
            key={month}
            runs={runs}
            month={month}
            snapshot={snapshot}
            original={original}
            inspect={inspect}
            suggestion={resetOffer}
            locked={locked}
            busy={busy}
            update={(value) => update([...terms.slice(0, -1), value])}
            commit={() =>
              task(async () => {
                if (!locked) await persist()
                go('Decision')
              })
            }
          />
        </>
      )}
      {tab === 'Decision' && (
        <Decision
          version={JSON.stringify([session.analysis.id, recorded?.revision, terms])}
          zone={snapshot.zone}
          amendment={data.link?.kind === 'amendment'}
          slot={allocationFor(
            snapshot.zone,
            recorded && session.analysis.scenarios[recorded.selected]?.staffing?.pool
              ? session.analysis.scenarios[recorded.selected]?.staffing?.hours
              : undefined,
            forecast.plan,
            forecast.result,
            recorded?.selected,
          )}
          canFollow={!!forecast.input && !('problem' in forecast.input)}
          noOffer={noOffer}
          review={review}
          initial={initialChoice}
          watch={watch}
          editable={canEdit}
          archived={archived}
          retention={
            session.editableUntil && session.analysis.source.expires
              ? {
                  until: Math.max(session.expires, session.analysis.source.expires),
                  editableUntil: session.editableUntil,
                }
              : undefined
          }
          description={describe}
          provisional={(choice) =>
            evaluateMonths((choice === 'approve' ? proposal : offer).monthly).unresolved ||
            !!session.staffing?.changed
          }
          record={record}
          activate={async (enrollment, follow) => {
            if (!recorded) throw Error('Record a decision first.')
            if (costs.teamIssue) throw Error(costs.teamIssue)
            const selected = costs.capacities[recorded.selected]
            if (selected && selected.remaining < 0)
              throw Error('Resolve the shared staffing shortfall before activation.')
            if (
              selected &&
              !session.analysis.scenarios[recorded.selected]?.staffing &&
              costs.complete
            )
              throw Error('Apply the staffing estimate in Impact before committing these hours.')
            await client.call('decide', {
              review,
              run: session.analysis.id,
              revision: recorded.revision,
              selected: recorded.selected,
              reason: recorded.reason,
              status: 'active',
              enrollment,
              ...(follow && { follow: forecast.result ? { id: forecast.id } : {} }),
            })
          }}
          report={() => go('Report')}
          back={() => go('Counteroffer')}
        />
      )}
      {tab === 'Report' &&
        (protectedReport || !report || dirty || session.analysis.id !== initial.analysis.id ? (
          <ReportPanel
            editor={editor}
            active={!!watch}
            status={status}
            snapshot={snapshot}
            initial={protectedReport}
            draft={exportDraft}
            build={(options, saved) => (saved ? documentFor(session, saved) : summary(options))}
            runs={runs}
            month={month}
            save={
              canEdit
                ? async (options, operation) => {
                    const state = await persist()
                    const item = await actions.report(
                      state,
                      options,
                      operation,
                      forecast.result ? forecast.id : undefined,
                    )
                    if (item.run !== state.analysis.id)
                      throw Error('Reopen the review to see the saved report.')
                    store({
                      ...state,
                      reports: [...state.reports.filter((r) => r.id !== item.id), item],
                    })
                    return item
                  }
                : undefined
            }
            open={savedModel}
            share={async (item) => actions.copy(item.run, item.id)}
          />
        ) : (
          <p role="alert">This report has expired or is private to its owner.</p>
        ))}
    </Tabs>
  )
}
