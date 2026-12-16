import { expect, type Page, test } from '@playwright/test'
import { replay } from '@/engine/replay'
import type { Terms } from '@/engine/types'
import { simulate } from '@/forecast/simulate'
import { example } from '@/samples/session'
import type { Input } from '@/shared/invoke'

const now = Date.parse('2026-12-14T12:00Z')
async function open(
  page: Page,
  {
    short,
    archived,
    resolution,
  }: { short?: boolean; archived?: boolean; resolution?: boolean } = {},
) {
  await page.clock.setFixedTime(now)
  const session = example()
  const review = 'a'.repeat(30),
    run = 'b'.repeat(30)
  session.analysis.snapshot = {
    ...session.analysis.snapshot,
    from: short ? '2026-11' : '2026-06',
    through: '2026-11',
    cutoff: now,
    zone: 'UTC',
    tickets: Array.from({ length: short ? 60 : 366 }, (_, i) => {
      const created =
        Date.parse((short ? '2026-11' : '2026-06') + '-01T09:00Z') + Math.floor(i / 2) * 86400000
      return {
        id: String(i),
        key: 'HELP-' + i,
        created,
        updated: 'stable',
        service: 'Support',
        complete: !resolution,
        ...(resolution && { resolved: created + 60000 }),
        events: resolution
          ? []
          : [{ id: String(i), kind: 'support' as const, at: created + 60000 }],
      }
    }),
  }
  const snapshot = session.analysis.snapshot
  const proposal: Terms = {
    label: 'Proposal',
    ...(resolution && { metric: 'resolution' as const }),
    target: 9500,
    limits: [{ service: 'Support', minutes: 60 }],
  }
  const counter = {
    ...proposal,
    label: 'Counteroffer',
    limits: [{ service: 'Support', minutes: 120 }],
  }
  Object.assign(session.analysis, { review, id: run, scenarios: [proposal, counter] })
  session.analysis.settings.scope.zone = 'UTC'
  if (resolution) {
    session.analysis.settings.resolutionOnly = true
    session.analysis.settings.scope.support = []
    session.analysis.settings.scope.bots = []
  }
  session.results = session.analysis.scenarios.map((t) => replay(snapshot, t))
  session.expires = now + 30 * 86400000
  session.analysis.source.expires = session.expires
  session.editableUntil = archived ? now - 86400000 : now + 7 * 86400000
  if (archived)
    session.decisions = [
      {
        id: 'approved',
        run,
        revision: 1,
        selected: 0,
        created: now - 8 * 86400000,
        status: 'approve',
        reason: 'Confirmed',
      },
    ]
  session.staffing = {
    values: { currency: 'USD', base: 2000, hourly: 20, pool: 'Desk', capacity: 60 },
    conflicts: [],
    effort: snapshot.tickets.map((t) => ({
      id: t.id,
      ...(resolution ? { resolution: 40 } : { reply: 40 }),
    })),
  }
  const source = { id: 'direct', title: 'Support terms', kind: 'text', passages: [] }
  const responses = new Map()
  await page.exposeFunction(
    'reviewCall',
    (method: string, args: Input<'forecast'> & { id: string }) => {
      switch (method) {
        case 'readFeed':
          return null
        case 'welcome':
          return {
            jira: true,
            installation: 'site',
            recent: [
              {
                id: 'other',
                title: 'Other',
                watch: {
                  terms: {
                    staffing: {
                      pool: 'Desk',
                      hours: 40,
                      capacity: 60,
                      currency: 'USD',
                      base: 2000,
                      hourly: 20,
                    },
                  },
                },
              },
            ],
          }
        case 'open':
          return {
            review: { id: review },
            source,
            jira: true,
            canEdit: true,
            runs: [run],
            rules: [],
          }
        case 'authors':
        case 'examples':
          return []
        case 'result':
          return session
        case 'forecast': {
          const id = String(responses.size)
          responses.set(
            id,
            simulate(
              snapshot,
              now,
              [proposal, ...(args.offer ? [args.offer] : [])],
              args.plan,
              session.staffing?.effort ?? [],
            ),
          )
          return { id }
        }
        case 'projection':
          return { id: args.id, output: responses.get(args.id) }
        default:
          throw Error(method)
      }
    },
  )
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(){return {history:{location:{pathname:'/reviews/${review}/runs/${run}'},listen(){return ()=>{}}},client:{call:window.reviewCall}}}`,
    }),
  )
  await page.route('**/workload', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="940" height="1560"></iframe>',
    }),
  )
  await page.goto('/workload')
  return page.frameLocator('iframe')
}
test('a short history prompts for complete months and leaves collection to the reviewer', async ({
  page,
}) => {
  const app = await open(page, { short: true })
  await expect(app.getByText(/six complete months/)).toBeVisible()
  await expect(app.getByText('Test staffing')).toHaveCount(0)
  await app.getByText('Set history').click()
  await expect(app.locator('[name=from]')).toHaveValue('2026-06')
  await expect(app.locator('[name=through]')).toHaveValue('2026-11')
})
for (const resolution of [false, true])
  test(
    (resolution ? 'Resolution' : 'First reply') +
      ' prices the smallest tested shift, flags shared capacity and invalidates the offer on edit',
    async ({ page }) => {
      const app = await open(page, { resolution })
      await expect(app.getByText('62 requests', { exact: true })).toBeVisible()
      await app.getByText('Forecast accuracy').click()
      await expect(
        app.getByRole('table', { name: 'Demand backtest' }).getByRole('row'),
      ).toHaveCount(4)
      if (resolution) {
        await app.getByText('Complete cost estimate').click()
        const form = app.getByRole('dialog')
        await expect(form.locator('input:visible')).toHaveCount(0)
        await form.getByText('Test staffing').click()
        await expect(form).toHaveCount(0)
      } else await app.getByText('Test staffing').click()
      await expect(app.getByText(/366 measurements/)).toBeVisible()
      await app.getByText('Test extra coverage').click()
      const frame = page.locator('iframe')
      await frame.evaluate((el) => el.setAttribute('width', '320'))
      for (const key of ['shift0', 'extra']) {
        for (const box of await app.locator('[name=' + key + 'day]').all()) await box.check()
        await app.locator('[name=' + key + 'people]').fill('1')
        await app.locator('[name=' + key + 'start]').fill('09:00')
        await app.locator('[name=' + key + 'end]').fill(key === 'extra' ? '10:00' : '11:00')
      }
      await app.locator('[name=goal]').fill('90')
      const fits = () => app.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth)
      expect(await fits()).toBe(true)
      await app.getByText('Run forecast').click()
      const results = app.getByRole('table', { name: 'Staffing forecast' })
      await expect(results).toContainText('31h')
      await expect(app.locator('.comparison')).not.toContainText('$2,620')
      await expect(
        app.getByText(/exceeds available capacity by 11 hours in January 2027/),
      ).toBeVisible()
      await expect(results).toContainText('11h short')
      await expect(results).toContainText('$620')
      await expect(app.getByText(/counteroffer costs \$620 less in extra shifts/)).toBeVisible()
      expect(await fits()).toBe(true)
      await frame.evaluate((el) => el.setAttribute('width', '940'))
      await app.getByText('Cost breakdown').click()
      await expect(app.locator('.budget')).toContainText('Forecast')
      await expect(app.locator('.budget')).toContainText('$2,620')
      await app.getByRole('tab', { name: 'Counteroffer' }).click()
      await app.getByRole('button', { name: 'Decrease Support deadline' }).click()
      await expect(app.getByRole('status', { name: 'Simulating shifts' })).toBeVisible()
      await expect(results.getByRole('row')).toHaveCount(2)
      await expect(app.getByText(/counteroffer costs \$620 less/)).toHaveCount(0)
    },
  )

test('explains retention on decision and keeps the same refresh path for archived results', async ({
  page,
}) => {
  const draft = await open(page, { short: true })
  await draft.getByRole('tab', { name: 'Decision' }).click()
  await expect(draft.getByText(/Evidence and reports stay until/)).toContainText('21 Dec 2026')
  await draft.getByRole('button', { name: 'Defer', exact: true }).click()
  await expect(draft.getByText(/Evidence and reports stay until/)).toHaveCount(0)
})

test('preserves signed evidence and routes historical edits through Refresh results', async ({
  page,
}) => {
  const app = await open(page, { short: true, archived: true })
  await expect(app.getByText(/This result is read-only/)).toBeVisible()
  await app.getByRole('tab', { name: 'Counteroffer' }).click()
  await expect(app.getByRole('button', { name: /Increase .* deadline/ })).toHaveCount(0)
  await app.getByRole('tab', { name: 'Decision' }).click()
  await expect(app.getByRole('button', { name: 'Edit decision' })).toHaveCount(0)
  await expect(app.getByRole('button', { name: 'Mark as active' })).toBeVisible()
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Refresh results' }).click()
  await expect(app.getByRole('heading', { name: 'Refresh results' })).toBeVisible()
})
