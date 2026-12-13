import { ReviewError } from '@/server/errors'
import { claim, keyFor, list } from '@/storage/records'

type Slot = { id: string; revision: number }

// Run snapshots expire independently. Keep only the opaque operation hash and
// number until the review expires so later briefs cannot reuse an old number.
export async function reserveRevision(review: string, id: string, expires: number) {
  const prefix = keyFor(review, 'report-number:')
  const previous = await list<Slot>(prefix)
  const existing = previous.find((entry) => entry.id === id)
  if (existing) return existing.revision
  const first = previous.reduce((max, row) => Math.max(max, row.revision), 0) + 1
  // Prefix queries can lag. A conditional write is authoritative for each number.
  for (let revision = first; revision < first + 12; revision++) {
    const slot = await claim(prefix + revision, { id, revision }, expires)
    if (slot.value.id === id) return revision
  }
  throw new ReviewError('Several reports were saved at once. Retry this brief.', 'retry')
}
