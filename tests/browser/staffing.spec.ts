import { expect, type Page, test } from '@playwright/test'
import { counter, current, draft } from '@/samples/renewal'
import { example } from '@/samples/session'
import type { Figures } from '@/shared/staffing'

async function openReview(page: Page, values: Figures, team: boolean, clauses: string[] = []) {
  const session = example([current, draft, counter])
  const review = 'e'.repeat(30)
  const run = 'f'.repeat(30)
  session.analysis.id = run
  session.analysis.review = review
  session.expires = Date.now() + 600000
  session.staffing = { values, conflicts: [], logged: { seconds: 9000, count: 2, total: 100 } }
  const source = {
    id: 'direct',
    title: 'Support',
    kind: 'text',
    passages: clauses.map((text, i) => ({ id: 'p' + i, text, location: 'Staffing plan' })),
  }
  const recent = team
    ? [
        {
          id: 'other',
          title: 'Service desk agreement',
          notices: [],
          watch: {
            terms: {
              staffing: {
                pool: 'Support',
                capacity: 60,
                base: 10000,
                currency: 'USD',
                hourly: 40,
                hours: 40,
              },
            },
          },
        },
      ]
    : []
  let connected = false
  const feed = {
    team: 'Support',
    pairing: 'config',
    connection: 'first',
    receipts: [
      {
        issued: Date.now(),
        data: { month: '2026-11', source: 'gusto', gross: 900000, taxes: 100000, count: 2 },
      },
      { issued: Date.now(), data: { month: '2027-01', source: 'roster', hours: 75, count: 12 } },
    ],
  }
  await page.exposeFunction('pricing', (method: string, input: { connect?: unknown }) => {
    switch (method) {
      case 'readFeed':
        return connected ? feed : null
      case 'changeFeed':
        connected = !!input.connect
        return connected ? { ...feed, receipts: [] } : null
      case 'welcome':
        return { jira: true, installation: 'site', recent }
      case 'open':
        return { review: { id: review }, source, jira: true, canEdit: true, runs: [run] }
      case 'result':
        return session
      default:
        throw Error(method)
    }
  })
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(){
      return {history:{location:{pathname:'/reviews/${review}/runs/${run}'},listen(){return ()=>{}}},client:{call:window.pricing}}
    }`,
    }),
  )
  await page.route('**/pricing', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="900" height="1020"></iframe>',
    }),
  )
  await page.goto('/pricing')
  const app = page.frameLocator('iframe')
  await expect(app.getByRole('tab', { name: 'Impact' })).toBeVisible()
  return app
}

test('fills the team rates and asks just for missing counteroffer hours', async ({ page }) => {
  const app = await openReview(page, { pool: 'Support', current: 0, proposal: 40 }, true)
  await app.getByText('Complete cost estimate').click()
  const budget = app.locator('.budget')
  await expect(budget.getByText('Active contracts', { exact: true })).toBeVisible()
  await expect(budget.getByText(/2.5h of work/)).toBeVisible()
  await expect(budget.locator('input')).toHaveCount(1)
  await expect(budget.getByLabel('Counteroffer')).toHaveValue('')
  await budget.getByLabel('Counteroffer').fill('10')
  await budget.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(budget.getByText(/1,200 less per month/)).toBeVisible()
  await expect(budget.getByText(/40h per month allocated to Service desk agreement/)).toBeVisible()
  await expect(app.getByRole('row', { name: /Capacity/ })).toContainText('20h short')
  await expect(app.getByRole('row', { name: /Capacity/ })).toContainText('10h available')
})

test('previews complete figures without rewriting a saved decision and lets the owner correct them', async ({
  page,
}) => {
  const app = await openReview(page, { current: 0, proposal: 40, counteroffer: 10 }, false, [
    'Base monthly staffing cost: USD 10,000',
    'Cost per extra hour: USD 40',
  ])
  await expect(
    app.getByRole('table', { name: 'Contract comparison' }).getByText('$11,600', { exact: true }),
  ).toBeVisible()
  const budget = app.locator('.budget')
  await budget.getByText('Cost breakdown').click()
  await expect(budget.locator('input')).toHaveCount(0)
  await expect(budget.getByText(/Estimate from Contract and Jira/)).toBeVisible()
  await budget.getByRole('button', { name: 'Edit assumptions' }).click()
  await budget.getByLabel('Cost per extra hour').fill('50')
  await budget.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(budget.getByText(/1,500 less per month/)).toBeVisible()
  await expect(budget.getByRole('button', { name: 'Apply estimate' })).toHaveCount(0)
})

test('shows remaining capacity even if staffing prices have not been supplied', async ({
  page,
}) => {
  const app = await openReview(
    page,
    { pool: 'Support', capacity: 24, proposal: 30, current: 0, counteroffer: 12 },
    false,
  )
  const row = app.getByRole('row', { name: /Capacity/ })
  await expect(row).toContainText('6h short')
  await expect(row).toContainText('12h available')
  await expect(app.getByText('Operating cost', { exact: true })).toHaveCount(0)
  await app.getByText('Complete cost estimate').click()
  await expect(app.locator('.budget input')).toHaveCount(3)
  await expect(app.getByLabel('Base monthly staffing cost')).toBeVisible()
})

test('matches a typed team without copying another contract’s extra hours', async ({ page }) => {
  const app = await openReview(page, {}, true)
  await page.locator('iframe').evaluate((node) => node.setAttribute('width', '320'))
  const budget = app.locator('.budget')
  await budget.getByText('Estimate operating cost').click()
  await expect(budget.getByLabel('Base monthly staffing cost')).toBeVisible()
  await budget.getByLabel('Team', { exact: true }).fill('support')
  await expect(budget.getByLabel('Base monthly staffing cost')).toHaveCount(0)
  await expect(budget.getByLabel('Proposal')).toHaveValue('')
  await expect(budget.getByLabel('Current')).toHaveValue('')
  await expect(budget.getByLabel('Counteroffer')).toHaveValue('')
  expect(await app.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await budget.getByLabel('Team', { exact: true }).fill('Another team')
  await expect(budget.getByLabel('Base monthly staffing cost')).toHaveValue('')
})

test('imports a confirmed payroll base and a dedicated shift pool before applying the estimate', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T07:00Z'))
  const app = await openReview(
    page,
    { hourly: 40, current: 0, proposal: 40, counteroffer: 10 },
    false,
  )
  await app.getByText('Complete cost estimate').click()
  const budget = app.locator('.budget')
  await budget.getByText('Payroll and shifts').click()
  const feed = budget.locator('.operations')
  await feed.getByLabel('Team').fill('Support')
  await feed.getByLabel('Runner public key').fill('a'.repeat(43))
  await feed.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(feed.getByLabel('Pairing code')).toHaveValue('config')
  await feed.getByText('Connection settings').click({ timeout: 2500 })
  await expect(feed.getByText(/Waiting for the first sync/)).toBeVisible({ timeout: 2500 })
  await feed.getByRole('button', { name: 'Refresh totals' }).click()
  await expect(feed.getByText(/Gusto payroll/)).toBeVisible()
  await expect(budget.getByLabel('Currency')).toHaveValue('')
  await feed.getByRole('button', { name: 'Use in estimate' }).click()
  await expect(budget.getByLabel('Currency')).toHaveValue('USD')
  await expect(budget.getByLabel('Base monthly staffing cost')).toHaveValue('10000')
  await expect(budget.getByLabel('Extra hours available per month')).toHaveValue('75')
  await budget.getByRole('button', { name: 'Undo' }).click()
  await expect(budget.locator('input[name="pool"]')).toHaveValue('')
  await expect(budget.getByLabel('Base monthly staffing cost')).toHaveValue('')
  await feed.getByRole('button', { name: 'Use in estimate' }).click()
  await budget.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(budget.getByText(/1,200 less per month/)).toBeVisible()
})
