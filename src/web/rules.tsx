import { useContext, useEffect, useMemo, useState } from 'react'
import { hasConditions } from '@/clauses/bind'
import { missingServices, servicesIn } from '@/engine/coverage'
import { replay } from '@/engine/replay'
import { dailyMinutes, validCalendar } from '@/engine/schedule'
import type { Snapshot, Terms } from '@/engine/types'
import { ClockFields } from '@/review/clock-fields'
import { RequestPreview } from '@/review/initial'
import type { Obligation } from '@/shared/insights'
import type { Output } from '@/shared/invoke'
import type { Configuration, Passage, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, saveRun } from '@/ui/client'
import { goal, pct, period, serviceName, timestamp } from '@/ui/format'
import { TermCard } from '@/ui/terms'
import { Team } from '@/web/team'

export type Draft = { proposal: Terms; baseline: Terms; using: boolean }
type Props = {
  term?: Obligation
  assisted?: boolean
  automatic?: boolean
  context?: Output<'match'>
  client: Client
  review: string
  snapshot: Snapshot
  source: Source
  settings: Configuration
  previous?: Terms
  confirmed?: Terms
  draft?: Draft
  collectionError?: string
  checkReplies: (draft: Draft, form: HTMLFormElement) => void
  reset: (draft?: Draft) => void
}
export function Rules({
  term,
  assisted,
  automatic,
  context,
  client,
  review,
  snapshot,
  source,
  settings,
  previous,
  confirmed,
  draft,
  collectionError,
  checkReplies,
  reset,
}: Props) {
  const passage = source.passages.find((p) => p.id === settings.passage)
  // The heuristic fields are for manual reviews. A failed or ambiguous reading
  // must never silently supply a deadline or target in an assisted review.
  const clause: Passage | undefined =
    assisted && !term && passage
      ? { id: passage.id, location: passage.location, text: passage.text, state: 'clarify' }
      : passage
  const conditional = !!clause && hasConditions(clause.text)
  const mapped =
    !conditional && !clause?.businessDays && !term?.question && !context?.mapping?.question
      ? context?.mapping?.matches
      : undefined
  const services = servicesIn(snapshot)
  const added = previous ? missingServices(services, previous) : []
  const restored =
    draft &&
    draft.proposal.limits.length === services.length &&
    !missingServices(services, draft.proposal).length
      ? draft
      : undefined
  const [using, enable] = useState(restored?.using ?? !!previous)
  // A question can concern an exclusion elsewhere. Keep only values verified against
  // this quote, and never spread an ambiguous commitment across several services.
  const clarify =
    (assisted && !term) ||
    conditional ||
    !!clause?.withdrawn ||
    (!!term?.question && services.length !== 1)
  const resolution =
    settings.resolutionOnly || (term ? term.kind === 'resolution' : clause?.metric === 'resolution')
  const [proposal, setProposal] = useState<Terms>(
    () =>
      restored?.proposal ??
      confirmed ?? {
        label: clause ? 'Proposed terms' : 'Manual scenario',
        target: clarify ? -1 : ((term ? term.target : clause?.target) ?? -1),
        ...(resolution && { metric: 'resolution' as const }),
        ...(term?.working || clause?.workHours
          ? { calendar: { start: 540, end: 1020, holidays: [] } }
          : {}),
        limits: services.map((service) => ({
          service,
          minutes:
            clarify ||
            clause?.businessDays ||
            context?.mapping?.question ||
            (!!context?.problem && services.length !== 1)
              ? 0
              : mapped
                ? (mapped.find((m) => m.service === service)?.minutes ?? 0)
                : term
                  ? (term.minutes ?? 0)
                  : (clause?.minutes ?? 0),
        })),
      },
  )
  const dayMinutes =
    clause?.businessDays && proposal.calendar && validCalendar(proposal.calendar)
      ? clause.businessDays * dailyMinutes(proposal.calendar)
      : 0
  const [baseline, setBaseline] = useState<Terms>(
    () =>
      restored?.baseline ??
      (settings.effective && previous
        ? previous
        : previous
          ? {
              ...previous,
              label: added.length ? 'Manual baseline' : 'Previous terms',
              limits: [...previous.limits, ...added.map((service) => ({ service, minutes: 0 }))],
            }
          : { ...proposal, label: 'Manual baseline' }),
  )
  const { task, error, busy } = useActivity()
  const unknown = snapshot.tickets.filter((t) => !t.service || t.uncertainCustomer).length
  const blocked = services.length === 0
  const locked = using && !!settings.effective && added.length > 0
  const replies = !proposal.metric || (using && !baseline.metric)
  const needsTeam = replies && settings.resolutionOnly
  const question = term?.question ?? context?.mapping?.question
  const incomplete =
    (using && (baseline.target < 0 || baseline.limits.some((limit) => limit.minutes === 0))) ||
    proposal.target < 0 ||
    proposal.limits.some((l) => l.minutes === 0)
  const [customize, custom] = useState(false)
  const measured = useMemo(() => {
    if (
      !automatic ||
      customize ||
      using ||
      !term ||
      !mapped ||
      question ||
      conditional ||
      unknown ||
      incomplete ||
      blocked ||
      needsTeam ||
      proposal.calendar ||
      snapshot.gaps.length ||
      snapshot.from !== snapshot.through ||
      settings.single ||
      !term.minutes ||
      mapped.length !== services.length ||
      mapped.some((m) => m.minutes !== term.minutes || m.passage !== term.passage)
    )
      return
    try {
      const [month] = replay(snapshot, proposal).monthly
      if (month && month.rate !== null && month.passed !== null && !month.provisional) return month
    } catch {
      return
    }
  }, [
    automatic,
    customize,
    using,
    term,
    mapped,
    question,
    conditional,
    unknown,
    incomplete,
    blocked,
    needsTeam,
    proposal,
    snapshot,
    settings,
    services.length,
  ])
  const preview = useContext(RequestPreview)
  const ready = !!measured
  useEffect(() => {
    if (!preview || !ready) return
    preview({ run: replay(snapshot, proposal), snapshot })
    return () => preview()
  }, [preview, ready, proposal, snapshot])
  if (measured)
    return (
      <section className="tc-card">
        <h2>
          {measured.passed ? 'Target met' : 'Below target'} · {pct(measured.rate)}
        </h2>
        <p>
          {measured.met} of {measured.covered} requests met the deadline in {period(measured.month)}
          . The target was {goal(proposal.target)}.
        </p>
        <blockquote>{term?.quote}</blockquote>
        <details className="adjust">
          <summary>Review evidence</summary>
          <p>
            {settings.scope.project} · {settings.scope.customer} · {snapshot.zone}
          </p>
          <p>{settings.assumption}</p>
          {mapped?.map((m) => (
            <p key={m.service}>
              {serviceName(m.service, snapshot)} · {m.reason}
            </p>
          ))}
          <button
            type="button"
            className="tc-link"
            onClick={() => reset({ proposal, baseline, using })}
          >
            Change mapping
          </button>
        </details>
        <div className="tc-actions">
          <button
            type="button"
            disabled={busy}
            className="tc-primary"
            onClick={() => task(() => saveRun(client, review, snapshot.id, [proposal]))}
          >
            Save and view results
          </button>
          <button type="button" disabled={busy} className="tc-link" onClick={() => custom(true)}>
            Adjust terms
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    )
  return (
    <section className="tc-card">
      <div className="tc-row">
        <h2>Confirm the terms</h2>
        <button
          className="tc-link"
          type="button"
          onClick={() => reset({ proposal, baseline, using })}
        >
          Change mapping
        </button>
      </div>
      <p>
        {settings.scope.customer} · {snapshot.tickets.length} matching{' '}
        {snapshot.tickets.length === 1 ? 'request' : 'requests'} · {unknown} uncertain · cutoff{' '}
        {timestamp(snapshot.cutoff, snapshot.zone)} {snapshot.zone}
      </p>
      {clause && (
        <blockquote>{conditional ? clause.text : (term?.quote ?? clause.text)}</blockquote>
      )}
      {context?.problem && !term?.question && <p>{context.problem}</p>}
      {question && <p>{question}</p>}
      {mapped && mapped.length > 0 && (
        <details className="adjust">
          <summary>Suggested service matches</summary>
          {mapped.map((m) => (
            <p key={m.service}>
              <strong>{serviceName(m.service, snapshot)}</strong> {m.reason}
            </p>
          ))}
        </details>
      )}
      {blocked ? (
        <p role="alert">
          No verified service was found. Check the request type or customer selection.
        </p>
      ) : (
        <>
          {conditional && !question ? (
            <p>Check the conditions before entering the target and deadlines.</p>
          ) : (
            proposal.target < 0 && <p>Enter a monthly target for this test.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (needsTeam) {
                checkReplies({ proposal, baseline, using }, e.currentTarget)
                return
              }
              if (locked || incomplete) return
              task(() =>
                saveRun(client, review, snapshot.id, using ? [baseline, proposal] : [proposal]),
              )
            }}
          >
            <label className="tc-check">
              <input
                type="checkbox"
                disabled={!!settings.effective}
                checked={using}
                onChange={(e) => enable(e.target.checked)}
              />
              {previous ? 'Compare with saved terms' : 'Compare with current terms'}
            </label>
            <ClockFields
              terms={proposal}
              edit={(next) => {
                if (clause?.businessDays)
                  setProposal({
                    ...next,
                    limits: next.limits.map((l) => (l.minutes === null ? l : { ...l, minutes: 0 })),
                  })
                else setProposal(next)
              }}
            />
            {clause?.businessDays && dayMinutes > 0 && (
              <div className="tc-row">
                <span>
                  {clause.businessDays} working {clause.businessDays === 1 ? 'day' : 'days'} ·{' '}
                  {dayMinutes} minutes on this schedule
                </span>
                <button
                  type="button"
                  className="tc-link"
                  onClick={() =>
                    setProposal({
                      ...proposal,
                      limits: proposal.limits.map((l) =>
                        l.minutes === null ? l : { ...l, minutes: dayMinutes },
                      ),
                    })
                  }
                >
                  Apply to covered services
                </button>
              </div>
            )}
            {using && !previous && (
              <p>
                The manual baseline starts as a copy of the proposal. Enter your existing terms
                before running.
              </p>
            )}
            {using && added.length > 0 && (
              <p role="status">
                The saved terms have no rule for {added.join(', ')}.{' '}
                {settings.effective
                  ? 'Effective terms are fixed. Start a separate comparison to change the baseline.'
                  : 'Enter a baseline deadline for each new service or clear Cover to explicitly exclude it.'}
              </p>
            )}
            <div className="tc-two">
              {using && (
                <div>
                  <ClockFields
                    terms={baseline}
                    edit={setBaseline}
                    disabled={!!settings.effective}
                  />
                  <TermCard
                    snapshot={snapshot}
                    value={baseline}
                    onEdit={
                      settings.effective
                        ? undefined
                        : (next) => setBaseline({ ...next, label: 'Manual baseline' })
                    }
                  />
                </div>
              )}
              <TermCard snapshot={snapshot} value={proposal} onEdit={setProposal} />
            </div>
            {needsTeam ? (
              <Team review={review} project={settings.scope.project} client={client} discover />
            ) : (
              <>
                {(question || conditional || confirmed) && <p>{settings.assumption}</p>}
                <label className="tc-check">
                  <input
                    key={JSON.stringify([proposal, using && baseline])}
                    type="checkbox"
                    required
                    disabled={locked || incomplete}
                  />
                  {replies
                    ? 'I verified the customer, coverage, public support authors, targets and clock.'
                    : 'I verified the customer, coverage, resolution targets and clock.'}
                  {(question || conditional || confirmed) &&
                    ' Use the assumptions above for this test.'}
                </label>
              </>
            )}
            <div>
              <button type="submit" className="tc-primary" disabled={busy || locked || incomplete}>
                {needsTeam
                  ? 'Check replies'
                  : busy
                    ? 'Saving…'
                    : using
                      ? 'Run comparison'
                      : 'Run proposal'}
              </button>
            </div>
          </form>
        </>
      )}
      {(error || collectionError) && <p role="alert">{error || collectionError}</p>}
    </section>
  )
}
