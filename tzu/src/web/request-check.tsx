import { useState } from 'react'
import type { Output } from '@/shared/invoke'
import { useActivity } from '@/ui/activity'
import type { Client } from '@/web/client'

type Props = {
  review: string
  client: Client
  choose: (request: Output<'probe'>) => void
}

export function RequestCheck({ review, client, choose }: Props) {
  const [key, setKey] = useState('')
  const [rows, load] = useState<Output<'examples'>>()
  const [item, show] = useState<Output<'probe'>>()
  const { busy, task, error, note, setNote } = useActivity()
  const project = key.trim().toUpperCase()
  const isProject = /^[A-Z][A-Z0-9_]{0,30}$/.test(project)
  function find() {
    task(async () => {
      show(undefined)
      load(undefined)
      load(await client.call('examples', { review, ...(isProject ? { project } : {}) }))
    })
  }
  function check(text: string) {
    const key = text.trim().toUpperCase()
    show(undefined)
    setKey(key)
    task(async () => show(await client.call('probe', { review, key })))
  }
  return (
    <details
      className="tc-record"
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          show(undefined)
          load(undefined)
        }
      }}
    >
      <summary>Check access to a service request</summary>
      <p>
        Inspect a request before collecting evidence. This check saves no comments or author list.
      </p>
      <form
        className="tc-actions"
        onSubmit={(e) => {
          e.preventDefault()
          if (isProject) find()
          else check(key)
        }}
      >
        <input
          aria-label="Request key to check"
          placeholder="HELP or HELP-12"
          value={key}
          disabled={busy}
          onChange={(e) => {
            show(undefined)
            load(undefined)
            setKey(e.target.value)
          }}
        />
        <button type="submit" disabled={busy || !key.trim() || isProject}>
          Check request
        </button>
        <button type="button" disabled={busy} onClick={find}>
          {isProject ? 'Find project requests' : 'Find recent requests'}
        </button>
      </form>
      {rows && !rows.length && (
        <p>
          No requests returned in this sample. Enter a service project key or a known request key.
        </p>
      )}
      {rows && (
        <div className="tc-actions">
          {rows.map((row) => (
            <button key={row.key} type="button" disabled={busy} onClick={() => check(row.key)}>
              {row.key} · {new Date(row.created).toISOString().slice(0, 10)}
            </button>
          ))}
        </div>
      )}
      {busy && <p role="status">Checking Jira and Service Management…</p>}
      {item && (
        <div>
          <p>
            {item.key} · Request type {item.service} · Created{' '}
            {new Date(item.created).toISOString()}
          </p>
          <p>
            Reporter comments {item.customer} · Internal notes {item.internal} · Other public
            replies {item.publicReplies} · Unidentified authors {item.unidentified}
          </p>
          {item.authors.length > 0 ? (
            <>
              <p>
                Public author IDs, up to 50. Check each role against the historical roster before
                adding support or bot IDs below.
              </p>
              <ul>
                {item.authors.map((id) => (
                  <li key={id}>
                    <code>{id}</code>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>
              No identifiable public replies from anyone other than the reporter. This alone cannot
              establish a miss.
            </p>
          )}
          <div className="tc-actions">
            <button
              type="button"
              onClick={() => client.open('/browse/' + encodeURIComponent(item.key))}
            >
              Open request in Jira
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                task(async () => {
                  choose(item)
                  setNote(
                    'Filled the project, request key and creation month. Verify the customer and support roster below.',
                  )
                })
              }
            >
              Use for single request
            </button>
          </div>
          {note && <p role="status">{note}</p>}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}
