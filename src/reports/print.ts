import type { jsPDF } from 'jspdf'
import { ink } from '@/reports/series'
import type { ReportTable } from '@/shared/review'

export const color = {
  text: '#1d1e26',
  sub: '#545563',
  line: '#d9d9e2',
  light: '#f4f4f7',
  brand: ink.counteroffer,
}
export const margin = 42
export const width = 511
const top = 72
const bottom = 787
const capacity = bottom - top

export type Part = { height: number; draw: (top: number) => void; repeat?: Part; keep?: boolean }
const sum = (parts: Part[]) => parts.reduce((total, p) => total + p.height, 0)

// The same outlines as brand/tzu.svg, in PDF points.
function wordmark(pdf: jsPDF, x: number, y: number) {
  const scale: [number, number] = [0.18, 0.18]
  pdf.setFillColor(color.brand)
  pdf.lines(
    [
      [0, -13, 9, -22, 22, -22],
      [71, 0],
      [0, 13, -9, 22, -22, 22],
      [-11, 0],
      [0, 83],
      [-13.5, -11],
      [-13.5, 11],
      [0, -83],
    ],
    x,
    y + 22 * scale[1],
    scale,
    'F',
    true,
  )
  pdf.lines(
    [
      [61, 0],
      [0, 15],
      [-32, 36],
      [33, 0],
      [0, 11.5, -7.5, 19, -19, 19],
      [-44, 0],
      [0, -16],
      [32, -35],
      [-31, 0],
    ],
    x + 74.5 * scale[0],
    y + 30 * scale[1],
    scale,
    'F',
    true,
  )
  pdf.lines(
    [
      [24, 0],
      [0, 39],
      [0, 8, 4, 12.5, 11, 12.5],
      [8, 0, 12.5, -5, 12.5, -13.5],
      [0, -38],
      [24, 0],
      [0, 70],
      [-23, 0],
      [0, -10.5],
      [-4, 8, -12.5, 12.5, -23, 12.5],
      [-15.5, 0, -25.5, -10.5, -25.5, -27],
    ],
    x + 145.5 * scale[0],
    y + 30 * scale[1],
    scale,
    'F',
    true,
  )
}

