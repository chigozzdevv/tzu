import { entityDetector, type Kind, type Span } from '@/shared/entities'

// For labelled values capture just the data, retaining the label as context.
const rules: [Kind, RegExp][] = [
  ['EMAIL', /[\p{L}\p{N}._%+'-]{1,128}@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu],
  ['ID', /\b(?:\d{5,8}:)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b|\b[a-f0-9]{24}\b/gi],
  ['ID', /\b\d{3}-\d{2}-\d{4}\b/g],
  [
    'ID',
    /\b(?:ssn|nin|bvn|passport|national (?:id|insurance)|tax id|employee id|account id|driver'?s licen[sc]e)\b(?:\s+(?:number|no\.?))?\s*[:=#-]?\s*([a-z0-9][a-z0-9:/_-]{4,90})/gi,
  ],
  [
    'ID',
    /\b(?:date of birth|birth date|dob)\s*[:=-]?\s*(\d{1,4}[-/. ](?:\d{1,2}|[a-z]{3,9})[-/., ]+\d{1,4})/gi,
  ],
  ['BANK', /\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]{4}){3,7}(?:[ -]?[A-Z0-9]{1,2})?\b/g],
  [
    'BANK',
    /\b(?:bank account|account|a\/c|acct|iban|routing|sort code|card)\b(?:\s+(?:number|no\.?|code))?\s*[:=#-]?\s*(\d(?:[ -]?\d){5,21})/gi,
  ],
  ['BANK', /\b(?:swift|bic)\b(?:\s+code)?\s*[:=#-]?\s*([A-Z]{6}[A-Z\d]{2}(?:[A-Z\d]{3})?\b)/gi],
  [
    'ADDRESS',
    /(?<![\d.,:])\b\d{1,6}[A-Z]?\s+(?:[\p{L}\p{M}.'’-]+\s+){1,5}(?:street|st|avenue|ave|lane|ln|way|close|road|rd|boulevard|blvd|drive|dr|crescent|court|place|parkway|terrace)\b\.?/giu,
  ],
  [
    'SECRET',
    /\b(?:(?:password|passcode|api[_ -]?key|access[_ -]?token|secret|authorization)\s*[:=]\s*(?:bearer\s+)?|bearer\s+)([^\s,"';]{4,})/gi,
  ],
  ['SECRET', /https?:\/\/[^\s<>"']+/gi],
]
const locality =
  /^(?:[ \t]*,[ \t]*(?:[A-Z][\p{L}.-]*)(?:[ \t]+[A-Z][\p{L}.-]*){0,3}){0,3}(?:[ \t]+\d{4,6}(?:-\d{4})?)?/u
const telephone =
  /(?<![\p{L}\p{N}])(?:\+\s*)?(?:\(\d{2,4}\)[ .-]?)?\d(?:[ ()-]{0,3}\d|\.\d){6,18}(?![\p{L}\p{N}])/gu
const calendar = /(?<!\d)(?:\d{4}[-./]\d\d?[-./]\d\d?|\d\d?[-./]\d\d?[-./]\d{2,4})(?!\d)/g
const money = /(?:[$£€₦₹¥]|(?:USD|GBP|EUR|NGN|CAD|AUD|INR|ZAR))\s*$/i
const hidden = /[\u200b-\u200f\u2060\ufeff]/gu
const referencePattern = /\[(?:PERSON|COMPANY|EMAIL|PHONE|ADDRESS|ID|BANK|SECRET)_[A-Z]+\]/g

function detect(text: string, entities: ReturnType<typeof entityDetector>) {
  const spans: Span[] = []
  for (const [kind, pattern] of rules) {
    if (kind === 'EMAIL' && !text.includes('@')) continue
    for (const m of text.matchAll(pattern)) {
      const value = m[1] ?? m[0]
      const end = m.index + m[0].length
      const city = kind === 'ADDRESS' ? locality.exec(text.slice(end))?.[0] : ''
      spans.push({ start: end - value.length, end: end + (city?.length ?? 0), kind })
    }
  }
  // Date separators must never join adjacent dates or timestamps into a phone number.
  const numbers = text.replace(calendar, (m) => '#'.repeat(m.length))
  for (const m of numbers.matchAll(telephone)) {
    const value = m[0]
    const start = m.index
    const end = start + value.length
    const digits = value.replace(/\D/g, '').length
    if (
      money.test(text.slice(Math.max(0, start - 14), start)) ||
      /^\s*(?:%|(?:USD|GBP|EUR|NGN|CAD|AUD|INR|ZAR|requests?|hours?|minutes?|days?|months?|features?|users?)\b)/i.test(
        text.slice(end),
      )
    )
      continue
    if (digits >= 10 || value.startsWith('+') || /^\d{3}[ -]\d{4}$/.test(value))
      spans.push({ start, end, kind: digits >= 13 && !value.startsWith('+') ? 'BANK' : 'PHONE' })
  }
  entities(text, spans)
  return spans.sort((a, b) => a.start - b.start || b.end - a.end)
}

function letters(n: number): string {
  return (n >= 26 ? letters(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26))
}

export function redactor(reference?: (value: string) => string) {
  const entities = entityDetector()
  const originals = new Map<string, string>()
  const aliases = new Map<string, string>()
  function mask(raw: string, context?: { before?: string; after?: string }) {
    const before = context?.before ?? ''
    const full = before + raw + (context?.after ?? '')
    const visible = full.replace(hidden, '')
    const offsets =
      visible === full
        ? undefined
        : [...full.matchAll(/[^\u200b-\u200f\u2060\ufeff]/g)].map((m) => m.index)
    const index = (position: number) =>
      (offsets ? (offsets[position] ?? full.length) : position) - before.length
    const spans = detect(visible, entities)
      .map((s) => ({
        kind: s.kind,
        start: Math.max(0, index(s.start)),
        end: Math.min(raw.length, index(s.end)),
      }))
      .filter((s) => s.start < s.end)
    let result = ''
    let at = 0
    for (const [i, span] of spans.entries()) {
      if (span.start < at) continue
      let end = span.end
      for (let next = i + 1; next < spans.length; next++) {
        const overlap = spans[next]
        if (!overlap || overlap.start >= end) break
        end = Math.max(end, overlap.end)
      }
      const value = raw.slice(span.start, end)
      let alias = aliases.get(value)
      if (!alias) {
        alias = '[' + span.kind + '_' + (reference?.(value) ?? letters(aliases.size)) + ']'
        if (originals.has(alias)) throw Error('Could not protect the selected text.')
        aliases.set(value, alias)
        originals.set(alias, value)
      }
      result += raw.slice(at, span.start) + alias
      at = end
    }
    return result + raw.slice(at)
  }
  function resolve(value: string) {
    return value.replace(referencePattern, (ref) => {
      const original = originals.get(ref)
      if (!original) throw Error('Unknown privacy reference.')
      return original
    })
  }
  return { mask, resolve }
}
