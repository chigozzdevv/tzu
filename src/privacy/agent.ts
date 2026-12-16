import { createHmac } from 'node:crypto'
import { redactor } from '@/shared/redact'
import type { Passage } from '@/shared/review'

export function reviewFilter(review: string, source: Passage[] = []) {
  const filter = redactor((value) =>
    createHmac('sha256', review)
      .update(value)
      .digest('hex')
      .slice(0, 12)
      .replace(/[0-9a-f]/g, (c) => String.fromCharCode(65 + Number.parseInt(c, 16))),
  )
  // Uploaded paragraphs can be split through an identifier. Look across that boundary
  // during detection without returning any part of a neighbouring passage.
  const edges = new Map<string, { before?: string; after?: string }>()
  for (const [i, p] of source.entries()) {
    const next = source[i + 1]
    if (p.text.length !== 5000 || p.blocked || !next || next.blocked) continue
    edges.set(p.text, { ...edges.get(p.text), after: next.text.slice(0, 320) })
    edges.set(next.text, { ...edges.get(next.text), before: p.text.slice(-320) })
  }
  return { mask: (value: string) => filter.mask(value, edges.get(value)), resolve: filter.resolve }
}

type Filter = ReturnType<typeof reviewFilter>

// Only quoted evidence and identifiers that the caller verifies may be resolved.
export function modelInput(review: string, facts: unknown, source?: Passage[]) {
  const filter = reviewFilter(review, source)
  const content = JSON.stringify(facts, (_key, value) =>
    typeof value === 'string' ? filter.mask(value) : value,
  )
  return {
    content,
    protect(data: unknown) {
      const output = reviewFilter(review)
      return JSON.parse(
        JSON.stringify(data, (_key, value) =>
          typeof value === 'string' ? output.mask(value) : value,
        ),
      ) as unknown
    },
    read(data: unknown) {
      return JSON.parse(
        JSON.stringify(data, (key, value) => {
          if (typeof value !== 'string') return value
          return ['quote', 'customer', 'projectScope', 'planTitle', 'service'].includes(key)
            ? filter.resolve(value)
            : value
        }),
      ) as unknown
    },
  }
}

export function serviceSelection(filter: Filter, services: string[], choice?: string) {
  if (!choice) return
  const matches = services.filter((x) => x === choice || filter.mask(x) === choice)
  return matches.length === 1 ? matches[0] : undefined
}