export function printLayout(pdf: jsPDF) {
  let y = top
  function rule(at: number) {
    pdf
      .setDrawColor(color.line)
      .setLineWidth(0.55)
      .line(margin, at, margin + width, at)
  }
  function font(size: number, bold: boolean) {
    return pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
  }
  // Helvetica embeds only WinAnsi. Keep the original glyphs on lines that need system fonts.
  function systemFont(value: string, size: number, bold: boolean) {
    if (typeof document === 'undefined' || !/[^\u0020-\u00ff\r\n\t€‘’“”–—•…]/u.test(value)) return
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) throw Error('Could not render this language in the PDF.')
    ctx.font = (bold ? 'bold ' : '') + size + 'px Arial, sans-serif'
    return ctx
  }
  function wrap(text: string, size: number, bold: boolean, span = width) {
    const ctx = systemFont(text, size, bold)
    if (ctx) {
      const lines: string[] = []
      const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
      for (const paragraph of text.split(/\r?\n/)) {
        let line = ''
        for (const word of paragraph.split(/(\s+)/)) {
          if (ctx.measureText(line + word).width > span - 3 && line) {
            lines.push(line.trimEnd())
            line = ''
          }
          if (ctx.measureText(word).width > span - 3) {
            for (const { segment } of segments.segment(word)) {
              if (ctx.measureText(line + segment).width > span - 3) {
                lines.push(line)
                line = ''
              }
              line += segment
            }
          } else if (line || word.trim()) line += word
        }
        lines.push(line)
      }
      return lines
    }
    return font(size, bold).splitTextToSize(text, span - 2) as string[]
  }
  function text(
    value: string,
    x: number,
    at: number,
    size = 10,
    bold = false,
    tint = color.text,
    align: 'left' | 'right' | 'center' = 'left',
  ) {
    const ctx = systemFont(value, size, bold)
    if (ctx) {
      const font = ctx.font
      const w = Math.ceil(ctx.measureText(value).width) + 2
      const h = Math.ceil(size * 1.4)
      ctx.canvas.width = w * 4
      ctx.canvas.height = h * 4
      ctx.scale(4, 4)
      ctx.font = font
      ctx.fillStyle = tint
      ctx.fillText(value, 1, size)
      const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x
      pdf.addImage(ctx.canvas, 'PNG', left, at - size, w, h)
      return
    }
    font(size, bold).setTextColor(tint).text(value, x, at, { align })
  }
  function paragraph(value: string, size = 10.5, bold = false, tint = color.text, gap = 5): Part[] {
    if (!value.trim()) return []
    const lines = wrap(value, size, bold)
    return lines.map((line, i) => ({
      height: size * 1.4 + (i === lines.length - 1 ? gap : 0),
      keep: i < lines.length - 1 && (i === 0 || i === lines.length - 2),
      draw: (y) => text(line, margin, y + size, size, bold, tint),
    }))
  }
  function table({ columns, rows, widths, left = [0] }: ReportTable) {
    const weights = columns.map((_, i) => widths?.[i] ?? 1)
    const total = weights.reduce((sum, n) => sum + n, 0)
    const spans = weights.map((n) => (width * n) / total)
    const parts: Part[] = []
    let header: Part | undefined
    const step = 13
    for (const cells of [columns, ...rows]) {
      const head = cells === columns
      const size = head ? 9 : 10
      const lines = spans.map((w, i) => wrap(cells[i] ?? '', size, head, w - 16))
      const depth = Math.max(1, ...lines.map((row) => row.length))
      const perPage = Math.max(1, Math.floor((capacity - 52 - (header?.height ?? 0)) / step))
      for (let start = 0; start < depth; start += perPage) {
        const count = Math.min(depth - start, perPage)
        const h = count * step + 11
        const part: Part = {
          height: h,
          keep: head,
          repeat: header,
          draw: (y) => {
            if (head) pdf.setFillColor(color.light).rect(margin, y, width, h, 'F')
            let x = margin
            spans.forEach((w, i) => {
              const right = !left.includes(i)
              const col = lines[i]?.slice(start, start + count) ?? []
              col.forEach((label, k) => {
                text(
                  label,
                  x + (right ? w - 8 : 8),
                  y + 15 + k * step,
                  size,
                  head,
                  head ? color.sub : color.text,
                  right ? 'right' : 'left',
                )
              })
              x += w
            })
            rule(y + h)
          },
        }
        if (head) header = part
        parts.push(part)
      }
    }
    return parts
  }
  function next() {
    pdf.addPage()
    y = top
  }
  function draw(part: Part) {
    part.draw(y)
    y += part.height
  }
  function group(parts: Part[], gap = 14) {
    if (!parts.length) return
    const size = sum(parts)
    if (y > top && size <= capacity && y + gap + size > bottom) next()
    if (y > top) y += gap
    for (const [i, p] of parts.entries()) {
      let need = p.height
      for (let k = i; parts[k]?.keep; k++) need += parts[k + 1]?.height ?? 0
      if (y > top && y + Math.min(need, capacity) > bottom) {
        next()
        if (p.repeat) draw(p.repeat)
      }
      draw(p)
    }
  }
  function finish() {
    const pages = pdf.getNumberOfPages()
    for (let page = 1; page <= pages; page++) {
      pdf.setPage(page)
      wordmark(pdf, margin, 28)
      text('Private copy', margin + width, 43, 9, false, color.sub, 'right')
      rule(58)
      rule(801)
      text('Access to this download cannot be revoked.', margin, 821, 9, false, color.sub)
      text(page + ' / ' + pages, margin + width, 821, 9, true, color.sub, 'right')
    }
    return pdf
  }
  return { paragraph, table, group, text, wrap, finish }
}

export type PrintLayout = ReturnType<typeof printLayout>
