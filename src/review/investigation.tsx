import { ArrowRight, RefreshCw } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { dateOf } from '@/engine/delivery'
import type { Selection } from '@/review/decision'
import { DeliveryDecision } from '@/review/delivery-decision'
import { DeliveryImpact } from '@/review/delivery-impact'
import { DeliveryOffer } from '@/review/delivery-offer'
import { DeliveryReport } from '@/review/delivery-report'
import { PayrollSettings, usePayroll } from '@/review/operations'
import { ReviewFrame, Tabs, useTabs } from '@/review/tabs'
import { WorkEvidence } from '@/review/work-evidence'
import type { Obligation } from '@/shared/insights'
import type { Alternative, Investigation, Question } from '@/shared/investigation'
import { dateLabel } from '@/shared/portfolio'
import type { ReviewData } from '@/shared/review'
import { useDesk } from '@/ui/desk'
import { Spinner } from '@/ui/spinner'

function ProjectChoice({
  data,
  query,
  set,
}: {
  data: Investigation
  query: Question
  set: (q: Question) => void
}) {
  if (
    !data.projects?.length ||
    (data.project &&
      data.projects.length === 1 &&
      (!data.types?.length || (data.type && data.types.length === 1)))
  )
    return null
  return (
    <div className="tc-fields">
      {data.projects && data.projects.length > 0 && (!data.project || data.projects.length > 1) && (
        <label>
          Jira project
          <select
            value={data.project?.key ?? ''}
            onChange={(e) => set({ ...query, project: e.target.value, type: undefined })}
          >
            <option value="" disabled>
              Choose a project
            </option>
            {data.projects.map((p) => (
              <option key={p.key} value={p.key}>
                {p.name} · {p.key}
              </option>
            ))}
          </select>
        </label>
      )}
      {data.types && data.types.length > 0 && (!data.type || data.types.length > 1) && (
        <label>
          Comparable work
          <select
            value={data.type?.id ?? ''}
            onChange={(e) => set({ ...query, project: data.project?.key, type: e.target.value })}
          >
            <option value="" disabled>
              Choose a work type
            </option>
            {data.types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
function Sources({
  review,
  data,
  term,
  query,
  set,
}: {
  review: string
  data: Investigation
  term: Obligation
  query: Question
  set: (q: Question) => void
}) {
  const feed = usePayroll(review)
  return (
    <div className="delivery-sources">
      <ProjectChoice data={data} query={query} set={set} />
      <PayrollSettings
        review={review}
        zone="UTC"
        delivery
        team={data.project?.key ?? term.work?.project}
        state={feed}
      />
    </div>
  )
}
function Missing({
  data,
  term,
  query,
  set,
}: {
  data: Investigation
  term: Obligation
  query: Question
  set: (q: Question) => void
}) {
  if (!data.issue) return null
  return (
    <div className="delivery-missing">
      <p>{data.clarify && term.question ? term.question : data.issue}</p>
      {(!data.quantity || (!data.days && !term.due) || data.clarify) && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const values = new FormData(e.currentTarget)
            set({
              ...query,
              ...(!data.quantity && { quantity: Number(values.get('quantity')) }),
              ...(!data.days && !term.due && { days: Number(values.get('days')) }),
              confirmed: true,
            })
          }}
        >
          <div className="tc-fields">
            {!data.quantity && (
              <label>
                Quantity
                <input name="quantity" type="number" min={1} max={100000} required />
              </label>
            )}
            {!data.days && !term.due && (
              <label>
                Calendar days
                <input name="days" type="number" min={1} max={3650} required />
              </label>
            )}
          </div>
          <button type="submit">Test these terms</button>
        </form>
      )}
    </div>
  )
}
export function DeliveryReview({
  review,
  inquiry,
  term,
  context,
  tools,
}: {
  review: ReviewData
  term: Obligation
  inquiry: string
  context?: ReactNode
  tools?: ReactNode
}) {
  const { client, reload } = useDesk()
  const id = review.review.id
  const saved = review.delivery
  const tabs = useTabs()
  const { tab, go } = tabs
  const [history, update] = useState(review.deliveryReports ?? [])
  const [query, setQuery] = useState<Question>({ review: id, inquiry })
  const [value, show] = useState<Investigation>()
  const [error, warn] = useState('')
  const [revision, revise] = useState(saved?.revision ?? 0)
  const [lockedId, pin] = useState(saved?.inquiry === inquiry ? saved.id : undefined)
  const generation = useRef(0)
  const pinned = useRef<Investigation>()
  const active = !!review.watch
  const refresh = (q: Question = query) => {
    if (active) return
    warn('')
    show(undefined)
    pin(undefined)
    setQuery({ ...q })
  }
  useEffect(() => {
    let live = true
    async function check() {
      const n = ++generation.current
      warn('')
      try {
        let next: Investigation
        if (lockedId) {
          const { data, record } = await client.call('savedDelivery', { review: id, id: lockedId })
          next = { ...data, selection: record }
        } else next = await client.call('investigate', query)
        if (live && n === generation.current) {
          if (next.selection) pinned.current = next
          const previous = pinned.current
          if (!lockedId && next.stamp && previous?.stamp === next.stamp && previous.selection)
            next = { ...next, selection: previous.selection }
          show(next)
        }
      } catch (e) {
        if (live && n === generation.current) {
          pinned.current = undefined
          show(undefined)
          warn(e instanceof Error && e.message ? e.message : 'Could not verify delivery evidence.')
        }
      }
    }
    function focus() {
      if (!document.hidden) void check()
    }
    void check()
    document.addEventListener('visibilitychange', focus)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', focus)
    }
  }, [client, query, lockedId, id])
  if (!value && !error)
    return (
      <ReviewFrame data={review} active={active} tools={tools}>
        <Spinner label="Checking delivery history" />
      </ReviewFrame>
    )
  const data = value ?? {
    quantity: term.work?.quantity,
    days: term.work?.days,
    checked: Date.now(),
    gaps: [],
  }
  const selected = data.selection
  const ready = !!(value?.result && value.stamp)
  const record = async (offer?: Alternative, decision?: Selection) => {
    if (!data.stamp) throw Error('Refresh the evidence first.')
    const next = await client.call('recordDelivery', {
      review: id,
      inquiry,
      revision,
      stamp: data.stamp,
      offer,
      reason: decision?.reason ?? '',
      notify: !!decision?.notify,
      choice: decision?.choice,
    })
    revise(next.record.revision)
    pin(next.record.id)
    show({ ...next.data, selection: next.record })
    reload()
  }
  const retry = !active ? (
    <button type="button" className="tc-link" onClick={() => refresh()}>
      <RefreshCw size={15} />
      Refresh evidence
    </button>
  ) : null
  const subtitle =
    [
      data.project?.key ?? data.repository?.project ?? term.work?.project,
      data.days ? data.days + ' days' : term.due && dateLabel(term.due),
    ]
      .filter(Boolean)
      .join(' · ') || 'Delivery'
  const missing = <Missing data={data} term={term} query={query} set={refresh} />
  return (
    <Tabs
      {...tabs}
      data={review}
      subtitle={subtitle}
      active={active}
      refresh={active ? undefined : () => refresh()}
      tools={tools}
    >
      {error && (
        <p role="alert">
          {error} {retry}
        </p>
      )}
      {tab === 'Impact' && (
        <>
          {context}
          <DeliveryImpact
            term={term}
            data={data}
            evidence={value ? () => go('Evidence') : undefined}
          >
            {missing}
            {data.issue && !active && (!data.project || !data.type) && (
              <ProjectChoice data={data} query={query} set={refresh} />
            )}
          </DeliveryImpact>
        </>
      )}
      {tab === 'Evidence' && value && (
        <>
          <WorkEvidence key={data.stamp} term={term} data={data} />
          {missing}
          {!active && !lockedId && (
            <Sources review={id} data={data} term={term} query={query} set={refresh} />
          )}
          <div className="actions">
            <div className="tc-actions evidence-check">
              {retry}
              <small>Checked {dateLabel(dateOf(data.checked))}</small>
            </div>
            {ready && (
              <button type="button" className="tc-primary" onClick={() => go('Counteroffer')}>
                Counteroffer <ArrowRight size={16} />
              </button>
            )}
          </div>
        </>
      )}
      {tab !== 'Impact' &&
        tab !== 'Evidence' &&
        !error &&
        (!ready && tab !== 'Report' ? (
          <>
            <p>{data.issue ?? 'Check the evidence for this commitment first.'}</p>
            <button type="button" className="tc-primary" onClick={() => go('Evidence')}>
              View evidence
            </button>
          </>
        ) : (
          <>
            {tab === 'Counteroffer' && (
              <DeliveryOffer
                data={data}
                term={term}
                locked={active}
                save={(offer) => record(offer)}
                next={() => go('Decision')}
              />
            )}
            {tab === 'Decision' && (
              <DeliveryDecision
                data={data}
                term={term}
                review={review}
                save={(decision) => record(selected?.offer, decision)}
                report={() => go('Report')}
                back={() => go('Counteroffer')}
              />
            )}
            {tab === 'Report' && (
              <DeliveryReport
                term={term}
                review={review}
                data={data}
                revision={revision}
                history={history}
                onSave={(report) =>
                  update((rows) => [report, ...rows.filter((r) => r.id !== report.id)])
                }
              />
            )}
          </>
        ))}
    </Tabs>
  )
}
