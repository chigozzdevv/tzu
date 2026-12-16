// Verify quoted time spans. Selecting which obligation or service a span
// belongs to is the reader's job. Never turn a suffix of a number into a time.
const units = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
export const words: Record<string, number> = Object.fromEntries([
  ...units.map((word, i) => [word, i]),
  ...tens.flatMap((word, i) => [
    [word, (i + 2) * 10],
    ...units.slice(1, 10).map((digit, n) => [word + '-' + digit, (i + 2) * 10 + n + 1]),
  ]),
])
export const number = Object.keys(words).reverse().join('|').replaceAll('-', '[- ]')
const duration = new RegExp(
  '(?<![\\w.,+\\-])([0-9]+(?:\\.[0-9]+)?|' +
    number +
    ')\\s*[- ]?\\s*(?:(business|working)\\s+)?(hours?|hrs?|h|minutes?|mins?|days?)\\b',
  'gi',
)
export function clocks(text: string) {
  const spans = []
  for (const m of text.toLowerCase().matchAll(duration)) {
    const prior = text.slice(0, m.index)
    const value = m[1] ?? ''
    const multiple = /\b(?:hundred|thousand|dozen|half|quarter|\d+)\s+(?:and\s+)?$/i.test(prior)
    const count = words[value.replace(' ', '-')] ?? Number(value)
    const days = m[3]?.startsWith('day') && !multiple ? count : undefined
    const minutes =
      multiple || days !== undefined ? Number.NaN : count * (m[3]?.startsWith('h') ? 60 : 1)
    spans.push({ text: m[0], minutes, days, working: !!m[2] })
  }
  return spans
}
