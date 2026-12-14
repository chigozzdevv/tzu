import { ArrowLeft } from 'lucide-react'
import { createContext, type ReactNode, useContext } from 'react'
import type { Entry } from '@/shared/portfolio'
import type { Client } from '@/ui/client'

type Desk = {
  client: Client
  items: Entry[]
  reload: () => void
  back: () => void
  saved: (next: string) => void
  path: string
  tabs: Map<string, string>
}
export const DeskContext = createContext<Desk | null>(null)
export function useDesk() {
  const desk = useContext(DeskContext)
  if (!desk) throw Error('Open the Tzu workspace.')
  return desk
}
export function Heading({
  title,
  status,
  children,
  onBack,
  onTitle,
}: {
  title: string
  status?: string
  children?: ReactNode
  onBack?: () => void
  onTitle?: () => void
}) {
  const { back } = useDesk()
  return (
    <div className="page-head">
      <button
        type="button"
        className="bare back"
        aria-label="Back"
        title="Back"
        onClick={onBack ?? back}
      >
        <ArrowLeft size={21} strokeWidth={2} aria-hidden="true" />
      </button>
      <div className="page-title">
        <h1>{title}</h1>
        {status && (
          <span className={'stage' + (status === 'Active' ? ' active' : '')}>{status}</span>
        )}
      </div>
      {onTitle && (
        <button type="button" className="tc-link details-link" onClick={onTitle}>
          Contract details
        </button>
      )}
      {children}
    </div>
  )
}
