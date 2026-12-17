import type { Model } from '@/reports/model'
import { redactor } from '@/shared/redact'
import type { ReportTable } from '@/shared/review'

export function shareable(model: Model): Model {
  const { mask } = redactor()
  const seen = new Map<string, string>()
  function clean(text: string) {
    const previous = seen.get(text)
    if (previous !== undefined) return previous
    const value = mask(text)
    seen.set(text, value)
    return value
  }
  function table(data: ReportTable): ReportTable {
    return {
      columns: data.columns.map(clean),
      rows: data.rows.map((row) => row.map(clean)),
      ...(data.widths && { widths: data.widths }),
      ...(data.left && { left: data.left }),
      ...(data.notes && { notes: data.notes.map(clean) }),
    }
  }
  return {
    title: clean(model.title),
    context: clean(model.context),
    warning: clean(model.warning),
    ...(model.insight && { insight: clean(model.insight) }),
    sections: model.sections.map((s) => ({
      ...(s.kind && { kind: s.kind }),
      heading: clean(s.heading),
      lines: s.lines.map(clean),
      ...(s.table && { table: table(s.table) }),
      ...(s.changes && { changes: table(s.changes) }),
      ...(s.plot && {
        plot: { ...s.plot, points: s.plot.points.map((p) => ({ ...p, label: clean(p.label) })) },
      }),
      ...(s.chart && { chart: { names: s.chart.names.map(clean), rows: s.chart.rows } }),
    })),
  }
}
