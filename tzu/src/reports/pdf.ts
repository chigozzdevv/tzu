import { jsPDF } from 'jspdf'
import type { Tally } from '@/engine/types'
import type { Model } from '@/reports/model'
import { pct } from '@/ui/format'

export function makePdf(model: Model) {
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  pdf.setProperties({ title: model.title, author: 'Tzu Contracts' })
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
    y = 84
  }
  function space(h: number) {
    if (y + h > 790) {
      pdf.addPage()
      head()
    }
  }
  function line(text: string, size = 10, bold = false) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
    for (const piece of pdf.splitTextToSize(text, 510) as string[]) {
      space(size * 1.5)
      pdf.setTextColor(bold ? '#6e245a' : '#253c35').text(piece, 42, y)
      y += size * 1.45
    }
    y += 4
  }
  function bar(name: string, m: Tally) {
    space(45)
    line(name + '   /   ' + pct(m.rate), 10, true)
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
  for (const section of model.sections) {
    y += 9
    space(62)
    line(section.heading, 14, true)
    for (const text of section.lines) line(text)
    if (section.chart) {
      const { names, rows } = section.chart
      space(64)
      line('Bar order    /    Met, missed, unresolved, excluded', 9)
      for (const [i, row] of rows.entries()) bar(names[i] ?? 'Terms', row)
    }
  }
  return pdf
}
