import { useState } from 'react'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { maximumDeadline } from '@/engine/schedule'
import type { Run, Terms, Verdict } from '@/engine/types'
import type { Group } from '@/review/evidence'
import { monthlyLines, time } from '@/review/summary'
import type { Tab } from '@/review/tabs'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { clockName, metricName, serviceName } from '@/ui/format'
import { Dialog } from '@/ui/overlay'
import type { Session } from '@/ui/types'

export function ReviewQuery({
  session,
  proposal,
  original,
  locked,
  close,
  go,
  test,
  inspect,
}: {
  session: Session
  proposal: Run
  original: string
  locked: boolean
  close: () => void
  go: (tab: Tab) => void
  test: (next: Terms) => void
  inspect: (row: Verdict, group: Group, ticket?: string) => void
}) {
  const { client } = useDesk()
  const { snapshot, settings, review, id: run } = session.analysis
  const [prompt, write] = useState('')
  const [answer, set] = useState<string[]>([])
  const [preview, prepare] = useState<Terms>()
  const { task, busy, error } = useActivity()
  const { scope } = settings
  function ask() {
    set([])
    prepare(undefined)
    task(async () => {
      const intent = await client.call('chat', { review, run, prompt })
      if (intent.ticket) {
        const ticket = snapshot.tickets.find((t) => t.key === intent.ticket)
        const row = proposal.rows.find((r) => r.id === ticket?.id)
        if (!row || !ticket) throw Error('That request is outside this review.')
        inspect(row, 'all', ticket.key)
        close()
        return
      }
      if (intent.changes?.length) {
        if (locked) throw Error('Only the review owner can test a new deadline before activation.')
        // Isolate the requested change from any automatically suggested offer.
        let next: Terms = { ...proposal.terms, label: 'Counteroffer' }
        const lines = []
        for (const { service, minutes } of intent.changes) {
          const item = next.limits.find((l) => l.service === service)
          if (!item) throw Error('Choose a service in this review.')
          if (minutes > maximumDeadline(next.calendar))
            throw Error('This deadline exceeds the selected working calendar.')
          next = changeLimit(next, service, minutes)
          lines.push(
            serviceName(service, snapshot) + ' · ' + time(item.minutes) + ' → ' + time(minutes),
          )
        }
        const trial = replay(snapshot, next)
        set([...lines, ...monthlyLines([proposal, trial])])
        prepare(next)
        return
      }
      if (intent.view === 'impact') {
        go('Impact')
        close()
        return
      }
      if (intent.tool === 'read_contract') set([original, settings.assumption])
      else if (intent.tool === 'gather_context')
        set([
          scope.project + ' · ' + scope.customer,
          scope.from + ' – ' + scope.through + ' · ' + scope.zone,
          settings.assumption,
          ...snapshot.gaps,
        ])
      else if (intent.tool === 'generate_report') {
        go('Report')
        close()
      } else if (intent.tool === 'optimize') {
        go('Counteroffer')
        close()
      } else if (intent.view === 'changes') {
        const group = intent.group ?? 'missed'
        const row = proposal.rows.find((r) => r.status === group)
        if (!row)
          set([
            group === 'excluded' ? 'No requests were excluded.' : 'No verified missed deadlines.',
          ])
        else {
          inspect(row, group)
          close()
        }
      } else set(monthlyLines([proposal]))
    })
  }
  return (
    <Dialog title="Ask about this review" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask()
        }}
      >
        <small>
          {metricName(proposal.terms)} · {clockName(proposal.terms)} · {snapshot.zone}
        </small>
        <label>
          Find a request, read the clause or test a deadline
          <textarea
            rows={3}
            maxLength={500}
            required
            value={prompt}
            disabled={busy}
            onChange={(e) => {
              set([])
              prepare(undefined)
              write(e.target.value)
            }}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {Array.from(new Set(answer)).map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="actions">
          <button type="button" className="tc-link" onClick={close}>
            Cancel
          </button>
          {preview ? (
            <button
              type="button"
              className="tc-primary"
              onClick={() => {
                test(preview)
                go('Counteroffer')
                close()
              }}
            >
              Test counteroffer
            </button>
          ) : (
            <button type="submit" className="tc-primary" disabled={busy || !prompt.trim()}>
              {busy ? 'Checking…' : 'Ask'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  )
}
