import { rovoIcon } from '@atlaskit/logo/raw-icons'
import { ArrowUpRight } from 'lucide-react'
import { type KeyboardEvent, useState } from 'react'
import tzuIcon from '@/brand/tzu-icon.svg?no-inline'
import { Picker } from '@/site/picker'
import { answers } from '@/site/rovo-replies'
import { type PickerProps, sandboxUrl } from '@/site/tour'
import '@/site/rovo.css'

export function Rovo({ scenario, onSelect }: PickerProps) {
  const replies = answers(scenario)
  const [active, select] = useState('Counteroffer')

  function navigate(event: KeyboardEvent, index: number) {
    const count = replies.length
    const next = {
      ArrowDown: (index + 1) % count,
      ArrowUp: (index + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key]
    const reply = next === undefined ? undefined : replies[next]
    if (!reply) return
    event.preventDefault()
    select(reply.view)
    document.getElementById('ask-' + reply.view)?.focus()
  }

  return (
    <div className="rovo-layout">
      <div>
        <h2 id="rovo-h">
          Ask Tzu in Rovo
          <sup className="tm" aria-hidden>
            TM
          </sup>
        </h2>
        <p className="rovo-lead">Explore example conversations.</p>
        <Picker scenario={scenario} onSelect={onSelect} />
        <div
          className="rovo-actions"
          role="tablist"
          aria-label="Rovo tools"
          aria-orientation="vertical"
        >
          {replies.map(({ view, label, icon: Icon }, index) => (
            <button
              key={view}
              id={'ask-' + view}
              type="button"
              role="tab"
              aria-selected={active === view}
              aria-controls={'reply-' + view}
              tabIndex={active === view ? 0 : -1}
              onClick={() => select(view)}
              onKeyDown={(event) => navigate(event, index)}
            >
              <Icon aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="rovo-chat">
        <div className="rovo-brand">
          <img src={rovoIcon} alt="" width="26" height="26" loading="lazy" />
          Rovo
        </div>
        <div className="rovo-thread">
          {replies.map(({ view, question, answer, link, tool }) => (
            <div
              key={view}
              role="tabpanel"
              id={'reply-' + view}
              aria-labelledby={'ask-' + view}
              aria-hidden={active !== view}
            >
              <p className="rovo-question">{question}</p>
              <div className="rovo-agent">
                <img src={tzuIcon} width="26" height="26" alt="" loading="lazy" />
                Tzu <code>{tool}</code>
              </div>
              {answer}
              <a href={sandboxUrl(scenario, view)}>
                {link}
                <ArrowUpRight size={16} aria-hidden />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
