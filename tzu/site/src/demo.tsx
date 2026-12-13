import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Brand } from '@/ui/brand'
import { Sample } from '@/ui/sample'
import '@/ui/base.css'
import '@/ui/review.css'

const steps = [
  'Select the ten requests that left coverage. All are Integrations requests.',
  'Return to Comparison and open the two new misses. Look for the counted public reply.',
  'Open Find a counteroffer. Choose the fastest option that retains Integrations and run the comparison.',
  'Open Reports to create a negotiation brief. You can export the fictional results as a PDF.',
]
function Demo() {
  const [step, advance] = useState(0)
  return (
    <div className="tc-app">
      <div className="tc-bar-top">
        <Brand />
        <a href="/" className="tc-link">
          Exit demo
        </a>
      </div>
      <main className="tc-main">
        {step < steps.length && (
          <div className="tc-card" style={{ marginBottom: 24 }}>
            <div className="tc-row">
              <strong>
                Walkthrough · {step + 1} of {steps.length}
              </strong>
              <button className="tc-link" type="button" onClick={() => advance(steps.length)}>
                Hide guide
              </button>
            </div>
            <p>{steps[step]}</p>
            <div className="tc-actions">
              {step > 0 && (
                <button type="button" onClick={() => advance(step - 1)}>
                  Previous step
                </button>
              )}
              <button type="button" className="tc-primary" onClick={() => advance(step + 1)}>
                {step === steps.length - 1 ? 'Finish guide' : 'Next step'}
              </button>
            </div>
          </div>
        )}
        <Sample />
      </main>
    </div>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<Demo />)
