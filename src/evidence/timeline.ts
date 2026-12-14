import type { Reply } from '@/engine/types'
import type { Scope } from '@/shared/review'

export type Comment = {
  id: string
  public: boolean
  author?: { accountId?: string }
  created: { epochMillis: number }
}
export function timeline(
  comments: Comment[],
  scope: Pick<Scope, 'bots' | 'support'>,
  customer: string | undefined,
  cutoff: number,
) {
  const events = new Map<string, Reply>()
  let complete = true
  for (const c of comments) {
    const at = c.created.epochMillis
    if (at > cutoff) continue
    const actor = c.author?.accountId
    const kind = !c.public
      ? 'internal'
      : !actor
        ? 'unknown'
        : actor === customer
          ? 'customer'
          : scope.bots.includes(actor)
            ? 'automation'
            : scope.support.includes(actor)
              ? 'support'
              : 'unknown'
    const previous = events.get(c.id)
    if (previous && (previous.at !== at || previous.kind !== kind)) {
      complete = false
      events.set(c.id, { id: c.id, kind: 'unknown', at: Math.min(at, previous.at) })
      continue
    }
    events.set(c.id, { id: c.id, kind, at })
  }
  return {
    events: [...events.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)),
    complete,
  }
}
