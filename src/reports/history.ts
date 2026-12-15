import type { Report, ReportEntry } from '@/shared/review'
import { entries, keyFor, list } from '@/storage/records'

type Saved = Report & { expires: number }

export async function reportEntries(review: string, actor: string, runs: string[], watch?: string) {
  const available = new Set(runs)
  const prefix = keyFor(review, 'monthly:' + watch + ':')
  const [briefs, monthly] = await Promise.all([
    runs.length ? list<Saved & { actor: string }>(keyFor(review, 'report:')) : [],
    watch ? entries<Saved>(prefix) : new Map<string, Saved>(),
  ])
  const reports: ReportEntry[] = []
  const now = Date.now()
  for (const { id, run, created, settings, revision, expires, actor: author } of briefs) {
    if (author === actor && available.has(run) && expires > now)
      reports.push({ id, run, created, settings, revision })
  }
  for (const [key, { id, run, created, settings, revision, expires }] of monthly) {
    const month = key.slice(prefix.length, prefix.length + 7)
    if (expires > now && run === watch && key === prefix + month + ':' + id)
      reports.push({ id, run, created, settings, revision, month })
  }
  return reports.sort((a, b) => b.created - a.created)
}
