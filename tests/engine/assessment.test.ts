import { describe, expect, it } from 'vitest'
import { dayMs, deliveryForecast, historyDays } from '@/engine/delivery'
import { assessment, compare, suggestion } from '@/reports/assessment'
import { layout, series } from '@/reports/series'
import type { Obligation } from '@/shared/insights'
import type { Investigation, Work } from '@/shared/investigation'

const checked = Date.UTC(2026, 11, 17)
const work: Work = { quantity: 40, unit: 'pull request', days: 42, chart: 'trend' }
const term: Obligation = {
  kind: 'delivery',
  subject: 'Merge target',
  passage: 'p1',
  quote: 'Merge 40 pull requests within six weeks.',
  work,
}
const counts = Array.from({ length: historyDays }, (_, i) => (i % 4 === 0 ? 0 : 1))
const raw = { counts, through: checked }
const result = deliveryForecast(40, 42, checked + dayMs / 2, raw)
const data: Investigation = { result, series: raw, checked, quantity: 40, days: 42, gaps: [] }
const settings = { audience: 'Executive' as const, charts: true, detailed: true, evidence: false }
describe('Shared delivery review', () => {
  it('uses verified completions in the chart, counteroffer and report', () => {
    const chart = series(work, result, 40)
    expect(chart?.kind).toBe('trend')
    expect(chart?.points.map((p) => p.value)).toEqual(result.periods.map((p) => p.completed))
    expect(assessment(term, data, settings).sections[1]?.plot).toEqual(chart)
    expect(assessment(term, data, { ...settings, charts: false }).sections[1]?.plot).toBeUndefined()
    const cumulative = series({ ...work, chart: 'cumulative' }, result, 40)
    if (!cumulative) throw Error('Missing cumulative series')
    expect(cumulative.points.at(-1)?.value).toBe(result.completed)
    expect(layout(cumulative).at(-1)?.guide).toBe(0)
    expect(series({ ...work, chart: 'table' }, result, 40)).toBeUndefined()
    expect(series({ ...work, chart: 'bars' }, result, 40)?.kind).toBe('bars')
    const offer = suggestion(data)
    if (!offer) throw Error('Missing counteroffer')
    expect(compare(data, offer).result?.status).toBe('consistent')
    expect(data.result?.status).toBe('short')
  })
  it('shows independent verified totals during a Jira outage and keeps them out of negotiation copies', () => {
    const partial: Investigation = {
      checked,
      gaps: ['History pending'],
      issue: 'Jira unavailable',
      work: { team: 'Engineering', payroll: { month: '2026-10', cents: 300000 } },
    }
    const internal = assessment(term, partial, settings)
    const external = assessment(term, partial, { ...settings, audience: 'Negotiation' })
    expect(internal.sections.some((s) => s.plot)).toBe(false)
    expect(JSON.stringify(internal)).toContain('USD 3000.00')
    expect(JSON.stringify(internal)).toContain('Jira unavailable')
    expect(JSON.stringify(external)).not.toMatch(/Engineering|3000|Gusto|Jira unavailable/)
    expect(suggestion(partial)).toBeUndefined()
  })
})
