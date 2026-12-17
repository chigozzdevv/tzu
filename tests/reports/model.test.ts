import { describe, expect, it } from 'vitest'
import { replay } from '@/engine/replay'
import { buildModel } from '@/reports/model'
import { makePdf } from '@/reports/pdf'
import { counter, current, draft, retained } from '@/samples/renewal'
import { example } from '@/samples/session'
import type { Report } from '@/shared/review'

const exampleState = example([current, draft, retained, counter])
const report: Report = {
  id: 'report',
  run: exampleState.analysis.id,
  created: Date.now(),
  revision: 1,
  settings: { audience: 'Negotiation', detailed: true, evidence: false, charts: true },
}
describe('Private report model', () => {
  it('labels incremental coverage separately and keeps payroll out of negotiation briefs', () => {
    const partial = example([
      current,
      { ...draft, staffing: { currency: 'USD', hours: 6, hourly: 20 } },
    ])
    const executive = buildModel(partial, {
      ...report,
      run: partial.analysis.id,
      settings: { ...report.settings, audience: 'Executive' },
    })
    expect(JSON.stringify(executive.sections)).toContain('USD 120 per month in extra coverage only')
    expect(JSON.stringify(executive.sections)).not.toContain('undefined base')
    expect(
      executive.sections.find((s) => s.heading === 'Estimated operating cost')?.table?.rows[0],
    ).toEqual([draft.label, 'Not supplied', '6', 'USD 20', 'USD 120 extra only'])
    expect(
      JSON.stringify(buildModel(partial, { ...report, run: partial.analysis.id })),
    ).not.toContain('USD 120')
  })
  it('shows a single review month once and omits blank customer names', () => {
    const session = structuredClone(exampleState)
    session.analysis.settings.scope.customer = ''
    expect(buildModel(session, report).context).toBe(
      'Fictional sample · November 2026 · 100 requests',
    )
  })
  it('keeps the saved summary once in the report and PDF without a separate heading', () => {
    const insight = 'Confirm which public replies qualify.'
    const model = buildModel(exampleState, { ...report, insight })
    expect(model.insight).toBe(insight)
    expect(JSON.stringify(model.sections)).not.toContain(insight)
    expect(JSON.stringify(model)).not.toContain('AI assessment')
    const pdf = makePdf(model)
    const content = pdf.internal.pages.flat().join('\n')
    expect(content.split(insight)).toHaveLength(2)
  })
  it('keeps a monthly comparison with its legend and both bars near a PDF page break', () => {
    const model = buildModel(exampleState, report)
    const chart = model.sections.find((s) => s.chart)?.chart
    if (!chart) throw Error('Expected a monthly comparison')
    const pdf = makePdf({
      ...model,
      context: 'Scope',
      warning: '',
      insight: undefined,
      sections: [
        { heading: 'Background', lines: Array(27).fill('One row') },
        {
          heading: 'November 2026',
          lines: ['Original terms', 'Revised terms', 'Results'],
          chart: { names: ['Proposal', 'Counteroffer'], rows: chart.rows.slice(0, 2) },
        },
      ],
    })
    expect(pdf.getNumberOfPages()).toBe(2)
    const page = pdf.internal.pages.slice(2).flat().join('\n')
    for (const text of ['November 2026', 'All requests', 'Proposal', 'Counteroffer'])
      expect(page).toContain(text)
  })
  it('carries all four scored alternatives and no request keys by default', () => {
    const model = buildModel(exampleState, report)
    const all = JSON.stringify(model)
    for (const line of [
      '95 / 100',
      '88 / 90',
      '93 / 100',
      '10 left coverage',
      '2 newly missed',
      '97.8%',
      'Fictional sample',
    ])
      expect(all).toContain(line)
    expect(all).not.toContain('HELP-')
    expect(model.sections.find((s) => s.chart)?.chart?.rows.map((r) => r.covered)).toEqual([
      100, 90, 100, 100,
    ])
    const pdf = makePdf(model)
    expect(pdf.output().slice(0, 5)).toBe('%PDF-')
    expect(pdf.getNumberOfPages()).toBe(1)
    const page = pdf.internal.pages.flat().join('\n')
    for (const text of [
      'November 2026',
      'Current',
      'Draft',
      'Keep integrations',
      'Counteroffer',
      '95 / 100',
      '88 / 90',
      '97.8%',
      'References',
    ])
      expect(page).toContain(text)
  })
  it('separates unresolved months from misses in the web and PDF summary', () => {
    const preview = structuredClone(exampleState)
    const { snapshot } = preview.analysis
    snapshot.tickets = snapshot.tickets.slice(0, 1)
    snapshot.gaps = ['Single request preview. No monthly recommendation.']
    preview.results = preview.analysis.scenarios.map((terms) => replay(snapshot, terms))
    const model = buildModel(preview, report)
    expect(model.context).toMatch(/1 request$/)
    expect(model.warning).toContain('Withhold recommendations')
    const summary = model.sections.find((s) => s.heading === 'Monthly performance')
    expect(summary?.lines[0]).toContain('0 met the target, 0 below target, 1 unresolved.')
    const full = buildModel(exampleState, report)
    expect(full.sections.find((s) => s.heading === 'Monthly performance')?.lines[2]).toContain(
      '0 met the target, 1 below target, 0 unresolved.',
    )
  })
  it('shows a rate range only when an unresolved request can change the result', () => {
    const complete = buildModel(exampleState, report)
    expect(JSON.stringify(complete.sections)).not.toContain('Possible rate')
    const partial = structuredClone(exampleState)
    const { snapshot, scenarios } = partial.analysis
    snapshot.tickets = snapshot.tickets.map((t, i) =>
      i === 0 ? { ...t, complete: false, events: [] } : t,
    )
    partial.results = scenarios.map((terms) => replay(snapshot, terms))
    const model = buildModel(partial, report)
    expect(JSON.stringify(model.sections)).toContain('94.0% to 95.0%')
  })
  it('summarizes empty months once while preserving measured results in the report', () => {
    const multi = structuredClone(exampleState)
    multi.analysis.snapshot.from = '2026-09'
    multi.results = multi.analysis.scenarios.map((t) => replay(multi.analysis.snapshot, t))
    const model = buildModel(multi, report)
    expect(model.sections.filter((s) => s.chart)).toHaveLength(1)
    expect(model.sections.find((s) => s.heading === 'Monthly performance')?.lines).toContain(
      'No requests in 2 months.',
    )
    expect(model.sections.find((s) => s.heading === 'November 2026')?.lines[0]).toContain(
      '95 / 100',
    )
  })
  it('includes scoped event references only on request', () => {
    const model = buildModel(exampleState, {
      ...report,
      settings: { ...report.settings, evidence: true },
    })
    expect(model.sections.find((s) => s.heading.startsWith('HELP-89 '))?.lines.join(' ')).toContain(
      'arrived late',
    )
  })
  it('uses the measured outcomes and keeps changes in coverage distinct from the rate', () => {
    const model = buildModel(exampleState, {
      ...report,
      settings: { ...report.settings, charts: false },
    })
    const month = model.sections.find((s) => s.kind === 'month')
    expect(month?.chart).toBeUndefined()
    expect(month?.table?.rows[1]).toEqual(['Draft', '88 / 90', '97.8%', '2', '10', 'Meets target'])
    expect(month?.changes?.rows[0]).toEqual(['Draft', '10', '0', '2', '90 / 90', '88 / 90'])
    const output = makePdf(model).internal.pages.flat().join('\n')
    expect(output).toContain('88 / 90')
    expect(output).not.toContain('All requests')
  })
  it('repeats headers across pages, wraps long cells and keeps each row exactly once', () => {
    const rows = Array.from({ length: 85 }, (_, i) => [
      'Item number ' + i + '.',
      i === 30 ? 'Long explanation '.repeat(450) + 'final word' : 'Detail',
    ])
    const pdf = makePdf({
      title: 'Operations',
      warning: '',
      context: 'Scope',
      sections: [
        {
          heading: 'Work history',
          lines: ['Alternative text for the clipboard'],
          table: { columns: ['Work item', 'Outcome'], rows, notes: ['End of records.'] },
        },
      ],
    })
    const pages = pdf.internal.pages.slice(1).map(String)
    expect(pages.length).toBeGreaterThan(3)
    for (const page of pages) {
      expect(page).toContain('Work item')
      expect(page).toContain('Outcome')
    }
    const all = pages.join('\n')
    expect(all).not.toContain('Alternative text for the clipboard')
    for (const [label] of rows) expect(all.split(label ?? '')).toHaveLength(2)
    expect(all).toContain('final word')
    expect(pages.at(-1)).toContain('End of records.')
  })
  it('keeps the source with references and presents the figures before the assumptions', () => {
    const model = buildModel(exampleState, {
      ...report,
      settings: { ...report.settings, audience: 'Executive' },
    })
    const pages = makePdf(model).internal.pages.slice(1).map(String)
    expect(pages[0]).toContain('97.8%')
    expect(pages.at(-1)).toContain('Source and assumptions')
    expect(pages.at(-1)).toContain('References')
  })
  it('rejects a mixed run and mismatched evidence', () => {
    expect(() => buildModel(exampleState, { ...report, run: 'unrelated' })).toThrow()
    const corrupt = structuredClone(exampleState)
    corrupt.results[1]?.rows.pop()
    expect(() => buildModel(corrupt, report)).toThrow()
  })
})
