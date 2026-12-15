import { words } from '@/clauses/bind'
import { storageRows } from '@/clauses/storage'
import type { Passage } from '@/shared/review'

function interpret(
  text: string,
): Pick<Passage, 'state' | 'minutes' | 'target' | 'workHours' | 'metric' | 'businessDays'> {
  if (/penalt|credit|updates? every|termination/i.test(text)) return { state: 'unsupported' }
  const reply =
    /first (?:human |public |support )*(?:reply|response)|initial (?:response|reply)|respond (?:within|in)|response time|acknowledge (?:in|within)/i.test(
      text,
    )
  const resolution = /\b(?:resolution|resolve[ds]?)\b/i.test(text)
  const workHours = /\b(?:business|working)\s+(?:hours?|minutes?|days?)\b/i.test(text)
  const durations = [
    ...text.matchAll(
      /\b(\d+|one|two|three|four|five|six|eight|twelve|twenty-four)\s*(?:(business|working)\s+)?(minutes?|min|hours?|hrs?|h|days?)\b/gi,
    ),
  ]
  const goals = [...text.matchAll(/\b(\d{1,3}(?:\.\d{1,2})?)\s*%/g)]
  const duration = durations[0]
  if (
    reply === resolution ||
    durations.length !== 1 ||
    !duration ||
    /\d[.,]\d+\s*(?:(?:business|working)\s+)?(?:h|min|day)|\b(?:except|exclud|unless|no response|not required|not (?:be )?resolved)|\d+\s*(?:[-–]|or|to)\s*\d+/i.test(
      text,
    )
  )
    return { state: 'clarify' }
  const minutes =
    (words[duration[1]?.toLowerCase() ?? ''] ?? Number(duration[1])) *
    (duration[3]?.toLowerCase().startsWith('h') ? 60 : 1)
  const days = duration[3]?.toLowerCase().startsWith('day')
  if (days && (!duration[2] || minutes > 60)) return { state: 'clarify' }
  if (!minutes || minutes > 525600 || goals.length > 1) return { state: 'clarify' }
  const target = goals.length ? Math.round(Number(goals[0]?.[1]) * 100) : undefined
  if (target !== undefined && target > 10000) return { state: 'clarify' }
  return {
    state: 'candidate',
    ...(days ? { businessDays: minutes } : { minutes }),
    ...(target === undefined ? {} : { target }),
    ...(resolution ? { metric: 'resolution' as const } : {}),
    ...(workHours ? { workHours: true } : {}),
  }
}

export function textPassages(text: string, title: string, offset = 0): Passage[] {
  const rows: Passage[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+/g, ' ').trim()
    if (!line) continue
    for (let start = 0; start < line.length; start += 5000) {
      const section = line.slice(start, start + 5000)
      if (offset + rows.length >= 500) throw Error('Too many passages.')
      rows.push({
        id: 'p' + (offset + rows.length + 1),
        location: title + ' · ' + (rows.length + 1),
        text: section,
        ...(line.length > 5000 ? { state: 'clarify' as const } : interpret(section)),
      })
    }
  }
  return rows
}

export function passages(xml: string): Passage[] {
  if (new TextEncoder().encode(xml).length > 524288)
    throw new Error('Choose a smaller page of up to 512 KiB.')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('This page contains unsupported markup.')
  return storageRows(xml).map(({ text, location, blocked }, index) => ({
    id: 'p' + (index + 1),
    text,
    location,
    ...(blocked ? { state: 'unsupported' as const, blocked: true } : interpret(text)),
  }))
}
