import { useState } from 'react'
import { useActivity } from '@/ui/activity'
import { type Client, reviewPath } from '@/ui/client'

export function Access({
  client,
  review,
  installation,
}: {
  client: Client
  review: string
  installation: string
}) {
  const [account, set] = useState('')
  const [confirm, arm] = useState(false)
  const { task, error, note, setNote, busy } = useActivity()
  function change(remove: boolean) {
    task(async () => {
      await client.call('invite', { review, account: account.trim(), remove })
      setNote(remove ? 'Review access removed.' : 'Reader added.')
      set('')
    })
  }
  return (
    <details className="tc-card">
      <summary>{client.local ? 'Remove review' : 'Reader access and removal'}</summary>
      {!client.local && (
        <>
          <p>
            Readers can see the contract text. They need their own access to linked Confluence pages
            and Jira requests. Reports stay private.
          </p>
          <div className="tc-actions">
            <input
              aria-label="Reader account ID"
              value={account}
              onChange={(e) => set(e.target.value)}
              placeholder="Atlassian account ID"
            />
            <button type="button" disabled={busy || !account.trim()} onClick={() => change(false)}>
              Add reader
            </button>
            <button type="button" disabled={busy || !account.trim()} onClick={() => change(true)}>
              Remove reader
            </button>
            <button
              type="button"
              className="tc-link"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  await navigator.clipboard.writeText(
                    client.origin + '/apps/' + installation + reviewPath(review),
                  )
                  setNote('Review link copied.')
                })
              }
            >
              Copy review link
            </button>
          </div>
        </>
      )}
      {note && <p role="status">{note}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="tc-record">
        {confirm ? (
          <>
            <p>
              Remove access immediately and queue the review for erasure? This cannot be undone.
            </p>
            <div className="tc-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  task(async () => {
                    await client.call('remove', { review })
                    client.navigate('/')
                  })
                }
              >
                Confirm removal
              </button>
              <button type="button" onClick={() => arm(false)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="tc-link" onClick={() => arm(true)}>
            Remove this review
          </button>
        )}
      </div>
    </details>
  )
}
