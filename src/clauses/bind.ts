import type { Obligation } from '@/shared/insights'

const reply = /\b(?:repl(?:y|ies|ied)|respond(?:s|ed)?|responses?|acknowledg(?:e|ement|ment))\b/i
const resolution = /\b(?:resolve[ds]?|resolution|resolving|time to close)\b/i
const conditions =
  /\b(?:unless|except\w*|exclud\w*|no response|not (?:be )?resolved|subject to|instead of|not required|no obligation|shall not|must not|pause\w*|waive\w*|otherwise|if|provided (?:that|only)|conditional on|supersede\w*)\b/i
const duration =
  /\b(\d+(?:\.\d+)?|one|two|three|four|five|six|eight|twelve|twenty-four)\s*[- ]?\s*(?:(business|working)\s+)?(hours?|hrs?|h|minutes?|mins?)\b/gi
const percent = /(\d+(?:\.\d+)?)\s*%/g
export const words: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  eight: 8,
  twelve: 12,
  'twenty-four': 24,
}
const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
export function hasConditions(text: string) {
  return conditions.test(normalize(text))
}
export function bindTime(t: Obligation, passage: string) {
  if (t.kind !== 'reply' && t.kind !== 'resolution') return t
  const held = { ...t }
  const question = (reason: string) => {
    delete held.minutes
    delete held.target
    delete held.working
    held.question = reason
    return held
  }
  const whole = normalize(passage)
  const quote = normalize(t.quote)
  if (hasConditions(whole))
    return question('Confirm which requests and exceptions this deadline covers.')
  const portions = whole.split(
    /(?:[;.!?]\s+|,\s*(?=(?:and\s+)?(?:resolve|reply|respond|resolution|first response))|\band\s+(?=(?:resolve|reply|respond|resolution|first response|first reply)\b))/i,
  )
  const selected = portions.filter((part) => part.includes(quote) || quote.includes(part.trim()))
  const candidates = selected.filter((s) =>
    t.kind === 'reply'
      ? reply.test(s) && !resolution.test(s)
      : resolution.test(s) && !reply.test(s),
  )
  if (candidates.length !== 1)
    return question('Confirm a separate deadline and target for this obligation.')
  const part = candidates[0] as string
  const clocks = [...part.matchAll(duration)]
  const goals = [...part.matchAll(percent)]
  const clock = clocks[0]
  const goal = goals[0]
  if (clocks.length !== 1 || !clock || goals.length > 1 || /\d\s*(?:[-–]|to|or)\s*\d/.test(part))
    return question('Confirm the service and deadline that apply together.')
  const number = clock[1] ?? ''
  const minutes = (words[number] ?? Number(number)) * (clock[3]?.startsWith('h') ? 60 : 1)
  const working = !!clock[2] || /\b(?:working|business) hours?\b/.test(part)
  if (
    !Number.isSafeInteger(minutes) ||
    minutes < 1 ||
    minutes > 525600 ||
    (t.minutes !== undefined && t.minutes !== minutes) ||
    !quote.includes(clock[0]) ||
    (t.target !== undefined &&
      (!goal || !quote.includes(goal[0]) || Math.round(Number(goal[1]) * 100) !== t.target)) ||
    (t.working !== undefined && t.working !== working)
  )
    return question('Check the target, deadline and clock against the cited wording.')
  // The source must supply a single clock and the quote must contain that clock.
  held.minutes = minutes
  if (goal && quote.includes(goal[0]) && Number(goal[1]) <= 100)
    held.target = Math.round(Number(goal[1]) * 100)
  if (working) held.working = true
  return held
}
export function reconcile(terms: Obligation[]) {
  const variants = new Map<string, Set<string>>()
  const key = (t: Obligation) => t.kind + ' ' + normalize(t.subject)
  for (const t of terms) {
    if (!t.minutes) continue
    const k = key(t)
    const seen = variants.get(k) ?? new Set()
    seen.add(JSON.stringify([t.minutes, t.target, t.working ?? false]))
    variants.set(k, seen)
  }
  return terms.map((t) => {
    if ((variants.get(key(t))?.size ?? 0) < 2) return t
    const { minutes: _, target: __, working: ___, ...rest } = t
    return {
      ...rest,
      question: 'Several clauses give different terms for this service. Confirm which applies.',
    }
  })
}
