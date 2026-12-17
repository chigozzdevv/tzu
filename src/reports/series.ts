import type { DeliveryResult } from '@/engine/delivery'
import type { Work } from '@/shared/investigation'

export const ink = {
  current: '#777985',
  proposal: '#426c99',
  counteroffer: '#6e245a',
  positive: '#187864',
  risk: '#99600b',
  short: '#aa3b32',
}
export type Plot = {
  kind: 'bars' | 'trend' | 'cumulative'
  points: { label: string; value: number }[]
  target: number
  role: 'proposal' | 'counteroffer'
}
export function series(
  work: Work,
  r: DeliveryResult,
  quantity: number,
  alternative = false,
): Plot | undefined {
  if (work.chart === 'table' || r.periods.length < 2 || !r.completed) return
  const kind =
    work.chart === 'cumulative' ? 'cumulative' : work.chart === 'trend' ? 'trend' : 'bars'
  let total = 0
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  })
  const points = r.periods.map((p) => {
    total += p.completed
    return {
      label: formatter.format(Date.parse(p.through)),
      value: kind === 'cumulative' ? total : p.completed,
    }
  })
  return {
    points,
    target: r.reserved + quantity,
    kind,
    role: alternative ? 'counteroffer' : 'proposal',
  }
}
// Each window stands on its own. Surplus completions cannot carry over to the next deadline.
export function periodSeries(work: Work, r: DeliveryResult, quantity: number, alternative = false) {
  return series(
    work.chart === 'cumulative' ? { ...work, chart: 'bars' } : work,
    r,
    quantity,
    alternative,
  )
}
export function layout(plot: Plot, minimum = 1) {
  const count = plot.points.length
  const limit = Math.max(
    minimum,
    ...plot.points.map((p) => p.value),
    plot.target * (plot.kind === 'cumulative' ? count : 1),
  )
  return plot.points.map((p, i) => ({
    ...p,
    x: (i + 0.5) / count,
    y: 1 - p.value / limit,
    guide: 1 - (plot.target * (plot.kind === 'cumulative' ? i + 1 : 1)) / limit,
  }))
}
