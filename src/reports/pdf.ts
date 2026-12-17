import { jsPDF } from 'jspdf'
import type { Tally } from '@/engine/types'
import type { Model } from '@/reports/model'
import { ink, layout } from '@/reports/series'
import { shareable } from '@/reports/share'
import { pct } from '@/ui/format'

export function makePdf(source: Model) {
  const model = shareable(source)
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  pdf.setProperties({ title: model.title, author: 'Tzu' })
  const top = 84
  const bottom = 790
  let y = 0
  function head() {
    pdf.setFillColor('#6e245a').rect(0, 0, 600, 48, 'F')
    pdf.setFont('helvetica', 'bold').setFontSize(12).setTextColor('#ffffff').text('Tzu', 42, 30)
    pdf
      .setFontSize(9)
      .text(model.title + '    /    ' + pdf.getNumberOfPages(), 552, 30, { align: 'right' })
    pdf
      .setTextColor('#65746d')
      .setFontSize(9)
      .text('Private copy    /    Access to this download cannot be revoked.', 42, 814)
    y = top
  }
  function space(h: number) {
    if (y + h > bottom) {
      pdf.addPage()
      head()
    }
  }
  function wrap(text: string, size: number, bold: boolean) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
    return pdf.splitTextToSize(text, 510) as string[]
  }
  function height(text: string, size = 10, bold = false) {
    return wrap(text, size, bold).length * size * 1.45 + 4
  }
  function line(text: string, size = 10, bold = false) {
    for (const piece of wrap(text, size, bold)) {
      space(size * 1.5)
      pdf.setTextColor(bold ? '#6e245a' : '#253c35').text(piece, 42, y)
      y += size * 1.45
    }
    y += 4
  }
  function bar(label: string, m: Tally) {
    line(label, 10, true)
    const total = m.covered + m.excluded + m.scope
    if (!total) return
    let x = 42
    for (const [n, color] of [
      [m.met, '#187864'],
      [m.missed, '#ce6c3e'],
      [m.unknown + m.pending + m.scope, '#d7ad4c'],
      [m.excluded, '#d9e3de'],
    ] as const) {
      const w = (n * 510) / total
      if (n) pdf.setFillColor(color).rect(x, y - 5, w, 11, 'F')
      x += w
    }
    y += 23
  }
  head()
  line(model.title, 23, true)
  line(model.context, 12)
  if (model.warning) line(model.warning, 12, true)
  if (model.insight) line(model.insight, 12)
  const legend = 'Bar order    /    Met, missed, unresolved, excluded'
  for (const section of model.sections) {
    y += 9
    const { chart } = section
    const bars = chart?.rows.map((row, i) => {
      const label = (chart.names[i] ?? 'Terms') + '   /   ' + pct(row.rate)
      return { label, row, size: height(label, 10, true) + 23 }
    })
    let chartHeight = 0
    let needed = 62
    if (bars) {
      chartHeight = height(legend, 9) + bars.reduce((sum, b) => sum + b.size, 0)
      const month =
        height(section.heading, 14, true) +
        section.lines.reduce((sum, text) => sum + height(text), 0) +
        chartHeight
      if (month <= bottom - top) needed = month
    }
    space(needed)
    line(section.heading, 14, true)
    for (const text of section.lines) line(text)
    if (section.plot) {
      const plot = section.plot
      const pts = layout(plot)
      space(150)
      line(
        (plot.kind === 'cumulative' ? 'Cumulative completions' : 'Completed per period') +
          ' / ' +
          plot.role +
          ' target ' +
          plot.target +
          ' per period',
        10,
        true,
      )
      const x = (n: number) => 42 + n * 510
      const at = (n: number) => y + 14 + 84 * n
      pdf.setFont('helvetica', 'normal').setFontSize(9)
      pts.forEach((p, i) => {
        const prev = pts[i - 1]
        if (plot.kind === 'bars')
          pdf
            .setFillColor(ink.current)
            .rect(x(p.x) - 90 / pts.length, at(p.y), 180 / pts.length, 84 * (1 - p.y), 'F')
        else if (prev) pdf.setDrawColor(ink.current).line(x(prev.x), at(prev.y), x(p.x), at(p.y))
        pdf
          .text(String(p.value), x(p.x), at(p.y) - 4, { align: 'center' })
          .text(p.label, x(p.x), at(1) + 14, { align: 'center' })
      })
      pdf.setDrawColor(ink[plot.role]).setLineDashPattern([4, 3], 0)
      if (plot.kind === 'cumulative') {
        pts.forEach((p, i) => {
          const prev = pts[i - 1]
          if (prev) pdf.line(x(prev.x), at(prev.guide), x(p.x), at(p.guide))
        })
      } else pdf.line(x(0), at(pts[0]?.guide ?? 0), x(1), at(pts[0]?.guide ?? 0))
      pdf.setLineDashPattern([], 0)
      y += 122
    }
    if (bars) {
      space(chartHeight)
      line(legend, 9)
      for (const { label, row, size } of bars) {
        space(size)
        bar(label, row)
      }
    }
  }
  return pdf
}
