import type { ReactNode } from 'react'
import { Spinner } from '@/ui/spinner'

export type NoteStatus = { pending: boolean; problem?: string; retry: () => void }

export function ReviewNote({
  text,
  status,
  children,
}: {
  text?: string
  status?: NoteStatus
  children?: ReactNode
}) {
  if (!text && !status?.pending && !status?.problem) return null
  return (
    <div className="review-note" aria-live="polite">
      {status?.pending ? (
        <Spinner label="Preparing summary" />
      ) : status?.problem ? (
        <div role="status" className="note-error">
          {status.problem}
          <button type="button" className="tc-link" onClick={status.retry}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <p>{text}</p>
          {children}
        </>
      )}
    </div>
  )
}
