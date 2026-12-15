import { ChevronDown } from 'lucide-react'
import { type KeyboardEvent, useMemo, useState } from 'react'
import { replay } from '@/engine/replay'
import { counter } from '@/samples/renewal'
import { Brief } from '@/site/brief'
import { Compare, Monitor, Negotiate } from '@/site/screens'
import { support } from '@/site/support'
import { useTour } from '@/site/use-tour'
import { Brand } from '@/ui/brand'
import { period, requestCount } from '@/ui/format'
import '@/ui/base.css'
import '@/ui/workspace.css'
import '@/review/terms.css'
import '@/review/offer.css'
import '@/ui/controls.css'
import '@/site/features.css'

const steps = [
  ['Review the proposal', 'Check the new deadline against past Jira requests before you sign.'],
  [
    'Test a counteroffer',
    'Adjust the deadline for each service. The results and contract wording update together.',
  ],
  ['Prepare a report', 'Export the findings as a PDF for leadership, operations or negotiation.'],
  [
    'Monitor commitments',
    'Turn on alerts for active terms. Tzu checks Jira hourly and flags risks in your inbox.',
  ],
] as const

export function Features() {
  const { layout, index, select } = useTour(steps.length)
  const [terms, change] = useState(counter)
  const offer = useMemo(() => replay(support, terms), [terms])
  const active = index === 3

  function focusStep(next: number) {
    select(next)
    document.getElementById('feature-' + next)?.focus({ preventScroll: true })
  }

  function navigate(event: KeyboardEvent, position: number) {
    const next = new Map([
      ['ArrowUp', (position + steps.length - 1) % steps.length],
      ['ArrowDown', (position + 1) % steps.length],
      ['Home', 0],
      ['End', steps.length - 1],
    ]).get(event.key)
    if (next === undefined) return
    event.preventDefault()
    focusStep(next)
  }
  return (
    <div ref={layout} className="tour-layout">
      <div className="tour-guide">
        <h2 id="features-h">Inside a support renewal</h2>
        <div className="tour-steps">
          {steps.map(([title, detail], i) => (
            <div key={title} className="tour-step">
              <button
                type="button"
                id={'feature-' + i}
                aria-expanded={index === i}
                aria-controls={'detail-' + i + ' review-screen'}
                onClick={() => select(i)}
                onKeyDown={(e) => navigate(e, i)}
              >
                {title}
                <ChevronDown size={17} strokeWidth={1.7} aria-hidden />
              </button>
              <p id={'detail-' + i} hidden={index !== i}>
                {detail}
              </p>
            </div>
          ))}
        </div>
      </div>
      <section
        className="tc-app desk tour-screen"
        id="review-screen"
        aria-labelledby={'feature-' + index}
      >
        <div className="tour-head">
          <Brand />
          <strong>{active ? 'Support agreement' : 'Support renewal'}</strong>
          <span className="tour-status" data-active={active}>
            {active ? 'Active' : 'In review'}
          </span>
          <span className="tour-date">
            {period(support.from)} · {requestCount(support.tickets.length)}
          </span>
        </div>
        <div className="tour-view" hidden={index !== 0}>
          <Compare offer={offer} edit={() => focusStep(1)} />
        </div>
        <div className="tour-view" hidden={index !== 1}>
          <Negotiate offer={offer} change={change} />
        </div>
        <div className="tour-view" hidden={index !== 2}>
          <Brief offer={offer} />
        </div>
        <div className="tour-view" hidden={!active}>
          <Monitor />
        </div>
      </section>
    </div>
  )
}
