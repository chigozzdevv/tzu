import { useState } from 'react'
import type { Snapshot, Ticket } from '@/engine/types'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { timestamp } from '@/ui/format'
import { Dialog } from '@/ui/overlay'

export type Verification = { review: string; run?: string; queued?: () => void }
export function Verify({
  scope,
  snapshot,
  ticket,
}: {
  scope: Verification
  snapshot: Snapshot
  ticket: Ticket
}) {
  const { client, reload } = useDesk()
  const { busy, error, task } = useActivity()
  const [open, show] = useState(false)
  const { review, run } = scope
  const events = ticket.events.filter(
    (e) => e.kind === 'unknown' && e.at >= ticket.created && e.at <= snapshot.cutoff,
  )
  function save(form: HTMLFormElement) {
    const fields = new FormData(form)
    const event = String(fields.get('event'))
    task(async () => {
      const saved = await client.call('correct', {
        review,
        ...(run ? { run } : {}),
        snapshot: snapshot.id,
        ticket: ticket.id,
        reason: String(fields.get('reason')),
        reference: String(fields.get('reference')),
        ...(event !== 'none' ? { event } : {}),
      })
      show(false)
      if (run) {
        reload()
        client.navigate(reviewPath(review, saved.id))
      } else scope.queued?.()
    })
  }
  return (
    <>
      <button type="button" className="tc-link" onClick={() => show(true)}>
        Verify first reply
      </button>
      {open && (
        <Dialog
          title={'Verify ' + ticket.key}
          close={() => {
            if (!busy) show(false)
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              save(e.currentTarget)
            }}
          >
            <p>
              Check the public replies in Jira through {timestamp(snapshot.cutoff, snapshot.zone)} (
              {snapshot.zone}).
            </p>
            <label>
              Which unverified reply came from support?
              <select name="event" defaultValue="" required>
                <option value="" disabled>
                  Choose a finding
                </option>
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {timestamp(e.at, snapshot.zone)} · #{e.id}
                  </option>
                ))}
                <option value="none">
                  {events.length
                    ? 'None came from support'
                    : 'No public support reply by the cutoff'}
                </option>
              </select>
            </label>
            <label>
              Evidence reference
              <input
                name="reference"
                required
                minLength={2}
                maxLength={140}
                defaultValue={ticket.key}
              />
            </label>
            <label>
              Reason
              <textarea name="reason" required minLength={4} maxLength={400} rows={2} />
            </label>
            <small>
              {run
                ? 'The original results will stay in History.'
                : 'This check applies for up to seven days or until the request changes.'}
            </small>
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button type="button" disabled={busy} onClick={() => show(false)}>
                Cancel
              </button>
              <button type="submit" className="tc-primary" disabled={busy}>
                {run ? 'Recalculate' : 'Verify and check'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
