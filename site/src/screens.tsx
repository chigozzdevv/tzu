import { ArrowLeft, ArrowRight, Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { changeLimit } from '@/engine/optimize'
import type { Run, Terms } from '@/engine/types'
import { Comparison } from '@/review/impact'
import { RevisedClause } from '@/review/offer'
import { margin, percent, recommendation, selectedMonth, time } from '@/review/summary'
import { baseline, late, performance, proposal, support } from '@/site/support'
import { goal, wording } from '@/ui/format'

const advice = recommendation(support, proposal, baseline.terms)

export function Compare({ offer, edit }: { offer: Run; edit: () => void }) {
  return (
    <>
      <h3>{advice.title}</h3>
      <p className="tour-reason">{advice.detail}</p>
      <Comparison runs={[baseline, proposal, offer]} month={support.from} snapshot={support} />
      <div className="tour-actions">
        <button className="tc-primary" type="button" onClick={edit}>
          Edit counteroffer <ArrowRight size={16} aria-hidden />
        </button>
      </div>
    </>
  )
}

export function Negotiate({ offer, change }: { offer: Run; change: (terms: Terms) => void }) {
  const score = selectedMonth(offer, support.from)
  return (
    <>
      <div className="offer-top">
        <div aria-live="polite" aria-atomic="true">
          <h3>
            <strong>{percent(score.rate)}</strong> on time
          </h3>
          <p>{margin(score, offer.terms.target)}</p>
        </div>
        <div className="distribution" aria-hidden="true">
          {offer.rows.map((row) => (
            <span key={row.id} className={row.status} />
          ))}
        </div>
      </div>
      <div className="tour-limits">
        {offer.terms.limits.map(({ service, minutes }) => {
          if (!minutes) return null
          const adjust = (delta: number) =>
            change(changeLimit(offer.terms, service, minutes + delta))
          return (
            <div className="tour-limit" key={service}>
              <strong>{service}</strong>
              <div className="step">
                <button
                  className="bare"
                  type="button"
                  aria-label={'Reduce ' + service + ' deadline by one hour'}
                  disabled={minutes <= 60}
                  onClick={() => adjust(-60)}
                >
                  <Minus size={15} aria-hidden />
                </button>
                <span>{time(minutes)}</span>
                <button
                  className="bare"
                  type="button"
                  aria-label={'Extend ' + service + ' deadline by one hour'}
                  disabled={minutes >= 360}
                  onClick={() => adjust(60)}
                >
                  <Plus size={15} aria-hidden />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <RevisedClause
        text={wording(offer.terms, support)}
        original={wording(proposal.terms, support)}
      />
    </>
  )
}

export function Monitor() {
  const [inspect, show] = useState(false)
  return (
    <>
      <h3>{inspect ? late.length + ' late replies' : percent(performance.rate) + ' on time'}</h3>
      {inspect ? (
        <table className="tour-late">
          <thead>
            <tr>
              <th>Request</th>
              <th>Service</th>
              <th>Late by</th>
            </tr>
          </thead>
          <tbody>
            {late.map(({ ticket, delay }) => (
              <tr key={ticket.id}>
                <th scope="row">{ticket.key}</th>
                <td>{ticket.service}</td>
                <td>{time(delay / 60_000)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <p className="tour-reason">
            The team met the {goal(baseline.terms.target)} target. One more late reply would have
            put November below target.
          </p>
          <table>
            <thead>
              <tr>
                <th>First reply</th>
                <th>Deadline</th>
                <th>On time</th>
                <th>Late</th>
              </tr>
            </thead>
            <tbody>
              {baseline.terms.limits.map(({ service, minutes }) => {
                const tickets = support.tickets.filter((t) => t.service === service)
                const missed = late.filter((item) => item.ticket.service === service).length
                return (
                  <tr key={service}>
                    <th scope="row">{service}</th>
                    <td>{time(minutes)}</td>
                    <td>
                      {tickets.length - missed} of {tickets.length}
                    </td>
                    <td>{missed}</td>
                  </tr>
                )
              })}
              <tr>
                <th scope="row">Total</th>
                <td></td>
                <td>
                  <strong>
                    {performance.met} of {performance.covered}
                  </strong>
                </td>
                <td>
                  <strong>{late.length}</strong>
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}
      <div className="tour-actions">
        <button
          className="tc-primary"
          type="button"
          aria-expanded={inspect}
          onClick={() => show(!inspect)}
        >
          {inspect ? (
            <>
              <ArrowLeft size={16} aria-hidden /> Back to performance
            </>
          ) : (
            <>
              View {late.length} late replies <ArrowRight size={16} aria-hidden />
            </>
          )}
        </button>
      </div>
    </>
  )
}
