import { FilePenLine, Plus } from 'lucide-react'
import { useState } from 'react'
import type { ReviewData } from '@/shared/review'
import { useActivity } from '@/ui/activity'
import { entryPath, reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { obligationName } from '@/ui/format'
import { Dialog } from '@/ui/overlay'

export function LinkedTerms({ data, options = false }: { data: ReviewData; options?: boolean }) {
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
      {!options &&
        others.map((row) => (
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
      {!options && data.link?.kind === 'amendment' && (
        <button
          className="tc-link"
          type="button"
          onClick={() => client.navigate(reviewPath(data.link?.parent ?? review))}
        >
          Previous terms
        </button>
      )}
      {editing && direct && (
        <Dialog title="Review amendment" close={() => show(false)}>
          <label>
            Revised contract wording
            <textarea
              rows={6}
              maxLength={120000}
              value={text}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <div className="actions">
            <button type="button" onClick={() => show(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="tc-primary"
              disabled={busy || !text.trim()}
              onClick={() => link('amendment')}
            >
              Review wording
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </Dialog>
      )}
      {(options || data.changed) && (
        <>
          {!data.changed && (
            <button type="button" disabled={busy} onClick={() => link('obligation')}>
              <Plus />
              Add obligation
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (direct ? show(true) : link('amendment'))}
          >
            <FilePenLine />
            {data.changed ? 'Review updated page' : 'Review amendment'}
          </button>
        </>
      )}
      {error && !editing && <p role="alert">{error}</p>}
    </>
  )
}
