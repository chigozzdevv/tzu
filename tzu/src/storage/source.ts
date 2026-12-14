import { textPassages } from '@/clauses/parse'
import { getPage } from '@/integrations/confluence/page'
import { ReviewError } from '@/server/errors'
import type { Intake, Review, Source } from '@/shared/review'
import { digest } from '@/storage/digest'
import { getBlob, keyFor } from '@/storage/records'

export function composeSource(documents: Intake['documents'], page?: Source): Source {
  const first = documents[0]
  if (!first) throw new ReviewError('Provide a contract or clause.')
  const passages = [...(page?.passages ?? [])]
  try {
    for (const entry of documents) {
      const next = textPassages(entry.text, entry.title, passages.length)
      if (!next.length) throw Error('No text')
      passages.push(...next)
    }
  } catch {
    throw new ReviewError('Use a shorter, readable section of up to 500 paragraphs.')
  }
  return {
    id: page?.id ?? 'direct',
    title: page?.title ?? first.title,
    space: page?.space ?? '',
    kind: page || documents.length > 1 ? 'combined' : first.kind,
    version: page?.version ?? 1,
    passages,
    digest: digest({ page: page?.digest, documents }),
  }
}
export async function reviewSource(review: Review, offlineOwner?: string) {
  const page = review.page !== 'direct' ? await getPage(review.page, offlineOwner) : undefined
  if (!review.direct && page) return page
  const documents = await getBlob<Intake['documents']>(keyFor(review.id, 'source'))
  return composeSource(documents, page)
}
