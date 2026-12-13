import { ArrowUp, X } from 'lucide-react'
import { useState } from 'react'
import type { Suggestion } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { timestamp } from '@/ui/format'
import type { Actions, Session } from '@/ui/types'

type Props = {
  state: Session
  actions: Actions
  show: (s: Suggestion) => string
  close: () => void
}
export function Chat({ state, actions, show, close }: Props) {
  const [messages, record] = useState<{ question: string; answer: string; id: string }[]>([])
  const [prompt, write] = useState('')
  const { busy, task, error } = useActivity()
  const {
    analysis: { snapshot, settings, id, source },
  } = state
  function send(question: string) {
    task(async () => {
      const action = await actions.ask(question, id)
      const answer = show(action)
      record((old) => [{ question, answer, id: crypto.randomUUID() }, ...old].slice(0, 8))
      write('')
    })
  }
  return (
    <aside className="tc-card tc-chat">
      <div className="tc-row">
        <h2>Ask Tzu</h2>
        <button type="button" className="tc-link" aria-label="Close chat" onClick={close}>
          <X size={18} />
        </button>
      </div>
      <p>
        {settings.scope.customer} · v{source.version} · {timestamp(snapshot.cutoff, snapshot.zone)}{' '}
        {snapshot.zone}
      </p>
      <div className="tc-actions">
        {['What changed?', 'Fastest counteroffer', 'Prepare a brief'].map((q) => (
          <button type="button" key={q} disabled={busy} onClick={() => send(q)}>
            {q}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(prompt)
        }}
      >
        <div className="tc-search">
          <input
            value={prompt}
            aria-label="Ask about this run"
            onChange={(e) => write(e.target.value)}
            placeholder="Show a table or explain a request key"
            maxLength={500}
          />
          <button
            type="submit"
            className="tc-primary"
            disabled={busy || !prompt.trim()}
            aria-label="Ask"
          >
            <ArrowUp size={18} />
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      <div aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className="tc-record">
            <strong>{m.question}</strong>
            <p>{m.answer}</p>
          </div>
        ))}
      </div>
    </aside>
  )
}
