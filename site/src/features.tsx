import { type KeyboardEvent, useState } from 'react'
import { useTour } from '@/site/use-tour'
import '@/site/features.css'

import { Picker } from '@/site/picker'
import { stats } from '@/site/stats'
import type { PickerProps } from '@/site/tour'

const { delivery: d, service: s, lease: l } = stats
const steps = [
  ['Review the proposal', 'Proposal'],
  ['Test a counteroffer', 'Offer'],
  ['Prepare a report', 'Report'],
  ['Monitor agreed terms', 'Monitor'],
] as const
const examples = {
  delivery: {
    title: `Can we fix ${d.quantity} more bugs in six weeks?`,
    detail: [
      `With ${d.reserved} bugs already in progress, the team would need ${d.required} fixes. Its best six-week total was ${d.best}.`,
      `Try ${d.offer.quantity} more fixes in ${d.offer.weeks} weeks. Change the quantity or the deadline to see what fits.`,
      'Compare both offers and export the Jira evidence behind your recommendation.',
      `Replay the ${d.required}-fix target against the last six weeks of the Jira snapshot.`,
    ],
  },
  service: {
    title: `Can we resolve ${s.target}% of incidents in a day?`,
    detail: [
      `Only ${s.met} of ${s.total} priority 2 incidents closed within ${s.hours} hours. Inspect the ${s.missed} that ran late.`,
      `Try ${s.offerDays} days, the shortest whole-day deadline that met the target in May 2016.`,
      'Prepare a negotiation brief with resolution times and individual incident records.',
      'Replay May 2016 under the proposed terms and inspect each missed deadline.',
    ],
  },
  lease: {
    title: 'What does the rent increase cost us?',
    detail: [
      `The Cleburne lease raises monthly rent from ${l.previousMonthly} to ${l.monthly}. That adds ${l.increase} over a year.`,
      `Test ${l.offer} per month. That would save ${l.saving} over the scheduled rent.`,
      'Export the monthly figures, annual totals and revised payment terms.',
      'See the next payment due under the lease as of 17 December 2026.',
    ],
  },
}

export function Features({ scenario, onSelect }: PickerProps) {
  const [previewUrl] = useState('/demo.html?tour&scenario=' + scenario)
  const { preview, index, select } = useTour(scenario)
  const example = examples[scenario]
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
        <Picker scenario={scenario} onSelect={onSelect} />
        <h2 id="features-h">{example.title}</h2>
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
          {steps.map(([title], i) => (
            <p key={title} aria-hidden={i !== index}>
              {example.detail[i]}
            </p>
          ))}
        </div>
        <a className="benchmark-source" href="/setup/#sources" target="_blank" rel="noreferrer">
          Data sources ↗
        </a>
      </div>
      <div className="tour-screen" id="review-screen">
        <iframe ref={preview} title="Tzu workspace" src={previewUrl} loading="lazy" />
      </div>
    </div>
  )
}
