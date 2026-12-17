import { kvs } from '@forge/kvs'
import type { Reading } from '@/shared/insights'
import type { Inquiry } from '@/shared/investigation'
import type { Review, Source } from '@/shared/review'
import { digest } from '@/storage/digest'
import { keyFor, ttl } from '@/storage/records'

export const inquiryKey = (review: string, inquiry: string) => keyFor(review, 'inquiry:' + inquiry)
export type Plan = Inquiry & {
  term?: import('@/shared/insights').Obligation
  source: string
  reference?: { start: number; length: number }
}
export async function planWork(review: Review, source: Source, reading: Reading) {
  for (const t of reading.terms) {
    if (t.kind !== 'delivery' || !t.work) continue
    const { planTitle, ...work } = t.work
    const start = planTitle
      ? source.passages.find((p) => p.id === t.passage)?.text.indexOf(planTitle)
      : undefined
    const plan: Plan = {
      source: source.digest,
      passage: t.passage,
      work,
      ...(planTitle &&
        start !== undefined &&
        start >= 0 && { reference: { start, length: planTitle.length } }),
      ...(t.due && { due: t.due }),
      ...(t.question && { condition: true }),
    }
    const { chart: _chart, ...terms } = work
    const inquiry = digest({ plan: { ...plan, work: terms }, quote: t.quote })
    await kvs.set(
      inquiryKey(review.id, inquiry),
      { ...plan, term: { ...t, inquiry } },
      { ttl: ttl(review.expires) },
    )
    t.inquiry = inquiry
  }
}
