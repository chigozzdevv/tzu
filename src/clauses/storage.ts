import { decodeHTMLStrict } from 'entities'
import { SaxesParser } from 'saxes'
import { Table } from '@/clauses/table'

const structural =
  /^ac:(layout|layout-section|layout-cell|inline-comment-marker|link|link-body|plain-text-link-body|rich-text-body)$/
const struck = /^(del|s|strike)$/
const reference = 'Embedded content requires review.'
type Row = { text: string; location: string; blocked: boolean }

export function storageRows(xml: string) {
  const parser = new SaxesParser({ fragment: true, xmlns: false })
  for (const [raw, key] of xml.matchAll(/&([A-Za-z][A-Za-z0-9]{1,32});/g)) {
    if (!key || key in parser.ENTITIES) continue
    const decoded = decodeHTMLStrict(raw)
    if (decoded !== raw) parser.ENTITIES[key] = decoded
  }
  const rows: Row[] = []
  const headings: string[] = []
  let table: Table | undefined
  let line = '',
    hidden = 0,
    blocked = false,
    cell = false,
    paragraph = 0,
    link = 0
  function add(text: string, location: string, hold = false) {
    if (!text) return
    if (text.length > 5000 || rows.length >= 500) throw Error('Choose a smaller contract section.')
    rows.push({
      text,
      location: [...headings, location].filter(Boolean).join(' / '),
      blocked: hold,
    })
  }
  function take() {
    const result = { text: line.replace(/\s+/g, ' ').trim(), blocked }
    line = ''
    blocked = false
    return result
  }
  function flush() {
    if (cell) {
      line += ' '
      return
    }
    const part = take()
    add(part.text, 'Paragraph ' + (rows.length + 1), part.blocked)
  }
  parser.on('opentag', ({ name, attributes }) => {
    if (hidden) {
      hidden++
      return
    }
    if (name === 'ac:link') link++
    if (
      struck.test(name) ||
      /text-decoration(?:-line)?\s*:[^;]*line-through/i.test(attributes.style ?? '')
    ) {
      hidden = 1
      line += ' '
      blocked = true
      return
    }
    if (/^ac:|^ri:|^(?:script|style|img|iframe|object)$/i.test(name) && !structural.test(name)) {
      hidden = 1
      if (link && name.startsWith('ri:')) return
      if (cell || paragraph || line.trim()) {
        line += ' [embedded content] '
        blocked = true
      } else add(reference, 'Reference', true)
      return
    }
    if (name === 'table') {
      if (table) throw Error('Nested table')
      flush()
      table = new Table()
    }
    if (name === 'tr') table?.begin()
    if (name === 'th' || name === 'td') {
      if (!table || cell) throw Error('Invalid table')
      cell = true
      take()
      table.start(name === 'th', attributes)
    }
    if (name === 'p') paragraph++
    if (name === 'br') line += ' '
  })
  parser.on('text', (v) => {
    if (!hidden) line += v
  })
  parser.on('cdata', (v) => {
    if (!hidden) line += v
  })
  parser.on('closetag', ({ name }) => {
    if (hidden) {
      hidden--
      return
    }
    if (name === 'ac:link') link--
    if (name === 'p') paragraph--
    if (/^h[1-6]$/.test(name) && !cell) {
      const level = Number(name.slice(1))
      headings.length = level - 1
      headings.push(take().text)
      return
    }
    if (name === 'td' || name === 'th') {
      table?.end(take())
      cell = false
    }
    if (name === 'tr') table?.emit(add)
    if (name === 'table') {
      table?.finish()
      table = undefined
    }
    if (['p', 'li', 'blockquote', 'ac:layout-cell', 'div'].includes(name)) flush()
  })
  parser.write(xml).close()
  flush()
  if (!rows.length) throw Error('No readable passages in this page.')
  return rows
}
