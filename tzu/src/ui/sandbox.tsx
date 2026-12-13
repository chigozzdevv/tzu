import { ArrowLeft, ChevronRight, Copy, MessageCircle, Play, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { movement } from '@/engine/movement'
import { changeLimit } from '@/engine/optimize'
import type { Terms } from '@/engine/types'
import type { Suggestion } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { Chat } from '@/ui/chat'
import { Decisions } from '@/ui/decision'
import { Evidence } from '@/ui/evidence'
import { fraction, pct, period, timestamp } from '@/ui/format'
import { Optimizer } from '@/ui/optimizer'
import { Outcomes } from '@/ui/outcomes'
import { Reports } from '@/ui/reports'
import { TermCard } from '@/ui/terms'
import type { Actions, Filter, Session, Tab } from '@/ui/types'

type Props = {
  initial: Session
  actions: Actions
  title: string
  sample?: boolean
  canEdit?: boolean
  initialReport?: string
  back?: () => void
  passage?: string
}
const tabs: Tab[] = ['Comparison', 'Evidence', 'Decision', 'Reports']
export function Sandbox({
  initial,
  actions,
  title,
  sample = false,
  canEdit = true,
  initialReport,
  back,
  passage,
}: Props) {
  const [state, update] = useState(initial)
  const { analysis, results } = state
  const { settings, snapshot, scenarios } = analysis
  const [index, select] = useState(results.length - 1)
  const [terms, edit] = useState<Terms>()
  const [tab, go] = useState<Tab>(initialReport ? 'Reports' : 'Comparison')
  const [month, choose] = useState(snapshot.from)
  const [filter, filterBy] = useState<Filter>('all')
  const [ticket, focus] = useState('')
  const [baseMode, showBase] = useState(false)
  const [table, setTable] = useState(false)
  const [chat, toggleChat] = useState(false)
  const [offer, openOffer] = useState(false)
  const [history, remember] = useState<Session[]>([])
  const ref = useRef<HTMLDetailsElement>(null)
  const { busy, error, note, setNote, task } = useActivity()
  const before = results[0],
    after = results[index]
  if (!before || !after)
    return <p role="alert">This result is missing. Open a saved run to continue.</p>
  const draft = terms ?? after.terms
  const dirty = JSON.stringify(draft) !== JSON.stringify(after.terms)
  const changed = movement(before, after, month)
  const branching = terms && terms.label !== after.terms.label
  function inspect(f: Filter, base = false, key = '') {
    filterBy(f)
    focus(key)
    showBase(base)
    go('Evidence')
  }
  function switchRun(next: Session) {
    update(next)
    select(next.results.length - 1)
    edit(undefined)
    go('Comparison')
    openOffer(false)
    choose(next.analysis.snapshot.from)
    focus('')
    filterBy('all')
    showBase(false)
  }
  function run() {
    task(async () => {
      const list = branching
        ? [...scenarios, draft]
        : scenarios.map((t, i) => (i === index ? draft : t))
      const next = await actions.run(list)
      if (sample)
        remember((prev) =>
          [state, ...prev.filter((s) => s.analysis.id !== next.analysis.id)].slice(0, 12),
        )
      switchRun(next)
      if (!branching) select(index)
      setNote(sample ? 'Sample recalculated.' : 'Run saved.')
    })
  }
  function show(s: Suggestion) {
    if (!before || !after) throw Error('Choose a comparison.')
    if (s.tool === 'read_contract')
      return (passage ?? settings.passage) + ' · ' + settings.assumption
    if (s.tool === 'gather_context')
      return (
        settings.scope.customer +
        ' · ' +
        snapshot.from +
        ' to ' +
        snapshot.through +
        ' · ' +
        snapshot.tickets.length +
        ' requests. ' +
        (snapshot.gaps.join(' ') || 'Check the table for unknown or pending rows.')
      )
    if (s.tool === 'generate_report') {
      if (dirty) return 'Run or reset your edits before generating a report.'
      go('Reports')
      return 'Choose an audience and confirm the sections before saving a private brief.'
    }
    if (s.tool === 'optimize') {
      go('Comparison')
      openOffer(true)
      requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }))
      return 'Review the fastest qualifying deadline below. You can change the tested times or minimum volume.'
    }
    if (s.ticket) {
      const match = snapshot.tickets.find((t) => t.key === s.ticket)
      const row = after.rows.find((r) => r.id === match?.id)
      if (!match || !row) return 'That request is outside this saved run.'
      choose(row.month)
      inspect('all', false, s.ticket)
      return match.key + ' · ' + row.reason
    }
    if (s.minutes) {
      if (!canEdit || !index) return 'Choose or branch a proposal to edit.'
      const rule = draft.limits.find((l) => l.minutes !== null)
      if (!rule) return 'Select a covered service.'
      go('Comparison')
      edit(changeLimit(draft, rule.service, s.minutes))
      return (
        rule.service +
        ' is staged at ' +
        s.minutes +
        ' minutes. Confirm the change with Run comparison.'
      )
    }
    go('Comparison')
    if (s.view === 'table' || s.view === 'chart') setTable(s.view === 'table')
    const m = after.monthly.find((r) => r.month === month)
    return [
      after.terms.label,
      period(month),
      m ? fraction(m) + ' on time (' + pct(m.rate) + ').' : '',
      changed.left.length +
        ' left coverage, ' +
        changed.entered.length +
        ' entered and ' +
        changed.misses +
        ' newly missed.',
    ].join(' · ')
  }
  function apply(t: Terms) {
    const found = results.findIndex((r) => r.terms.label === t.label)
    if (found > 0) select(found)
    edit(t)
    openOffer(false)
    go('Comparison')
    requestAnimationFrame(() =>
      document.querySelector('.tc-rules')?.scrollIntoView({ block: 'start' }),
    )
  }
  return (
    <div className="tc-board">
      <header className="tc-head">
        <div className="tc-crumb">
          {back && (
            <>
              <button type="button" className="tc-link" onClick={back}>
                <ArrowLeft size={15} />
                {sample ? 'Back' : 'Contract'}
              </button>
              <ChevronRight size={14} />
            </>
          )}
          {sample ? 'Fictional sample' : 'Private review'} · v{analysis.source.version}
        </div>
        <div className="tc-row">
          <h1>{title}</h1>
          <div className="tc-actions">
            {actions.copy && (
              <button
                type="button"
                onClick={() =>
                  task(async () => {
                    await actions.copy?.(analysis.id)
                    setNote('Protected link copied.')
                  })
                }
              >
                <Copy size={15} />
                Copy link
              </button>
            )}
            <button type="button" aria-pressed={chat} onClick={() => toggleChat(!chat)}>
              <MessageCircle size={16} />
              Ask Tzu
            </button>
          </div>
        </div>
        <div className="tc-row tc-meta">
          <span>
            {snapshot.tickets.length} requests · {snapshot.zone} · 24/7 · {settings.scope.project}
          </span>
          <select
            value={month}
            aria-label="Observation month"
            onChange={(e) => {
              choose(e.target.value)
              focus('')
            }}
          >
            {before.monthly.map((r) => (
              <option key={r.month} value={r.month}>
                {period(r.month)}
              </option>
            ))}
          </select>
        </div>
        <details>
          <summary>Source and assumptions</summary>
          <p>
            {settings.passage} · {passage} {settings.assumption}
          </p>
          <p>
            Cutoff {timestamp(snapshot.cutoff, snapshot.zone)} · {snapshot.zone}
          </p>
          <p>
            Run {analysis.id} · Review {analysis.review}
          </p>
          {sample ? (
            <p>Fictional data stays in this tab. Refreshing clears the sample history.</p>
          ) : (
            <p>Evidence expires {timestamp(state.expires, snapshot.zone)}.</p>
          )}
        </details>
      </header>
      {chat && (
        <Chat
          key={analysis.id}
          state={state}
          actions={actions}
          show={show}
          close={() => toggleChat(false)}
        />
      )}
      <nav className="tc-tabs" aria-label="Review">
        {tabs.map((name) => (
          <button
            type="button"
            key={name}
            onClick={() => {
              go(name)
              focus('')
              filterBy('all')
              showBase(false)
            }}
            aria-current={tab === name ? 'page' : undefined}
            disabled={dirty && (name === 'Reports' || name === 'Decision')}
          >
            {name}
          </button>
        ))}
      </nav>
      {(error || note || dirty || busy) && (
        <div className="tc-notes">
          {dirty && <strong>Previous run · Recalculate or reset the edited terms.</strong>}
          {error ? (
            <span role="alert">{error}</span>
          ) : (
            <span role="status">{busy ? 'Running…' : note}</span>
          )}
        </div>
      )}
      {snapshot.gaps.map((gap) => (
        <p className="tc-warn" key={gap}>
          {gap}
        </p>
      ))}
      <div className="tc-row tc-tools">
        {results.length > 1 && (
          <label>
            Compare with{' '}
            <select
              value={index}
              disabled={dirty || busy}
              onChange={(e) => {
                select(Number(e.target.value))
                edit(undefined)
                focus('')
                showBase(false)
                filterBy('all')
              }}
            >
              {results.map((r, i) =>
                i > 0 ? (
                  <option key={r.terms.label} value={i}>
                    {r.terms.label}
                  </option>
                ) : null,
              )}
            </select>
          </label>
        )}
        {!!history.length && (
          <label>
            Sample history{' '}
            <select
              value=""
              onChange={(e) => {
                const chosen = history.find((s) => s.analysis.id === e.target.value)
                if (chosen) {
                  remember([state, ...history.filter((s) => s !== chosen)])
                  switchRun(chosen)
                }
              }}
            >
              <option value="">Previous runs</option>
              {history.map((s, i) => (
                <option key={s.analysis.id} value={s.analysis.id}>
                  Run {history.length - i} · {s.results.at(-1)?.terms.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab === 'Comparison' && canEdit && results.length < 5 && (
          <button
            type="button"
            className="tc-link"
            disabled={dirty || busy}
            onClick={() => edit({ ...after.terms, label: 'Option ' + results.length })}
          >
            <Plus size={15} />
            Branch scenario
          </button>
        )}
      </div>
      {tab === 'Comparison' && (
        <>
          <section className="tc-card tc-rules">
            <div className="tc-row">
              <h2>Response terms</h2>
              {canEdit && (
                <button
                  type="button"
                  className="tc-primary"
                  onClick={run}
                  disabled={busy || !dirty || (scenarios.length === 5 && !!branching)}
                >
                  <Play size={14} />
                  Run comparison
                </button>
              )}
            </div>
            <div className="tc-two">
              <TermCard value={before.terms} />
              {index > 0 || branching ? (
                <TermCard
                  value={draft}
                  onEdit={canEdit && !busy ? edit : undefined}
                  reset={dirty ? () => edit(undefined) : undefined}
                />
              ) : (
                <p>One proposal only. Branch this scenario to test alternatives.</p>
              )}
            </div>
          </section>
          <Outcomes
            before={before}
            after={after}
            month={month}
            table={table}
            setTable={setTable}
            inspect={inspect}
          />
          <details
            ref={ref}
            className="tc-optimizer"
            open={offer}
            onToggle={(e) => openOffer(e.currentTarget.open)}
          >
            <summary>Find a counteroffer</summary>
            {offer && (
              <Optimizer
                snapshot={snapshot}
                base={before.terms}
                apply={
                  canEdit &&
                  !dirty &&
                  (scenarios.length < 5 || scenarios.some((s) => s.label === 'Counteroffer'))
                    ? apply
                    : undefined
                }
              />
            )}
          </details>
        </>
      )}
      {tab === 'Evidence' && (
        <>
          {baseMode && (
            <p>
              Showing baseline outcomes.{' '}
              <button type="button" className="tc-link" onClick={() => inspect('all')}>
                Show comparison
              </button>
            </p>
          )}
          <Evidence
            key={ticket + month + index}
            snapshot={snapshot}
            before={before}
            after={baseMode ? before : after}
            month={month}
            filter={filter}
            onFilter={filterBy}
            focusKey={ticket}
            issue={actions.issue}
          />
        </>
      )}
      {tab === 'Decision' && (
        <Decisions
          key={index}
          state={state}
          update={update}
          actions={actions}
          index={index}
          sample={sample}
          canEdit={canEdit}
        />
      )}
      {tab === 'Reports' && (
        <Reports
          key={analysis.id}
          initial={initialReport}
          state={state}
          update={update}
          actions={actions}
          canEdit={canEdit}
        />
      )}
    </div>
  )
}
