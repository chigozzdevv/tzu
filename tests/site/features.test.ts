import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { makePdf } from '@/reports/pdf'
import { counter, draft, sample, terms } from '@/samples/renewal'
import { buildBrief } from '@/site/brief'
import { baseline, late, proposal, support } from '@/site/support'

describe('landing page support renewal', () => {
  it('keeps the published deadlines consistent with the Jira replay', () => {
    const page = readFileSync('site/index.html', 'utf-8')
    for (const [minutes, met] of [
      [120, 76],
      [180, 87],
      [240, 95],
    ] as const) {
      const run = replay(support, terms('First reply', minutes, minutes))
      expect(run.monthly[0]).toMatchObject({ met, covered: 100, missed: 100 - met })
      expect(page).toContain('>' + met + ' / 100<')
    }
    expect(page).toContain('Only 76 of your last 100 replies')
    expect(proposal.monthly[0]?.met).toBe(76)
    expect(replay(sample, draft).monthly[0]).toMatchObject({ met: 88, covered: 90 })
  })

  it('tracks the active terms separately from the editable counteroffer', () => {
    const offer = replay(support, counter)
    const revised = replay(support, changeLimit(counter, 'Integrations', 180))
    expect(offer.monthly[0]).toMatchObject({ met: 95, passed: true })
    expect(revised.monthly[0]).toMatchObject({ met: 87, passed: false })
    expect(baseline.monthly[0]?.missed).toBe(5)
    expect(late.map((item) => item.ticket.key)).toEqual([
      'HELP-88',
      'HELP-89',
      'HELP-90',
      'HELP-99',
      'HELP-100',
    ])
    expect(late.map((item) => item.delay / 60_000)).toEqual([30, 30, 30, 60, 60])
  })

  it('uses the selected deadlines for every audience and the downloadable report', () => {
    const offer = replay(support, changeLimit(counter, 'Integrations', 180))
    for (const audience of ['Executive', 'Operations', 'Negotiation'] as const) {
      const model = buildBrief(offer, audience)
      expect(model.sections.find((s) => s.chart)?.chart?.rows.map((r) => r.met)).toEqual([
        95, 76, 87,
      ])
      expect(model.insight).toContain('87 of 100')
      expect(model.sections.find((s) => s.heading === 'Revised wording')?.lines[0]).toContain(
        '3 hours for Core and Integrations',
      )
      expect(JSON.stringify(model)).not.toMatch(/fictional|sample|example/i)
      const pdf = makePdf(model)
      expect(pdf.output().startsWith('%PDF-')).toBe(true)
    }
  })
})
