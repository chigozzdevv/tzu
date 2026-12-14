import { ArrowUpRight } from 'lucide-react'
import type { ReviewData, Source } from '@/shared/review'
import { reviewPath } from '@/ui/client'
import { useDesk } from '@/ui/desk'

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

export function ContractLinks({ data }: { data: Pick<ReviewData, 'review' | 'source'> }) {
  const { client } = useDesk()
  return (
    <div className="contract-links">
      <button type="button" onClick={() => client.navigate(reviewPath(data.review.id) + '/source')}>
        View contract
      </button>
      <OriginalPage source={data.source} compact />
    </div>
  )
}
