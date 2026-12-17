import { jsPDF } from 'jspdf'
import { historyFigures, serviceBars } from '@/reports/figures'
import type { Model, Section } from '@/reports/model'
import { color, type Part, printLayout } from '@/reports/print'
import { shareable } from '@/reports/share'

export function makePdf(source: Model) {
  const model = shareable(source)
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
  pdf.setProperties({ title: model.title, author: 'Tzu' })
  const page = printLayout(pdf)
  const { paragraph, group } = page
  group([
    ...paragraph(model.title, 22, true),
    ...paragraph(model.context, 10.5, false, color.sub),
    ...paragraph(model.warning, 10, false, color.brand),
    ...paragraph(model.insight ?? '', 11),
  ])
  const scenarios = model.sections.filter((s) => s.kind === 'scenario')
  const months = model.sections.filter((s) => s.kind === 'month')
  const summary = model.sections.find((s) => s.kind === 'summary')
  const single =
    summary && !summary.table?.notes?.length && months.length === 1 ? months[0] : undefined
  const sourceNotes = model.sections.some((s) => s.kind === 'references')
    ? model.sections.find((s) => s.kind === 'source')
    : undefined
  const sections = model.sections.flatMap((s) => {
    if (s === single || s === sourceNotes) return []
    if (single && s === summary) return [single]
    if (s.kind === 'references' && sourceNotes) return [sourceNotes, s]
    return [s]
  })
  const blocks: { kind?: Section['kind']; parts: Part[] }[] = []
  for (const section of sections) {
    const { kind, table, chart, lines } = section
    if (kind === 'scenario' && !table) continue
    const heading = kind === 'scenario' ? 'Delivery comparison' : section.heading
    const refs = kind === 'references'
    const head = paragraph(heading, refs ? 11 : 13, true, refs ? color.sub : color.text, 7)
    for (const part of head) part.keep = true
    const content: Part[] = []
    if (table?.rows.length) {
      const parts = page.table(table)
      content.push(...parts)
      if (table.notes?.length) {
        const last = parts.at(-1)
        if (last) last.keep = true
        content.push({ height: 7, draw: () => {}, keep: true })
        for (const line of table.notes) content.push(...paragraph(line, 10, false, color.sub))
      }
    } else {
      for (const line of lines)
        content.push(
          ...paragraph(line, refs ? 9 : 10.5, false, refs ? color.sub : color.text, refs ? 2 : 5),
        )
    }
    const plots = (kind === 'scenario' ? scenarios : [section]).flatMap((s: Section) =>
      s.plot ? [s.plot] : [],
    )
    content.push(...historyFigures(pdf, page, plots))
    if (chart) content.push(...serviceBars(pdf, page, chart))
    if (section.changes?.rows.length) {
      content.push({ height: 12, draw: () => {}, keep: true }, ...page.table(section.changes))
    }
    if (!content.length) continue
    const previous = blocks.at(-1)
    const evidence = kind === 'evidence' || kind === 'periods'
    if (
      previous &&
      ((kind === 'references' && previous.kind === 'source') ||
        (evidence && (previous.kind === 'evidence' || previous.kind === 'periods')))
    ) {
      previous.parts.push({ height: 14, draw: () => {}, keep: true }, ...head, ...content)
    } else blocks.push({ kind, parts: [...head, ...content] })
  }
  for (const block of blocks) group(block.parts)
  return page.finish()
}
