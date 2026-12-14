import { SaxesParser } from 'saxes'
import type { Passage } from '@/shared/review'

function interpret(
  text: string,
): Pick<Passage, 'state' | 'minutes' | 'target' | 'workHours' | 'metric'> {
  if (/(?:business|working) days?|penalt|credit|updates? every|termination/i.test(text))
    return { state: 'unsupported' }
  const reply =
    /first (?:human |public |support )*(?:reply|response)|initial (?:response|reply)|respond (?:within|in)/i.test(
      text,
    )
  const resolution = /\b(?:resolution|resolve[ds]?)\b/i.test(text)
  const workHours = /\b(?:business|working) hours?\b/i.test(text)
  const durations = [
    ...text.matchAll(/\b(\d+)\s*(?:(?:business|working)\s+)?(minutes?|min|hours?|hrs?|h)\b/gi),
  ]
  const goals = [...text.matchAll(/\b(\d{1,3}(?:\.\d{1,2})?)\s*%/g)]
  const duration = durations[0]
  if (
    reply === resolution ||
    durations.length !== 1 ||
    !duration ||
    /\d[.,]\d+\s*(?:(?:business|working)\s+)?(?:h|min)|\b(?:except|exclud|unless|no response|not required|not (?:be )?resolved|within (?:one|two))|\d+\s*(?:[-–]|or|to)\s*\d+/i.test(
      text,
    )
  )
    return { state: 'clarify' }
  const minutes = Number(duration[1]) * (duration[2]?.toLowerCase().startsWith('h') ? 60 : 1)
  if (!minutes || minutes > 525600 || goals.length > 1) return { state: 'clarify' }
  const target = goals.length ? Math.round(Number(goals[0]?.[1]) * 100) : undefined
  if (target !== undefined && target > 10000) return { state: 'clarify' }
  return {
    state: 'candidate',
    minutes,
    ...(target === undefined ? {} : { target }),
    ...(resolution ? { metric: 'resolution' as const } : {}),
    ...(workHours ? { workHours: true } : {}),
  }
}

// Input documents are inert text, never Confluence markup or instructions.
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

// Parse text only. Embedded resources and active markup never become obligations.
export function passages(xml: string): Passage[] {
  if (new TextEncoder().encode(xml).length > 524288)
    throw new Error('Choose a smaller page of up to 512 KiB.')
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('This page contains unsupported markup.')
  const parser = new SaxesParser({ fragment: true })
  const out: Passage[] = []
  const headings: string[] = []
  let line = '',
    hidden = 0,
    cell = false,
    number = 0
  let row: string[] | undefined
  let headers: string[] = []
  let header = false
  const clean = () => {
    const s = line.replace(/\s+/g, ' ').trim()
    line = ''
    return s
  }
  const add = (text: string, location: string, unsupported = false) => {
    if (!text) return
    if (text.length > 5000 || out.length >= 500)
      throw new Error('Choose a smaller contract section.')
    out.push({
      id: `p${out.length + 1}`,
      location: [...headings, location].filter(Boolean).join(' / '),
      text,
      ...(unsupported ? { state: 'unsupported' as const } : interpret(text)),
    })
  }
  parser.on('opentag', ({ name }) => {
    if (hidden) {
      hidden++
      return
    }
    if (/^(?:ac:|ri:|script$|style$|img$|iframe$|object$)/i.test(name)) {
      hidden = 1
      add('Embedded content requires review.', 'Reference', true)
      return
    }
    if (name === 'table') {
      headers = []
      number = 0
    }
    if (name === 'tr') {
      row = []
      header = false
    }
    if (name === 'th' || name === 'td') {
      cell = true
      header ||= name === 'th'
      line = ''
    }
    if (name === 'br') line += ' '
  })
  parser.on('text', (s) => {
    if (!hidden) line += s
  })
  parser.on('closetag', ({ name }) => {
    if (hidden) {
      hidden--
      return
    }
    if (/^h[1-6]$/.test(name)) {
      const level = Number(name.slice(1))
      headings.length = level - 1
      headings.push(clean())
      return
    }
    if (name === 'th' || name === 'td') {
      row?.push(clean())
      cell = false
      return
    }
    if (name === 'tr' && row) {
      number++
      if (header && !headers.length) headers = row
      else
        add(
          row.map((s, i) => (headers[i] ? `${headers[i]} · ${s}` : s)).join(' | '),
          `Row ${number}`,
        )
      row = undefined
    }
    if (['li', 'p', 'blockquote'].includes(name)) {
      if (cell) line += ' '
      else add(clean(), `Paragraph ${out.length + 1}`)
    }
  })
  parser.write(xml.replaceAll('&nbsp;', '&#160;')).close()
  add(clean(), 'Text')
  if (!out.length) throw new Error('No readable passages in this page.')
  return out
}
