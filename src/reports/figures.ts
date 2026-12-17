import type { jsPDF } from 'jspdf'
import type { Section } from '@/reports/model'
import { color, margin, type Part, type PrintLayout, width } from '@/reports/print'
import { ink, layout, type Plot } from '@/reports/series'
import { requestCount } from '@/ui/format'

export function historyFigures(pdf: jsPDF, page: PrintLayout, plots: Plot[]): Part[] {
  if (!plots.length) return []
  const series = plots.filter((p) => p.points.length)
  const limit = Math.max(
    1,
    ...series.flatMap((p) => [
      p.target * (p.kind === 'cumulative' ? p.points.length : 1),
      ...p.points.map((v) => v.value),
    ]),
  )
  const pair = series.length === 2 && series.every((p) => p.points.length <= 5)
  const span = pair ? (width - 26) / 2 : width
  const groups = pair ? [series] : series.map((p) => [p])
  return groups.map((group) => ({
    height: 139,
    draw(y) {
      group.forEach((plot, i) => {
        const pts = layout(plot, limit)
        const x = margin + i * (span + 26)
        const px = (n: number) => x + n * span
        const py = (n: number) => y + 42 + 69 * n
        const hue = ink[plot.role]
        const name = plot.role === 'proposal' ? 'Proposal' : 'Counteroffer'
        const title = plot.kind === 'cumulative' ? 'Cumulative completions' : 'Completed per period'
        const target = 'Target ' + plot.target + (plot.kind === 'cumulative' ? ' per period' : '')
        page.text(
          series.length > 1 ? name + ' · ' + title.toLowerCase() : title,
          x,
          y + 15,
          10,
          true,
          color.text,
        )
        page.text(target, px(1), y + 15, 9, true, hue, 'right')
        pdf.setLineWidth(0.6).setDrawColor(color.line).line(x, py(1), px(1), py(1))
        const w = Math.min(42, (span * 0.43) / pts.length)
        pts.forEach((p, j) => {
          const prev = pts[j - 1]
          if (plot.kind === 'bars') {
            if (p.value)
              pdf.setFillColor(ink.current).rect(px(p.x) - w / 2, py(p.y), w, py(1) - py(p.y), 'F')
          } else if (prev)
            pdf
              .setLineWidth(1.4)
              .setDrawColor(ink.current)
              .line(px(prev.x), py(prev.y), px(p.x), py(p.y))
        })
        pdf.setLineWidth(1.1).setDrawColor(hue).setLineDashPattern([4, 3], 0)
        if (plot.kind === 'cumulative') {
          pts.forEach((p, j) => {
            const prev = pts[j - 1]
            if (prev) pdf.line(px(prev.x), py(prev.guide), px(p.x), py(p.guide))
          })
        } else pdf.line(x, py(pts[0]?.guide ?? 0), px(1), py(pts[0]?.guide ?? 0))
        pdf.setLineDashPattern([], 0)
        pts.forEach((p) => {
          if (plot.kind !== 'bars') pdf.setFillColor(ink.current).circle(px(p.x), py(p.y), 2.4, 'F')
          const value = String(p.value)
          const labelY = py(p.y) - 6
          const size = pdf.setFont('helvetica', 'bold').setFontSize(9).getTextWidth(value) + 5
          pdf.setFillColor('#ffffff').rect(px(p.x) - size / 2, labelY - 8, size, 10, 'F')
          page.text(value, px(p.x), labelY, 9, true, color.text, 'center')
          page.text(p.label, px(p.x), py(1) + 15, 9, false, color.sub, 'center')
        })
      })
    },
  }))
}

export function serviceBars(
  pdf: jsPDF,
  page: PrintLayout,
  chart: NonNullable<Section['chart']>,
): Part[] {
  if (!chart.rows.length) return []
  const keys = [
    ['Met', ink.positive],
    ['Missed', ink.short],
    ['Unresolved', '#d4a341'],
    ['Excluded', '#d7d7df'],
  ] as const
  const legend: Part = {
    height: 25,
    keep: true,
    draw(y) {
      page.text('All requests', margin, y + 15, 9, true, color.sub)
      keys.forEach(([label, tint], i) => {
        const x = margin + 81 + i * 99
        pdf.setFillColor(tint).rect(x, y + 8, 7, 7, 'F')
        page.text(label, x + 12, y + 15, 9, false, color.sub)
      })
    },
  }
  return [
    legend,
    ...chart.rows.map((row, i): Part => {
      const title = chart.names[i] ?? 'Terms'
      const label = page.wrap(title, 9, false, 124)
      const h = Math.max(19, label.length * 12 + 6)
      return {
        height: h,
        repeat: legend,
        draw(y) {
          label.forEach((s, i) => {
            page.text(s, margin, y + 12 + i * 12, 9, false, color.text)
          })
          const counts = [row.met, row.missed, row.unknown + row.pending + row.scope, row.excluded]
          const total = counts.reduce((a, b) => a + b, 0)
          if (!total) return
          let x = margin + 132
          keys.forEach(([, tint], j) => {
            const length = ((counts[j] ?? 0) * (width - 218)) / total
            if (length) pdf.setFillColor(tint).rect(x, y + 4, length, 8, 'F')
            x += length
          })
          page.text(requestCount(total), margin + width, y + 12, 9, true, color.sub, 'right')
        },
      }
    }),
  ]
}
