import { afterEach, describe, expect, it, vi } from 'vitest'
import { changeLimit } from '@/engine/optimize'
import { replay } from '@/engine/replay'
import { buildModel } from '@/reports/model'
import { makePdf } from '@/reports/pdf'
import { localClient } from '@/samples/local'
import { delivery, examples } from '@/site/scenarios'
import { stats } from '@/site/stats'
import { offer, proposal, resolution, support, trial } from '@/site/support'
import { actionsFor, collectResult, saveRun } from '@/ui/client'

afterEach(() => vi.unstubAllGlobals())

const settings = { charts: true, detailed: false, evidence: false }
async function openSandbox() {
  vi.stubGlobal('window', { location: { origin: 'http://localhost:5173' } })
  const client = localClient(vi.fn(), examples())
  const { recent } = await client.call('welcome', {})
  function page(key: string) {
    const found = recent.find((item) => item.page === key)
    if (!found) throw Error('Missing example ' + key)
    return found
  }
  const review = page('service')
  const agreement = page('service-monitor')
  if (!review.latest || !agreement.watch) throw Error('Missing service review or replay')
  const session = await collectResult(client, review.id, review.latest)
  return { client, review, agreement, session, page }
}

describe('public contract examples', () => {
  it('reproduces the delivery figures from distinct Jira issues', () => {
    const items = delivery.history?.items ?? []
    expect(new Set(items.map((item) => item.key)).size).toBe(164)
    expect(items.filter((item) => item.done)).toHaveLength(128)
    expect(stats.delivery).toMatchObject({
      total: 164,
      quantity: 15,
      days: 42,
      reserved: 36,
      required: 51,
      best: 39,
      met: 0,
      counts: [39, 30, 22, 37],
      trial: { quantity: 15, days: 56, required: 51, met: 1, periods: 3 },
      offer: { quantity: 2, days: 56, required: 38, met: 3, counts: [39, 51, 38] },
    })
  })
  it('keeps revisions separate from the delivery replay and saved report', async () => {
    const { client, page } = await openSandbox()
    const review = page('delivery').id
    const { delivery: original } = await client.call('open', { review })
    if (!original || !delivery.stamp) throw Error('Missing delivery assessment.')
    const input = {
      review,
      inquiry: original.inquiry,
      stamp: delivery.stamp,
      revision: original.revision,
    }
    const save = {
      ...input,
      selection: original.id,
      settings: { ...settings, audience: 'Executive' as const },
      operation: crypto.randomUUID(),
      save: true,
    }
    const { report } = await client.call('deliveryReport', save)
    const edit = { ...input, offer: { quantity: 12, days: 70 }, reason: '', notify: false }
    const changed = await client.call('recordDelivery', edit)
    expect(changed.record.revision).toBe(2)
    await expect(client.call('recordDelivery', edit)).rejects.toThrow(/Reopen/)
    expect(
      (await client.call('deliveryReport', { ...save, record: report.id, save: false })).data
        .selection?.offer,
    ).toEqual({ quantity: 2, days: 56 })
    const progress = await client.call('deliveryProgress', { review: page('delivery-monitor').id })
    expect(progress).toMatchObject({ target: 51, done: 37, status: 'missed' })
  })
  it('compares 12 months of base rent with the prior year and a separate offer', async () => {
    expect(stats.lease).toMatchObject({
      previous: '$249,256.44',
      annual: '$256,734.12',
      increase: '$7,477.68',
      offer: '$21,000',
      tested: '$252,000',
      saving: '$4,734.12',
    })
    const { client, page } = await openSandbox()
    const { plan, source } = await client.call('open', { review: page('lease').id })
    expect(plan?.plan).toEqual(examples().lease.plan)
    expect(source.passages[0]?.text).toContain(stats.lease.monthly)
    expect(source.passages[0]?.text).not.toContain(stats.lease.offer)
  })
  it('gives a Friday ticket a Saturday deadline even when resolved on Monday', () => {
    expect(support.tickets.find((ticket) => ticket.id === 'INC0026950')?.created).toBe(
      Date.parse('2016-05-06T15:21:00Z'),
    )
    expect(proposal.rows.find((row) => row.id === 'INC0026950')).toMatchObject({
      status: 'missed',
      deadline: Date.parse('2016-05-07T15:21:00Z'),
      resolved: Date.parse('2016-05-09T08:38:00Z'),
    })
  })
  it('finds the first whole-day deadline to reach 90% for the May cohort', () => {
    expect(new Set(support.tickets.map((t) => t.key)).size).toBe(81)
    expect(stats.service).toMatchObject({
      hours: 24,
      target: 90,
      met: 44,
      total: 81,
      rate: 54.3,
      missed: 37,
      weekendMisses: 13,
      trial: { met: 58, rate: 71.6 },
      offer: { met: 73, rate: 90.1 },
      offerDays: 13,
    })
    expect(replay(support, changeLimit(resolution, 'Priority 2', 12 * 1440)).monthly[0]?.met).toBe(
      71,
    )
    expect(changeLimit(offer, 'Priority 2', 72 * 60)).toEqual(trial)
  })
  it('opens the same evidence in the review and a separate replay of the proposal', async () => {
    const { client, review, session, agreement } = await openSandbox()
    const data = await client.call('open', { review: review.id })
    expect(data.source.passages[0]?.text).toContain('90% of priority 2 incidents within 24 hours')
    expect(session.results.map((run) => run.monthly[0]?.met)).toEqual([44, 73])
    expect(session.analysis.snapshot).toEqual(support)
    expect(session.brief?.impact).toContain('29 more on time')
    expect(session.brief?.evidence).toContain('37 of 81 incidents')
    const live = await client.call('live', { review: agreement.id })
    expect(live?.result).toEqual(proposal)
    expect(live?.result.rows.filter((row) => row.status === 'missed')).toHaveLength(37)
  })
  it('saves revised deadlines in history and exports matching results for every audience', async () => {
    const { client, review, session, agreement } = await openSandbox()
    const run = await saveRun(client, review.id, support.id, [resolution, trial])
    const revised = await collectResult(client, review.id, run)
    expect(revised.brief).toBeUndefined()
    const actions = actionsFor(client, revised, 'local')
    for (const audience of ['Executive', 'Operations', 'Negotiation'] as const) {
      const report = await actions.report(revised, { audience, ...settings }, crypto.randomUUID())
      const model = buildModel(await actions.export(revised, report), report)
      expect(model.sections.find((s) => s.chart)?.chart?.rows.map((r) => r.met)).toEqual([44, 58])
      expect(
        model.sections.find((s) => s.heading === 'Tested wording for review')?.lines.at(-1),
      ).toContain('72 hours')
      expect(model.context).toContain('Tzu sandbox')
      expect(JSON.stringify(model)).not.toMatch(/fictional|sample|northwind|confluence page/i)
      expect(makePdf(model).output().startsWith('%PDF-')).toBe(true)
    }
    const history = await client.call('open', { review: review.id, history: true })
    expect(history.runs).toEqual([run, session.analysis.id])
    expect(history.reports).toHaveLength(3)
    expect((await client.call('live', { review: agreement.id }))?.result).toEqual(proposal)
    const fresh = await openSandbox()
    expect(fresh.session.results.at(-1)?.monthly[0]?.met).toBe(73)
  })
})
