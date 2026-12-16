import { z } from 'zod'
import { clocks } from '@/clauses/duration'
import { maximumDeadline } from '@/engine/schedule'
import type { Terms } from '@/engine/types'
import { ReviewError } from '@/server/errors'
import type { Suggestion } from '@/shared/review'

export const action = z.strictObject({
  intent: z.enum([
    'read_contract',
    'gather_context',
    'simulate',
    'optimize',
    'generate_report',
    'request',
    'missed',
    'excluded',
    'impact',
    'clarify',
    'unsupported',
  ]),
  ticket: z.string().max(80).optional(),
  changes: z
    .array(
      z.strictObject({
        service: z.string().min(1).max(150).optional(),
        quote: z.string().min(1).max(500),
        minutes: z.int().positive().max(525600),
      }),
    )
    .min(1)
    .max(12)
    .optional(),
})
export type Choice = { id: string; name: string }
const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
function mentioned(text: string, word: string) {
  const escaped = normalize(word).replace(/[.*+?^{}$()|[\]\\]/g, '\\$&')
  return new RegExp('(?:^|[^\\p{L}\\p{N}_])' + escaped + '(?![\\p{L}\\p{N}_])', 'u').test(
    normalize(text),
  )
}
function namesService(text: string, { id, name }: Choice) {
  // A bare numeric request type ID may just be the hours in "try 3 hours".
  return [id, name].some((v) => mentioned(text, /^\d+$/.test(v) ? 'service ' + v : v))
}

export function verifyAction(
  raw: unknown,
  prompt: string,
  choices: Choice[],
  terms: Terms,
): Suggestion {
  const result = action.safeParse(raw)
  if (!result.success) throw new ReviewError('AI could not verify this request. Try again.')
  const { intent, changes, ticket } = result.data
  const issueKeys = [...prompt.toUpperCase().matchAll(/\b[A-Z][A-Z0-9_]{0,30}-\d+\b/g)].map(
    (m) => m[0],
  )
  const spans = clocks(prompt)
  if (intent === 'unsupported')
    throw new ReviewError('This review can check contract terms, Jira evidence and counteroffers.')
  if (intent === 'clarify') throw new ReviewError('Which service and deadline should I test?')
  if (intent === 'request' || ticket || issueKeys.length) {
    if (
      intent !== 'request' ||
      changes ||
      !ticket ||
      issueKeys.length !== 1 ||
      issueKeys[0] !== ticket.toUpperCase()
    )
      throw new ReviewError('Choose one Jira request from this review.')
    return { tool: 'simulate', view: 'timeline', ticket: ticket.toUpperCase() }
  }
  if (changes) {
    if (
      intent !== 'simulate' ||
      !spans.length ||
      spans.length !== changes.length ||
      /\b(?:unless|except|instead of|either|or|between|do not|don['’]t|not|provided that|only if)\b/i.test(
        prompt,
      )
    )
      throw new ReviewError('Specify one deadline per service, without alternatives or exceptions.')
    if (
      (!terms.calendar && spans.some((s) => s.working)) ||
      (terms.calendar && /\b(?:24\/7|elapsed|calendar)\b/i.test(prompt))
    )
      throw new ReviewError('Use the calendar in this review or change it in the terms first.')
    const used = new Set<string>()
    const adjustments = changes.map((change, i) => {
      const { quote, minutes, service } = change
      const references = clocks(quote)
      if (
        !normalize(prompt).includes(normalize(quote)) ||
        references.length !== 1 ||
        references[0]?.minutes !== minutes ||
        spans[i]?.minutes !== minutes ||
        minutes > maximumDeadline(terms.calendar)
      )
        throw new ReviewError('I could not verify the deadline against your question.')
      const matches = service
        ? choices.filter((x) => [x.name, x.id].some((v) => normalize(v) === normalize(service)))
        : choices
      const item = matches[0]
      if (
        !item ||
        matches.length !== 1 ||
        used.has(item.id) ||
        (choices.length > 1 && !namesService(quote, item))
      )
        throw new ReviewError('Name the service as it appears in this review.')
      if (choices.some((x) => x.id !== item.id && namesService(quote, x)))
        throw new ReviewError('Give each service its own deadline.')
      used.add(item.id)
      return { service: item.id, minutes }
    })
    return { tool: 'simulate', view: 'summary', changes: adjustments }
  }
  if (intent === 'simulate' && spans.length)
    throw new ReviewError('I could not match that deadline to a service.')
  if (intent === 'missed' || intent === 'excluded')
    return { tool: 'simulate', view: 'changes', group: intent }
  if (intent === 'impact') return { tool: 'simulate', view: 'impact' }
  return { tool: intent, view: 'summary' }
}
