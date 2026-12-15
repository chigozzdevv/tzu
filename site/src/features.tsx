import { ChevronDown } from 'lucide-react'
import { type KeyboardEvent, useCallback, useEffect, useRef } from 'react'
import { isView, views } from '@/site/tour'
import { useTour } from '@/site/use-tour'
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
  const frame = useRef<HTMLIFrameElement>(null)
  const show = useCallback((next: number) => {
    frame.current?.contentWindow?.postMessage(views[next], location.origin)
  }, [])
  const activate = (next: number) => {
    if (index === next) show(next)
    else select(next)
  }

  useEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== location.origin) return
      if (event.data === 'ready') show(index)
      if (isView(event.data)) {
        const next = views.indexOf(event.data)
        if (next !== index) select(next)
      }
    }
    window.addEventListener('message', receive)
    show(index)
    return () => window.removeEventListener('message', receive)
  }, [index, select, show])

  function focusStep(next: number) {
    activate(next)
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
        <h2 id="features-h">Inside a support contract renewal</h2>
        <div className="tour-steps">
          {steps.map(([title, detail], i) => (
            <div key={title} className="tour-step">
              <button
                type="button"
                id={'feature-' + i}
                aria-expanded={index === i}
                aria-controls={'detail-' + i + ' review-screen'}
                onClick={() => activate(i)}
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
      <div className="tour-screen" id="review-screen">
        <iframe
          ref={frame}
          title="Tzu workspace"
          src="/demo.html?tour"
          loading="lazy"
          onLoad={() => show(index)}
        />
      </div>
    </div>
  )
}
