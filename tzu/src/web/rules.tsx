import { useState } from 'react'
import { missingServices, servicesIn } from '@/engine/coverage'
import type { Snapshot, Terms } from '@/engine/types'
import { ClockFields } from '@/review/clock-fields'
import type { Configuration, Source } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, saveRun } from '@/ui/client'
import { goal, serviceName, timestamp } from '@/ui/format'
import { TermCard } from '@/ui/terms'

type Props = {
  client: Client
  review: string
  snapshot: Snapshot
  source: Source
  settings: Configuration
  previous?: Terms
  reset: () => void
}
export function Rules({ client, review, snapshot, source, settings, previous, reset }: Props) {
  const clause = source.passages.find((p) => p.id === settings.passage)
  const services = servicesIn(snapshot)
  const added = previous ? missingServices(services, previous) : []
  const [using, enable] = useState(!!previous)
  const [proposal, setProposal] = useState<Terms>(() => ({
    label: clause ? 'Proposed terms' : 'Manual scenario',
    target: clause?.target ?? 9500,
    ...(clause?.metric ? { metric: clause.metric } : {}),
    ...(clause?.workHours ? { calendar: { start: 540, end: 1020, holidays: [] } } : {}),
    limits: services.map((service) => ({ service, minutes: clause?.minutes ?? 120 })),
  }))
  const [baseline, setBaseline] = useState<Terms>(() =>
    settings.effective && previous
      ? previous
      : previous
        ? {
            ...previous,
            label: added.length ? 'Manual baseline' : 'Previous terms',
            // Empty numeric inputs require an explicit deadline or exclusion.
            limits: [...previous.limits, ...added.map((service) => ({ service, minutes: 0 }))],
          }
        : { ...proposal, label: 'Manual baseline' },
  )
  const { task, error, busy } = useActivity()
  const unknown = snapshot.tickets.filter((t) => !t.service || t.uncertainCustomer).length
  const blocked = services.length === 0 || services.length > 20
  const locked =
    using && (baseline.limits.length > 20 || (!!settings.effective && added.length > 0))
  const incomplete = using && baseline.limits.some((limit) => limit.minutes === 0)
  return (
    <section className="tc-card">
      <div className="tc-row">
        <h2>Confirm the terms</h2>
        <button className="tc-link" type="button" onClick={reset}>
          Change mapping
        </button>
      </div>
      <p>
        {settings.scope.customer} · {snapshot.tickets.length} matching{' '}
        {snapshot.tickets.length === 1 ? 'request' : 'requests'} · {unknown} uncertain · cutoff{' '}
        {timestamp(snapshot.cutoff, snapshot.zone)} {snapshot.zone}
      </p>
      <p>
        Request preview ·{' '}
        {snapshot.tickets
          .slice(0, 5)
          .map((t) => t.key + ' (' + serviceName(t.service, snapshot) + ')')
          .join(', ')}
      </p>
      {clause && (
        <blockquote>
          {clause.location} · {clause.text}
        </blockquote>
      )}
      {blocked ? (
        <p role="alert">Use a narrower window with 1 to 20 verified services.</p>
      ) : (
        <>
          <p>
            {clause?.minutes ? 'Suggested from this passage' : 'Editable starting value'} ·{' '}
            {clause?.minutes ?? 120} minutes.{' '}
            {clause?.target !== undefined ? 'Parsed target' : 'Editable target'} ·{' '}
            {goal(clause?.target ?? 9500)}.{' '}
            {clause?.workHours
              ? 'Confirm working hours, holidays and time zone before replay.'
              : 'Verify every service before replay.'}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault()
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
              {previous ? 'Compare with saved terms' : 'Enter a manual baseline to compare'}
            </label>
            <ClockFields terms={proposal} edit={setProposal} />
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
                  ? 'Effective terms are fixed. Use Reuse mapping to test a separate baseline.'
                  : locked
                    ? 'This comparison exceeds 20 services. Narrow the window or start a new baseline.'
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
            <label className="tc-check">
              <input type="checkbox" required disabled={locked || incomplete} />I verified the
              customer, coverage, public support authors, targets and clock.
            </label>
            <div>
              <button type="submit" className="tc-primary" disabled={busy || locked || incomplete}>
                {busy ? 'Saving…' : using ? 'Run comparison' : 'Run proposal'}
              </button>
            </div>
          </form>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
