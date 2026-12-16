import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { buildModel } from '@/reports/model'
import { makePdf } from '@/reports/pdf'
import { localClient } from '@/samples/local'
import { counter, draft, sample, terms } from '@/samples/renewal'
import { stats } from '@/site/renewal-stats'
import { baseline, proposal, renewal, support, trial } from '@/site/support'
import { actionsFor, collectResult, saveRun } from '@/ui/client'

afterEach(() => {
  vi.unstubAllGlobals()
})

async function openSandbox() {
  vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } })
  const client = localClient(vi.fn(), renewal)
  const { recent } = await client.call('welcome', {})
  const review = recent.find((item) => item.title === 'Support renewal')
  const agreement = recent.find((item) => item.title === 'Support agreement')
  if (!review?.latest || !agreement?.watch) throw Error('Missing renewal or active agreement')
  const session = await collectResult(client, review.id, review.latest)
  return { client, review, agreement, session }
}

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
    }
    expect(page).toContain('76 of 100 on time')
    expect(page).toContain('95 needed')
    expect(page).toContain('24 Jira requests would have been late')
    expect(page).toContain('3 hours for Core</strong> and <strong>4 for Integrations')
    expect(page).toContain('95 of 100 replies on time')
    expect(counter.limits).toEqual([
      { service: 'Core', minutes: 180 },
      { service: 'Integrations', minutes: 240 },
    ])
    expect(replay(support, counter).monthly[0]).toMatchObject({ met: 95, covered: 100 })
    expect(proposal.monthly[0]?.met).toBe(76)
    expect(replay(sample, draft).monthly[0]).toMatchObject({ met: 88, covered: 90 })
  })

  it('tests a longer Core deadline separately from the full counteroffer', () => {
    const core = replay(support, changeLimit(proposal.terms, 'Core', 180))
    expect(trial.limits).toEqual(core.terms.limits)
    expect(core.terms.limits).toEqual([
      { service: 'Core', minutes: 180 },
      { service: 'Integrations', minutes: 120 },
    ])
    expect(stats.proposed).toMatchObject({ met: 76, covered: 100, rate: '76%' })
    expect(stats.trial).toMatchObject({ met: 87, covered: 100, rate: '87%' })
    expect(stats.offer).toMatchObject({ met: 95, covered: 100, rate: '95%' })
  })

  it('opens the same proposal and active terms from the workspace', async () => {
    const { client, review, session, agreement } = await openSandbox()
    const data = await client.call('open', { review: review.id })
    expect(JSON.stringify(data.source.passages)).toContain('2 hours for Core and Integrations')
    expect(session.results.map((run) => run.monthly[0]?.met)).toEqual([95, 76, 95])
    expect(session.analysis.snapshot).toEqual(support)
    expect(session.brief?.impact).toContain('19 more replies late')
    expect(session.brief?.evidence).toContain('14 were for Core and 10 for Integrations')
    const live = await client.call('live', { review: agreement.id })
    expect(live?.result).toEqual(baseline)
    const missed = live?.result.rows.filter((row) => row.status === 'missed') ?? []
    expect(
      missed.map((row) => support.tickets.find((ticket) => ticket.id === row.id)?.key),
    ).toEqual(['HELP-88', 'HELP-89', 'HELP-90', 'HELP-99', 'HELP-100'])
    expect(missed.map((row) => ((row.reply?.at ?? 0) - (row.deadline ?? 0)) / 60_000)).toEqual([
      30, 30, 30, 60, 60,
    ])
  })

  it('saves revised deadlines in history and exports the same results for every audience', async () => {
    const { client, review, session, agreement } = await openSandbox()
    const scenarios = [
      ...session.analysis.scenarios.slice(0, 2),
      changeLimit(counter, 'Integrations', 180),
    ]
    const run = await saveRun(client, review.id, support.id, scenarios)
    const revised = await collectResult(client, review.id, run)
    expect(revised.brief).toBeUndefined()
    const actions = actionsFor(client, revised, 'local')
    for (const audience of ['Executive', 'Operations', 'Negotiation'] as const) {
      const report = await actions.report(
        revised,
        { audience, charts: true, detailed: false, evidence: false },
        crypto.randomUUID(),
      )
      const model = buildModel(await actions.export(revised, report), report)
      expect(model.sections.find((s) => s.chart)?.chart?.rows.map((r) => r.met)).toEqual([
        95, 76, 87,
      ])
      expect(
        model.sections.find((s) => s.heading === 'Tested wording for review')?.lines.at(-1),
      ).toContain('3 hours for Core and Integrations')
      expect(JSON.stringify(model)).not.toMatch(
        /fictional|sample|example|northwind|confluence page/i,
      )
      expect(makePdf(model).output().startsWith('%PDF-')).toBe(true)
    }
    const history = await client.call('open', { review: review.id, history: true })
    expect(history.runs).toEqual([run, session.analysis.id])
    expect(history.reports).toHaveLength(3)
    expect((await client.call('live', { review: agreement.id }))?.result).toEqual(baseline)
    const fresh = await openSandbox()
    expect(fresh.session.results.at(-1)?.monthly[0]?.met).toBe(95)
  })
})
