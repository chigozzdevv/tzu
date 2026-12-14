import { useState } from 'react'

import type { ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { entryPath, reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { obligationName } from '@/ui/format'

export function LinkedTerms({ data }: { data: ReviewData }) {
  const { client, reload, items } = useDesk()
  const { error, busy, task } = useActivity()
  const [editing, show] = useState(false)
  const [text, write] = useState('')
  const [operation] = useState(() => crypto.randomUUID())
  const review = data.review.id
  const group = data.link?.agreement ?? review
  const others = items.filter(
    (x) => x.id !== review && (x.link?.agreement ?? x.id) === group && !x.unavailable,
  )
  if (!data.canEdit || client.local) return null
  function link(kind: 'amendment' | 'obligation') {
    task(async () => {
      const next = await client.call('linkReview', {
        review,
        kind,
        digest: data.source.digest,
        version: data.source.version,
        operation,
        ...(kind === 'amendment' && text.trim() ? { text: text.trim() } : {}),
      })
      reload()
      client.navigate(reviewPath(next.review))
    })
  }
  const direct = data.review.page === 'direct'
  return (
    <>
      {others.map((row) => (
        <div className="obligation" key={row.id}>
          <span>
            <strong>{obligationName(row)}</strong>
            <small>{row.watch ? 'Active' : row.changed ? 'Source changed' : 'In review'}</small>
          </span>
          <button type="button" onClick={() => client.navigate(entryPath(row))}>
            Open
          </button>
        </div>
      ))}
      {data.link?.kind === 'amendment' && (
        <button
          className="tc-link"
          type="button"
          onClick={() => client.navigate(reviewPath(data.link?.parent ?? review))}
        >
          Previous terms
        </button>
      )}
      {editing && direct && (
        <label>
          Revised contract wording
          <textarea
            rows={6}
            maxLength={120000}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
        </label>
      )}
      <div className="actions">
        {!data.changed && !editing && (
          <button type="button" disabled={busy} onClick={() => link('obligation')}>
            Add obligation
          </button>
        )}
        {editing && (
          <button type="button" disabled={busy} onClick={() => show(false)}>
            Cancel
          </button>
        )}
        <button
          type="button"
          disabled={busy || (editing && !text.trim())}
          onClick={() => (direct && !editing ? show(true) : link('amendment'))}
        >
          {data.changed ? 'Review updated page' : editing ? 'Review wording' : 'Review amendment'}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
