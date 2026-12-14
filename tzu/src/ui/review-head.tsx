import { ArrowLeft, ChevronRight, Copy, MessageCircle } from 'lucide-react'
import { useActivity } from '@/ui/activity'
import { period, requestCount, timestamp } from '@/ui/format'
import type { Actions, Session } from '@/ui/types'

type Props = {
  state: Session
  title: string
  back?: () => void
  sample: boolean
  actions: Actions
  chat: boolean
  toggleChat: (value: boolean) => void
  month: string
  choose: (month: string) => void
  passage?: string
}
export function ReviewHead({
  title,
  back,
  state,
  sample,
  actions,
  chat,
  toggleChat,
  month,
  choose,
  passage,
}: Props) {
  const { analysis, results } = state
  const { settings, snapshot } = analysis
  const before = results[0]
  const { note, error, task, setNote } = useActivity()
  if (!before) return null
  return (
    <header className="tc-head">
      <div className="tc-crumb">
        {back && (
          <>
            <button type="button" className="tc-link" onClick={back}>
              <ArrowLeft size={15} />
              {sample ? 'Back' : 'Contract'}
            </button>
            <ChevronRight size={14} />
          </>
        )}
        {sample ? 'Fictional sample' : 'Private review'} · v{analysis.source.version}
      </div>
      <div className="tc-row">
        <h1>{title}</h1>
        <div className="tc-actions">
          {actions.copy && (
            <button
              type="button"
              onClick={() =>
                task(async () => {
                  await actions.copy?.(analysis.id)
                  setNote('Protected link copied.')
                })
              }
            >
              <Copy size={15} />
              Copy link
            </button>
          )}
          <button type="button" aria-pressed={chat} onClick={() => toggleChat(!chat)}>
            <MessageCircle size={16} />
            Ask Tzu
          </button>
        </div>
      </div>
      <div className="tc-row tc-meta">
        <span>
          {requestCount(snapshot.tickets.length)} · {snapshot.zone} · 24/7 ·{' '}
          {settings.scope.project}
        </span>
        <select
          value={month}
          aria-label="Observation month"
          onChange={(e) => {
            choose(e.target.value)
          }}
        >
          {before.monthly.map((r) => (
            <option key={r.month} value={r.month}>
              {period(r.month)}
            </option>
          ))}
        </select>
      </div>
      <details>
        <summary>Source and assumptions</summary>
        <p>
          {settings.passage} · {passage} {settings.assumption}
        </p>
        <p>
          Cutoff {timestamp(snapshot.cutoff, snapshot.zone)} · {snapshot.zone}
        </p>
        <p>
          Run {analysis.id} · Review {analysis.review}
        </p>
        {sample ? (
          <p>Fictional data stays in this tab. Refreshing clears the sample history.</p>
        ) : (
          <p>Evidence expires {timestamp(state.expires, snapshot.zone)}.</p>
        )}
      </details>
      {note && <p role="status">{note}</p>}
      {error && <p role="alert">{error}</p>}
    </header>
  )
}
