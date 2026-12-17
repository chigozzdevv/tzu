import { useEffect, useState } from 'react'
import type { Notice } from '@/shared/portfolio'
import { useActivity } from '@/ui/activity'
import { reviewPath } from '@/ui/client'
import { Heading, useDesk } from '@/ui/desk'

export function Inbox() {
  const { client, reload, items } = useDesk()
  const [only, filter] = useState(false)
  const { busy, task, error } = useActivity()
  const [details, setDetails] = useState<Map<string, Notice>>(new Map())
  useEffect(() => {
    let current = true
    setDetails(new Map())
    async function verify() {
      for (const item of items) {
        if (!current) return
        if (!item.notices?.some((n) => n.event === 'service' || n.event === 'delivery')) continue
        const rows = await client.call('alertDetails', { review: item.id }).catch(() => [])
        if (current && rows.length)
          setDetails((previous) => {
            const next = new Map(previous)
            for (const row of rows) next.set(row.id, row)
            return next
          })
      }
    }
    function hide() {
      if (!document.hidden) return
      current = false
      setDetails(new Map())
    }
    if (!document.hidden) void verify()
    document.addEventListener('visibilitychange', hide)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', hide)
    }
  }, [client, items])
  const alerts = items
    .flatMap((item) =>
      (item.notices ?? []).map((notice) => ({
        ...(details.get(notice.id) ?? notice),
        read: notice.read,
        title: item.title,
      })),
    )
    .sort((a, b) => b.created - a.created)
  const unread = alerts.filter((n) => !n.read)
  const visible = only ? unread : alerts
  function mark(rows: Notice[], open = false) {
    task(async () => {
      for (const review of new Set(rows.filter((r) => !r.read).map((r) => r.review))) {
        await client.call('readAlerts', {
          review,
          ids: rows.filter((r) => !r.read && r.review === review).map((r) => r.id),
        })
      }
      reload()
      if (open && rows[0] && !items.find((i) => i.id === rows[0]?.review)?.unavailable)
        client.navigate(reviewPath(rows[0].review) + '/active')
    })
  }
  return (
    <>
      <Heading title="Inbox" />
      {!!alerts.length && (
        <div className="tc-row mail-actions">
          <div className="tc-actions">
            <button
              type="button"
              className="bare"
              aria-pressed={!only}
              onClick={() => filter(false)}
            >
              All
            </button>
            <button type="button" className="bare" aria-pressed={only} onClick={() => filter(true)}>
              Unread {unread.length || ''}
            </button>
          </div>
          {!!unread.length && (
            <button className="tc-link" type="button" disabled={busy} onClick={() => mark(unread)}>
              Mark all as read
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {visible.length ? (
        visible.map((n) => (
          <button
            type="button"
            className={'bare mail-item' + (n.read ? '' : ' unread')}
            key={n.id}
            disabled={busy}
            onClick={() => mark([n], true)}
          >
            <span>
              {n.message}
              <small>
                {n.title} · {n.detail}
              </small>
            </span>
            <small>
              {new Date(n.created).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </small>
          </button>
        ))
      ) : (
        <div className="blank">
          <h2>{only ? 'No unread alerts' : 'No alerts yet'}</h2>
        </div>
      )}
    </>
  )
}
