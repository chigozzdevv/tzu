import { ArrowRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { availableHours, restoreCoverage, scenariosFor, suggest } from '@/engine/options'
import { replay } from '@/engine/replay'
import type { Run, Terms } from '@/engine/types'
import { buildModel } from '@/reports/model'
import { Decision, type Selection } from '@/review/decision'
import { Evidence, type Group } from '@/review/evidence'
import { Impact, type Inspect } from '@/review/impact'
import { Offer } from '@/review/offer'
import { ReportView } from '@/review/report'
import { count, margin, recommendation, selectedMonth, time } from '@/review/summary'
import { Tabs, useTabs } from '@/review/tabs'
import { poolMembers } from '@/shared/portfolio'
import type { Report, ReportSettings, ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { actionsFor, collectResult, reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { goal, period, requestCount, serviceName, wording } from '@/ui/format'
import type { Session } from '@/ui/types'

function options(initial: Session) {
  const { snapshot, scenarios } = initial.analysis
  const { baseline, proposal, offer: recorded } = scenariosFor(scenarios)
  const restored = restoreCoverage(proposal, baseline)
  const best = suggest(snapshot, restored)
  const suggested = { ...(best ?? restored), label: 'Counteroffer' }
  const offer = recorded ?? suggested
  return { suggested, values: [...(baseline ? [baseline] : []), proposal, offer] }
}
export function Service({
  data,
  initial,
  report,
}: {
  data: ReviewData
  initial: Session
  report?: string
}) {
  const { client, reload, items, saved: savePath } = useDesk()
  const { snapshot, settings, review } = initial.analysis
  const { source, canEdit } = data
  const starting = useMemo(() => options(initial), [initial])
  const [session, store] = useState(initial)
  const [terms, edit] = useState(starting.values)
  const [dirty, mark] = useState(false)
  const tabs = useTabs(report ? 'Report' : undefined)
  const { go, tab } = tabs
  const { task, error, busy } = useActivity()
  const runs = useMemo(
    () =>
      terms.map((t, i) =>
        replay(snapshot, {
          ...t,
          label:
            i === terms.length - 1
              ? 'Counteroffer'
              : i === terms.length - 2
                ? 'Proposal'
                : 'Current',
        }),
      ),
    [snapshot, terms],
  )
  const index = runs.length - 2
  const proposal = runs[index] as Run
  const offer = runs[index + 1] as Run
  const baseline = index ? runs[0]?.terms : undefined
  const performance = useMemo(
    () => recommendation(snapshot, proposal, baseline),
    [snapshot, proposal, baseline],
  )
  const staff = proposal.terms.staffing
  const capacity = staff && availableHours(staff, poolMembers(items, review))
  const lead =
    capacity && capacity.remaining < 0
      ? {
          month: performance.month,
          title: 'Hold off on signing',
          detail:
            staff?.pool +
            ' would need ' +
            Number((-capacity.remaining).toFixed(2)) +
            ' more hours per month to cover the proposal' +
            (capacity.committed ? ' alongside existing agreements.' : '.') +
            (performance.title.startsWith('The proposal meets') ? '' : ' ' + performance.detail),
        }
      : performance
  const [month, select] = useState(lead.month)
  const [focus, pick] = useState<{ index: number; group?: Group; service?: string }>({ index })
  const inspect: Inspect = (index, group, service) => {
    pick({ index, group, service })
    go('Evidence')
  }
  const evidence = runs[focus.index] ?? proposal
  const active = items.find((r) => r.id === review)?.watch ?? data.watch
  const watch = active?.run === session.analysis.id ? active : undefined
  const locked = !canEdit || !!watch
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
    if (!canEdit || (!dirty && session.results.length === terms.length)) return session
    const saved = await client.call('save', { review, snapshot: snapshot.id, scenarios: terms })
    const next = await collectResult(client, review, saved.id)
    store(next)
    savePath(reviewPath(review, saved.id))
    mark(false)
    reload()
    return next
  }
  async function record(input: Selection) {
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
    const m = selectedMonth(r, month)
    const clocks = r.terms.limits
      .map(
        (l) =>
          serviceName(l.service, snapshot) + (l.minutes ? ' in ' + time(l.minutes) : ' excluded'),
      )
      .join(', ')
    return (
      clocks +
      '. ' +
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
      { heading: 'Coverage', lines: [lead.detail] },
      { heading: 'Counteroffer', lines: [wording(offer.terms, snapshot)] },
    ]
    if (options.audience === 'Negotiation')
      sections.splice(0, 2, { heading: 'Proposed wording', lines: [original] })
    if (options.audience === 'Operations')
      sections.push({
        heading: 'Evidence',
        lines: [settings.assumption, snapshot.zone, ...snapshot.gaps],
      })
    sections.push({
      heading: 'Monthly results',
      lines: runs.flatMap((r) =>
        r.monthly.map(
          (m) =>
            period(m.month) +
            ' · ' +
            r.terms.label +
            ' · ' +
            count(m) +
            ' on time · ' +
            m.excluded +
            ' excluded · ' +
            goal(r.terms.target) +
            ' target' +
            (m.provisional ? ' · Provisional' : ''),
        ),
      ),
    })
    return {
      title: source.title,
      context: period(month) + ' · ' + requestCount(snapshot.tickets.length),
      warning: '',
      sections,
    }
  }
  const actions = actionsFor(client, session, data.installation)
  async function savedModel(item: Report) {
    return buildModel(await actions.export(session, item), item)
  }
  const protectedReport =
    !dirty && report && initial.analysis.id === session.analysis.id
      ? session.reports.find((r) => r.id === report)
      : undefined
  const periodLabel =
    snapshot.from === snapshot.through
      ? period(month)
      : period(snapshot.from) + ' – ' + period(snapshot.through)
  return (
    <Tabs
      {...tabs}
      go={(target) => {
        if (target === 'Evidence') pick({ index })
        go(target)
      }}
      title={source.title}
      active={!!watch}
      subtitle={requestCount(snapshot.tickets.length) + ' · ' + periodLabel}
      onTitle={() => client.navigate(reviewPath(review) + '/source')}
    >
      {error && <p role="alert">{error}</p>}
      {tab === 'Impact' && (
        <Impact
          snapshot={snapshot}
          runs={runs}
          lead={lead}
          month={month}
          select={select}
          review={review}
          locked={locked}
          fixedBaseline={!!settings.effective}
          inspect={inspect}
          update={(values) =>
            update(values.map((value, i) => ({ ...value, label: terms[i]?.label ?? value.label })))
          }
          edit={() => go('Counteroffer')}
        />
      )}
      {tab === 'Evidence' && (
        <>
          <Evidence
            run={evidence}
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
            <button type="button" className="tc-link" onClick={() => go('Impact')}>
              Back to impact
            </button>
            <button type="button" className="tc-primary" onClick={() => go('Counteroffer')}>
              {locked ? 'View' : 'Edit'} counteroffer
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
      {tab === 'Counteroffer' && (
        <Offer
          runs={runs}
          month={month}
          snapshot={snapshot}
          original={original}
          inspect={inspect}
          suggestion={dirty ? starting.suggested : undefined}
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
      )}
      {tab === 'Decision' && (
        <Decision
          review={review}
          initial={initialChoice}
          watch={watch}
          editable={canEdit}
          description={describe}
          provisional={(choice) =>
            (choice === 'approve' ? proposal : offer).monthly.some((m) => m.passed === null)
          }
          record={record}
          activate={async (enrollment) => {
            if (!recorded) throw Error('Record a decision first.')
            await client.call('decide', {
              review,
              run: session.analysis.id,
              revision: recorded.revision,
              selected: recorded.selected,
              reason: recorded.reason,
              status: 'active',
              enrollment,
            })
          }}
          report={() => go('Report')}
          back={() => go('Counteroffer')}
        />
      )}
      {tab === 'Report' &&
        (protectedReport || !report || dirty || session.analysis.id !== initial.analysis.id ? (
          <ReportView
            snapshot={snapshot}
            initial={protectedReport}
            build={(options, saved) => (saved ? buildModel(session, saved) : summary(options))}
            items={dirty ? [] : session.reports}
            runs={runs}
            month={month}
            save={
              canEdit
                ? async (options, operation) => {
                    const state = await persist()
                    const item = await actions.report(state, options, operation)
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
