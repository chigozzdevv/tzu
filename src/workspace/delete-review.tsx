import { useId } from 'react'
import { useActivity } from '@/ui/activity'
import { type Deletion, useDesk } from '@/ui/desk'
import { Dialog } from '@/ui/overlay'

export function DeleteReview({
  review,
  close,
  deleted,
}: {
  review: Deletion
  close: () => void
  deleted: () => void
}) {
  const { client } = useDesk()
  const { busy, task, error } = useActivity()
  const id = useId()
  function confirm() {
    task(async () => {
      const result = await client.call('remove', { review: review.id })
      if (!result.removed) throw Error('Could not delete the review. Please try again.')
      deleted()
    })
  }
  return (
    <Dialog title="Delete review?" close={close} busy={busy} description={id}>
      <div id={id} className="delete-review">
        <strong>
          {review.title}
          {review.detail && ' · ' + review.detail}
        </strong>
        <p>
          {review.active && 'Monitoring and alerts will stop. '}
          Everyone will lose access to this review. This cannot be undone.
        </p>
        {!client.local && <p>Confluence pages and Jira work items will stay intact.</p>}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="tc-actions actions">
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        <button type="button" className="delete-confirm" disabled={busy} onClick={confirm}>
          {busy ? 'Deleting…' : 'Delete review'}
        </button>
      </div>
    </Dialog>
  )
}
