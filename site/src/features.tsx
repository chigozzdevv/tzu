import type { KeyboardEvent } from 'react'
import { useTour } from '@/site/use-tour'
import '@/site/features.css'

const steps = [
  [
    'Review the proposal',
    'Proposal',
    'A two-hour reply deadline would have put just 76 of 100 replies on time. The target is 95.',
  ],
  [
    'Test a counteroffer',
    'Offer',
    'Try 3 hours for Core and 4 for Integrations. See how changing either deadline affects the result.',
  ],
  [
    'Prepare a report',
    'Report',
    'Compare the terms in a private report and export the findings as a PDF.',
  ],
  [
    'Monitor the current agreement',
    'Monitor',
    'The current agreement still allows 4 hours for both services. Check late replies while you negotiate the renewal.',
  ],
] as const

export function Features() {
  const { preview, index, select } = useTour()

  function navigate(event: KeyboardEvent, position: number) {
    const count = steps.length
    const next = {
      ArrowUp: (position + count - 1) % count,
      ArrowLeft: (position + count - 1) % count,
      ArrowDown: (position + 1) % count,
      ArrowRight: (position + 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    select(next)
    document.getElementById('feature-' + next)?.focus({ preventScroll: true })
  }

  return (
    <div className="tour-layout">
      <div className="tour-guide">
        <h2 id="features-h">Inside a support contract renewal</h2>
        <fieldset className="tour-steps" aria-label="Product tour">
          {steps.map(([title, short], i) => (
            <button
              key={title}
              type="button"
              id={'feature-' + i}
              aria-label={title}
              aria-pressed={index === i}
              aria-controls="review-screen"
              onClick={() => select(i)}
              onKeyDown={(e) => navigate(e, i)}
            >
              <span>{title}</span>
              <span>{short}</span>
            </button>
          ))}
        </fieldset>
        <div className="tour-description" aria-live="polite">
          {steps.map(([title, , detail], i) => (
            <p key={title} aria-hidden={i !== index}>
              {detail}
            </p>
          ))}
        </div>
      </div>
      <div className="tour-screen" id="review-screen">
        <iframe ref={preview} title="Tzu workspace" src="/demo.html?tour" loading="lazy" />
      </div>
    </div>
  )
}
