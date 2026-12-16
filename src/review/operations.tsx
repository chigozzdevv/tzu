import { type ReactNode, useEffect, useState } from 'react'
import type { Feed, Receipt } from '@/shared/operations'
import { money } from '@/shared/portfolio'
import { useActivity } from '@/ui/activity'
import { useDesk } from '@/ui/desk'
import { period, timestamp } from '@/ui/format'

function Source({ receipt, zone }: { receipt: Receipt; zone: string }) {
  const { data, issued } = receipt
  return (
    <div className="obligation">
      <span>
        <strong>
          {data.source === 'gusto'
            ? 'Gusto payroll'
            : data.source === 'timesheet'
              ? 'Deputy approved time'
              : 'Deputy published shifts'}{' '}
          · {period(data.month)}
        </strong>
        {data.source === 'gusto' && (
          <small>
            {money(data.gross / 100, 'USD')} gross + {money(data.taxes / 100, 'USD')} employer taxes
          </small>
        )}
        <small>
          {data.count} {data.count === 1 ? 'record' : 'records'} · Synced {timestamp(issued, zone)}
        </small>
      </span>
      <b>
        {data.source === 'gusto' ? money((data.gross + data.taxes) / 100, 'USD') : data.hours + 'h'}
      </b>
    </div>
  )
}

export function usePayroll(review?: string, automatic = false) {
  const { client } = useDesk()
  const [feed, set] = useState<Feed | null>()
  const { task, busy, error } = useActivity()
  const [loading, wait] = useState(!!review && automatic && !client.local)
  const [failed, failure] = useState(false)
  useEffect(() => {
    if (!review || client.local || !automatic) return
    let live = true
    void client
      .call('readFeed', { review })
      .then(
        (result) => {
          if (live) set(result)
        },
        () => {
          if (live) failure(true)
        },
      )
      .finally(() => {
        if (live) wait(false)
      })
    return () => {
      live = false
    }
  }, [review, automatic, client])
  function update(value: Feed | null | undefined) {
    failure(false)
    set(value)
  }
  return { feed, update, loading, failed, busy, task, error }
}

type Props = {
  review: string
  zone: string
  team?: string
  delivery?: boolean
  children?: (feed: Feed) => ReactNode
}

export function PayrollSettings({
  review,
  zone,
  team,
  delivery,
  state,
  children,
}: Props & { state: ReturnType<typeof usePayroll> }) {
  const { client } = useDesk()
  const { feed, update: set, busy, task, error } = state
  const [disconnect, confirm] = useState(false)
  const [open, reveal] = useState(false)
  if (client.local) return null
  const refresh = () =>
    task(async () => {
      set(undefined)
      confirm(false)
      set(await client.call('readFeed', { review }))
    })
  return (
    <details
      className="adjust operations"
      onToggle={(e) => {
        if (e.target === e.currentTarget) reveal(e.currentTarget.open)
        if (
          e.target === e.currentTarget &&
          e.currentTarget.open &&
          feed === undefined &&
          !state.loading
        )
          void refresh()
      }}
    >
      <summary>{delivery ? 'Connect evidence sources' : 'Payroll and shifts'}</summary>
      {open && feed === null && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const connect = {
              team: String(form.get('team')).trim(),
              publicKey: String(form.get('key')).trim(),
            }
            void task(async () =>
              set(await client.call('changeFeed', { review, previous: null, connect })),
            )
          }}
        >
          <p>
            {delivery
              ? 'Use your company runner for Bitbucket, Gusto or Deputy. Only totals reach this review.'
              : 'Connect Gusto or Deputy through your company’s sync runner. Only totals reach this review.'}
          </p>
          <div className="tc-fields">
            <label>
              Team
              <input name="team" defaultValue={team} required maxLength={100} />
            </label>
            <label>
              Runner public key
              <input
                name="key"
                autoComplete="off"
                required
                pattern="[a-zA-Z0-9_\-]{43}"
                maxLength={43}
              />
            </label>
          </div>
          <small>
            Generate the public key with <code>npm run operations -- keygen</code>. Keep provider
            tokens on the runner.
          </small>
          <button type="submit" disabled={busy}>
            Connect
          </button>
        </form>
      )}
      {feed && (
        <>
          <div className="tc-row">
            <strong>{feed.team}</strong>
            <button type="button" disabled={busy} onClick={refresh}>
              Refresh totals
            </button>
          </div>
          {feed.repository && delivery && (
            <small>
              Bitbucket · {feed.repository.data.project} · Synced{' '}
              {timestamp(feed.repository.issued, zone)}
            </small>
          )}
          {delivery && (
            <small>
              Run <code>npm run operations -- bitbucket {team || 'PROJECT'} --send</code> on the
              paired runner. Keep the repository token there.
            </small>
          )}
          {!feed.receipts.length && !feed.repository && (
            <small>
              Waiting for the first sync. Set TZU_PAIRING on the runner using this code.
            </small>
          )}
          {feed.receipts.map((receipt) => (
            <Source key={receipt.data.source} receipt={receipt} zone={zone} />
          ))}
          {feed.receipts.length > 0 && children?.(feed)}
          <details open={!feed.receipts.length && !feed.repository}>
            <summary>Connection settings</summary>
            <label>
              Pairing code
              <input readOnly value={feed.pairing} onFocus={(e) => e.currentTarget.select()} />
            </label>
            {disconnect && (
              <small>
                This clears synced totals and stops new imports. Saved estimates and confirmed
                results stay in history.
              </small>
            )}
            <div className="tc-actions">
              {disconnect && (
                <button type="button" disabled={busy} onClick={() => confirm(false)}>
                  Cancel
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!disconnect) return confirm(true)
                  void task(async () => {
                    set(await client.call('changeFeed', { review, previous: feed.connection }))
                    confirm(false)
                  })
                }}
              >
                {disconnect ? 'Confirm disconnect' : 'Disconnect'}
              </button>
            </div>
          </details>
        </>
      )}
      {busy && <small role="status">Checking connection…</small>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={refresh}>
            Refresh
          </button>
        </p>
      )}
    </details>
  )
}
