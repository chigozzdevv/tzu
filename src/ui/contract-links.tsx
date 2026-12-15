import { ArrowUpRight, History, RefreshCw, Users } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import type { ReviewData, Source } from '@/shared/review'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'
import { Dialog, More } from '@/ui/overlay'

export function OriginalPage({ source, compact = false }: { source: Source; compact?: boolean }) {
  const { client } = useDesk()
  if (client.local || source.id === 'direct') return null
  return (
    <button
      type="button"
      className={compact ? 'open-page' : 'tc-link original-page'}
      title="Open in Confluence"
      aria-label="Open in Confluence"
      onClick={() => client.open('/wiki/pages/viewpage.action?pageId=' + source.id)}
    >
      {!compact && <span>Open in Confluence</span>}
      <ArrowUpRight size={17} aria-hidden="true" />
    </button>
  )
}

export function ContractLinks({
  data,
  refresh,
  children,
}: {
  data: ReviewData
  refresh?: () => void
  children?: ReactNode
}) {
  const { access, client } = useDesk()
  const [sharing, share] = useState(false)
  const path = reviewPath(data.review.id)
  return (
    <div className="contract-links">
      <button
        className="bare tool"
        type="button"
        title="View contract"
        aria-label="View contract"
        onClick={() => client.navigate(path + '/source')}
      >
        <ArrowUpRight size={19} />
      </button>
      <More>
        {children}
        {refresh && (
          <button type="button" onClick={refresh}>
            <RefreshCw />
            Refresh results
          </button>
        )}
        <button type="button" onClick={() => client.navigate(path + '/history')}>
          <History />
          Review history
        </button>
        {access && data.canEdit && (
          <button type="button" onClick={() => share(true)}>
            <Users />
            {client.local ? 'Manage review' : 'Share review'}
          </button>
        )}
      </More>
      {sharing && <Share data={data} close={() => share(false)} />}
    </div>
  )
}
export function Share({ data, close }: { data: ReviewData; close: () => void }) {
  const { access: Access, client } = useDesk()
  if (!Access) return null
  return (
    <Dialog title={client.local ? 'Manage review' : 'Share review'} close={close}>
      <Access
        archived={!!data.replacedBy}
        client={client}
        review={data.review.id}
        installation={data.installation}
      />
    </Dialog>
  )
}
