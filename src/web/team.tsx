import { useEffect, useState } from 'react'
import type { Output } from '@/shared/invoke'
import { useActivity } from '@/ui/activity'
import type { Client } from '@/ui/client'

type Props = {
  client: Client
  review: string
  project: string
  initial?: string[]
  bots?: string[]
  discover?: boolean
}
export function Team({ client, review, project, initial, bots, discover }: Props) {
  const [rows, show] = useState<Output<'authors'>>()
  const [selected, update] = useState(initial ?? [])
  const [manual, edit] = useState(false)
  const [finding, setFinding] = useState(false)
  const { busy, error, task } = useActivity()
  useEffect(() => {
    if (!discover || !project || initial?.length) return
    let live = true
    setFinding(true)
    // Jira can identify likely authors, but only the reviewer can vouch for their role.
    void client
      .call('authors', { review, project })
      .then((result) => {
        if (!live) return
        show(result)
        if (!result.length) edit(true)
      })
      .catch(() => {
        /* The manual lookup remains available for a retry. */
      })
      .finally(() => {
        if (live) setFinding(false)
      })
    return () => {
      live = false
    }
  }, [client, review, project, initial?.length, discover])
  const find = () =>
    task(async () => {
      const result = await client.call('authors', { review, project })
      show(result)
      if (!result.length) edit(true)
    })
  return (
    <div className="team">
      <div className="tc-row">
        <h3>
          Support team{' '}
          {selected.filter(Boolean).length
            ? '· ' + selected.filter(Boolean).length + ' selected'
            : ''}
        </h3>
        <button
          className="tc-link"
          type="button"
          disabled={busy || finding || !project}
          onClick={find}
        >
          {busy || finding ? 'Finding authors…' : rows ? 'Refresh responders' : 'Choose responders'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows && (
        <small>
          {rows.length
            ? 'Select verified support staff. Unconfirmed authors stay unverified.'
            : 'No recent public reply authors found.'}
        </small>
      )}
      {!!rows?.length && (
        <div className="tc-fields">
          {rows.map((person) => (
            <label className="tc-check" key={person.id}>
              <input
                type="checkbox"
                disabled={person.automated}
                checked={selected.includes(person.id)}
                onChange={(e) =>
                  update(
                    e.target.checked
                      ? [...selected, person.id]
                      : selected.filter((id) => id !== person.id),
                  )
                }
              />
              {person.name}
              {person.automated ? ' · App' : ''}
            </label>
          ))}
        </div>
      )}
      <details className="adjust" open={manual} onToggle={(e) => edit(e.currentTarget.open)}>
        <summary>Enter account IDs</summary>
        <div className="tc-fields">
          <label>
            Support account IDs
            <input
              onInvalid={() => edit(true)}
              name="support"
              required
              value={selected.join(', ')}
              onChange={(e) => update(e.target.value.split(/,\s*/))}
              placeholder="Comma separated"
            />
          </label>
          <label>
            Bot account IDs
            <input name="bots" defaultValue={bots?.join(', ')} placeholder="Optional" />
          </label>
        </div>
      </details>
    </div>
  )
}
