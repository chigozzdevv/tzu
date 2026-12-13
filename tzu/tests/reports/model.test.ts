import { describe, expect, it } from 'vitest'
import { buildModel } from '@/reports/model'
import { makePdf } from '@/reports/pdf'
import { counter, current, draft, retained } from '@/samples/renewal'
import { example, sandboxActions } from '@/samples/session'

const exampleState = example([current, draft, retained, counter])
const report = await sandboxActions.report(
  exampleState,
  { audience: 'Negotiation', detailed: true, evidence: false, charts: true },
  'report',
)
describe('Private report model', () => {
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
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1)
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
  it('rejects a mixed run and mismatched evidence', () => {
    expect(() => buildModel(exampleState, { ...report, run: 'unrelated' })).toThrow()
    const corrupt = structuredClone(exampleState)
    corrupt.results[1]?.rows.pop()
    expect(() => buildModel(corrupt, report)).toThrow()
  })
})
