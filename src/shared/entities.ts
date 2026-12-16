import english from 'wink-eng-lite-web-model'
import wink from 'wink-nlp'

export type Kind = 'PERSON' | 'COMPANY' | 'EMAIL' | 'PHONE' | 'ADDRESS' | 'ID' | 'BANK' | 'SECRET'
export type Span = { start: number; end: number; kind: Kind }

const company =
  /^(?:limited|ltd|plc|llc|llp|inc|incorporated|corp|corporation|gmbh|technologies|ventures|holdings|labs|bank|partners|enterprises|group|solutions)$/i
const role =
  /\b(?:signed by|attention|contact|attn|signatory|employee|representative|beneficiary|name|director|manager|owner|prepared by|approved by|mr|mrs|ms|dr|prof)\b[.:\s-]*$/i
const business =
  /\b(?:(?:company|vendor|supplier|customer|client|contractor|employer)\s*(?:is\b|:|=|-)|representing|on behalf of)\s*$/i
const month =
  /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i
const surnamePart = /^(?:de|du|da|di|van|von|del|la|dos|bin|al)$/i
const incorporated =
  /(?:\p{Lu}[\p{L}\p{M}&'-]*[ \t]+){1,5}(?:Ltd|Limited|PLC|LLC|LLP|Inc|Corp|Corporation|GmbH|LTD|LIMITED)\b/gu
const stop = new Set(
  [
    'a an the our this these all any to for of from on in with by and or at each if when as but must will shall',
    'no not without unless except excluding only within through between per what how which is are has was do can could would should',
    'please signed approved prepared dear mr mrs ms dr prof name attention contact email phone owner employee representative director address date',
    'customer client company vendor supplier contractor party agreement contract project service services team support help desk core it sla severity incident',
    'request requests time target first public reply response resolution delivery deadline resolve respond provide deliver period review report monthly week day days hours business',
    'current proposal draft counteroffer operations executive negotiation account number id code iban usd gbp eur ngn cad aud inr zar utc gmt',
    'phase release milestone sprint late fee information procurement buyer seller lead management jira software level bill start end effective notice payment',
    'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty sixty ninety',
  ]
    .join(' ')
    .split(' '),
)
const word = /\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*/gu

// Wink caches vocabulary. Keep the tokenizer within one disclosure.
export function entityDetector() {
  let nlp: ReturnType<typeof wink> | undefined
  function properNouns(text: string) {
    nlp ??= wink(english, ['sbd', 'ner', 'pos'])
    const tokens = nlp.readDoc(text).tokens()
    const pos = tokens.out(nlp.its.pos)
    return new Set(
      tokens
        .out()
        .filter((_, i) => pos[i] === 'PROPN')
        .map((t) => t.replace(/\.$/, '')),
    )
  }
  return (text: string, spans: Span[]) => {
    for (const match of text.matchAll(incorporated)) {
      const prefix =
        /^(?:(?:Customer|Company|Buyer|Vendor|Client|The|For|Supplier)\s+)+/.exec(match[0])?.[0] ??
        ''
      const start = match.index + prefix.length
      if (!spans.some((s) => s.end > start && s.start < match.index + match[0].length))
        spans.push({ kind: 'COMPANY', start, end: match.index + match[0].length })
    }
    let proper: Set<string> | undefined
    const words = [...text.matchAll(word)]
    for (const [i, first] of words.entries()) {
      const start = first.index
      if (spans.some((span) => span.start <= start && start < span.end)) continue
      const before = text.slice(Math.max(0, start - 55), start)
      const person = role.test(before)
      const firm = business.test(before)
      let end = start
      const parts: string[] = []
      for (const m of words.slice(i, i + 6)) {
        const w = m[0]
        const bridge = text.slice(end, m.index)
        const initials = parts.at(-1)?.length === 1 && /^\.[ \t]+$/.test(bridge)
        if (parts.length && !initials && !/^[ \t\u00a0]+$/.test(bridge)) break
        if (stop.has(w.toLowerCase())) break
        if (
          month.test(w) &&
          (/\d\s*$/.test(text.slice(Math.max(0, m.index - 6), m.index)) ||
            /^\s*\.?\s*\d/.test(text.slice(m.index + w.length)))
        )
          break
        const particle = parts.length > 0 && surnamePart.test(w)
        const lowerName = (person || firm) && parts.length < 2 && /^\p{Ll}/u.test(first[0])
        if (!/^\p{Lu}/u.test(w) && !(lowerName || particle || company.test(w))) break
        end = m.index + w.length
        parts.push(w)
        if (company.test(w)) break
      }
      if (!parts.length) continue
      const organization = firm || (parts.length > 1 && company.test(parts.at(-1) ?? ''))
      if (!organization && !person) {
        if (parts.length < 2) continue
        proper ??= properNouns(text)
        const named = parts.some((t) => proper?.has(t) || /[^\p{ASCII}]|['-]/u.test(t))
        if (!named && !/^[\s,;]*(?:must|shall|will|agrees?|[<(])/i.test(text.slice(end))) continue
      }
      spans.push({ start, end, kind: organization ? 'COMPANY' : 'PERSON' })
    }
  }
}
