import { Play, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Terms } from '@/engine/types'
import type { Suggestion } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { respond } from '@/ui/assistant'
import { Chat } from '@/ui/chat'
import { Decisions } from '@/ui/decision'
import { Evidence } from '@/ui/evidence'
import { Optimizer } from '@/ui/optimizer'
import { Outcomes } from '@/ui/outcomes'
import { Reports } from '@/ui/reports'
import { ReviewHead } from '@/ui/review-head'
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
  const { snapshot, scenarios } = analysis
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
      if (!next) return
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
    return respond(s, {
      before,
      after,
      month,
      analysis,
      passage,
      dirty,
      canEdit,
      index,
      draft,
      go,
      setTable,
      choose,
      inspect,
      edit,
      open: () => {
        openOffer(true)
        requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start' }))
      },
    })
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
      <ReviewHead
        state={state}
        sample={sample}
        actions={actions}
        title={title}
        back={back}
        chat={chat}
        toggleChat={toggleChat}
        month={month}
        choose={(value) => {
          choose(value)
          focus('')
        }}
        passage={passage}
      />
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
