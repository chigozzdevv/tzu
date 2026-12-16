import { useEffect, useState } from 'react'
import type { Output } from '@/shared/invoke'
import type { ReaderAccess } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { type Client, reviewPath } from '@/ui/client'

export function Access({
  client,
  review,
  installation,
  archived,
}: {
  archived?: boolean
  client: Client
  review: string
  installation: string
}) {
  const [account, set] = useState('')
  const [readers, update] = useState<Output<'readers'>>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (client.local || archived) return
    let live = true
    void client
      .call('readers', { review })
      .then((rows) => {
        if (live) update(rows)
      })
      .catch(() => {
        if (live) fail(true)
      })
    return () => {
      live = false
    }
  }, [client, review, archived])
  const existing = readers?.find((row) => row.account === account.trim())
  const [grants, grant] = useState<ReaderAccess[]>(['contract', 'evidence'])
  const [confirm, arm] = useState(false)
  const { task, error, note, setNote, busy } = useActivity()
  function change(remove: boolean) {
    task(async () => {
      await client.call('invite', { review, account: account.trim(), remove, grants })
      const others = readers?.filter((row) => row.account !== account.trim()) ?? []
      update(remove ? others : [...others, { account: account.trim(), grants }])
      setNote(remove ? 'Review access removed.' : existing ? 'Access updated.' : 'Reader added.')
      set('')
      grant(['contract', 'evidence'])
    })
  }
  return (
    <div className="share-form">
      {!client.local && !archived && (
        <>
          <p>
            Readers can see the full contract, including costs written into it. Choose what else
            they can see.
          </p>
          <div className="tc-actions">
            {(
              [
                ['evidence', 'Jira evidence'],
                ['finance', 'Saved costs and capacity'],
                ['decisions', 'Decision notes'],
              ] as const
            ).map(([key, label]) => (
              <label className="switch" key={key}>
                <input
                  type="checkbox"
                  checked={grants.includes(key)}
                  disabled={key !== 'evidence' && !grants.includes('evidence')}
                  onChange={(e) =>
                    grant(
                      e.target.checked
                        ? [...grants, key]
                        : key === 'evidence'
                          ? ['contract']
                          : grants.filter((x) => x !== key),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </div>
          <div className="tc-actions">
            <input
              aria-label="Reader account ID"
              list="review-readers"
              disabled={busy || !readers}
              value={account}
              onChange={(e) => {
                const value = e.target.value
                const row = readers?.find((r) => r.account === value.trim())
                if (existing !== row) grant(row?.grants ?? ['contract', 'evidence'])
                set(value)
                setNote('')
              }}
              placeholder="Atlassian account ID"
            />
            <datalist id="review-readers">
              {readers?.map((row) => (
                <option key={row.account} value={row.account} />
              ))}
            </datalist>
            <button type="button" disabled={busy || !account.trim()} onClick={() => change(false)}>
              {existing ? 'Update access' : 'Share review'}
            </button>
            <button type="button" disabled={busy || !existing} onClick={() => change(true)}>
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
      {failed && <p role="alert">Reopen sharing to verify current reader permissions.</p>}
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
    </div>
  )
}
