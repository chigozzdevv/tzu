import { expect, type Page, test } from '@playwright/test'
import { counter, current, draft } from '@/samples/renewal'
import { example } from '@/samples/session'
import type { Figures } from '@/shared/staffing'

async function openReview(
  page: Page,
  values: Figures,
  team: boolean,
  clauses: string[] = [],
  options: { connected?: boolean; single?: boolean; readOnly?: boolean } = {},
) {
  const session = example(options.single ? [draft] : [current, draft, counter])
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
  let connected = options.connected ?? false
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
      { issued: Date.now(), data: { month: '2026-11', source: 'timesheet', hours: 6, count: 2 } },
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
        return {
          review: { id: review },
          source,
          jira: true,
          canEdit: !options.readOnly,
          runs: [run],
        }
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

test('prices the proposal without requiring a counteroffer budget', async ({ page }) => {
  const app = await openReview(page, { pool: 'Support', current: 0, proposal: 40 }, true)
  await app.getByText('Cost breakdown').click()
  const budget = app.locator('.budget')
  await expect(budget.getByText(/Active contracts/)).toBeVisible()
  await expect(budget.getByText(/2.5h of work/)).toHaveCount(0)
  await expect(budget.locator('input')).toHaveCount(0)
  await expect(budget.getByRole('row', { name: /Monthly total/ }).getByRole('cell')).toHaveText([
    '$10,000',
    '$11,600',
    '—',
  ])
  await budget.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(budget.getByRole('button', { name: 'Apply estimate' })).toHaveCount(0)
  await budget.getByText('Edit assumptions').click()
  const form = app.getByRole('dialog')
  await form.getByText('Add counteroffer hours').click()
  await form.getByLabel('Counteroffer').fill('10')
  await form.getByRole('button', { name: 'Apply estimate' }).click()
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
  const form = app.getByRole('dialog')
  await form.getByLabel('Cost per extra hour').fill('50')
  await form.getByRole('button', { name: 'Apply estimate' }).click()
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
  await expect(app.locator('.budget input:visible')).toHaveCount(2)
  await expect(app.getByLabel('Monthly payroll excluding extra hours')).toBeHidden()
  await app.getByLabel('Currency').fill('USD')
  await app.getByLabel('Cost per extra hour').fill('25')
  await expect(app.getByText('$750/mo')).toBeVisible()
  await app.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(
    app
      .getByRole('table', { name: 'Contract comparison' })
      .getByRole('row', { name: /Extra coverage/ }),
  ).toContainText('$750')
  await expect(app.getByText('Monthly total', { exact: true })).toHaveCount(0)
})

test('matches a typed team without copying another contract’s extra hours', async ({ page }) => {
  const app = await openReview(page, {}, true)
  await page.locator('iframe').evaluate((node) => node.setAttribute('width', '320'))
  const budget = app.locator('.budget')
  await app.getByText('Estimate operating cost').click()
  await expect(budget.getByLabel('Monthly payroll excluding extra hours')).toBeHidden()
  await expect(budget.getByLabel('Team', { exact: true })).toBeHidden()
  await budget.getByText('Payroll and capacity').click()
  await budget.getByLabel('Team', { exact: true }).fill('support')
  await expect(budget.getByLabel('Monthly payroll excluding extra hours')).toHaveCount(0)
  await budget.getByText('Enter planned hours').click()
  await expect(budget.getByLabel('Proposal')).toHaveValue('')
  await expect(budget.getByLabel('Current')).toHaveCount(0)
  await expect(budget.getByLabel('Counteroffer')).toHaveCount(0)
  expect(await app.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await budget.getByLabel('Team', { exact: true }).fill('Another team')
  await expect(budget.getByLabel('Monthly payroll excluding extra hours')).toHaveValue('')
})

test('uses approved time only as a confirmed current baseline and leaves an unpriced option blank', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T07:00Z'))
  const app = await openReview(page, { hourly: 40, proposal: 12 }, false, [], { connected: true })
  await app.getByText('Complete cost estimate').click()
  const form = app.getByRole('dialog')
  await expect(form).toContainText('November 2026 · 6h worked')
  await expect(form.locator('.known-costs')).not.toContainText('Current 6h')
  await form.getByText('Use in estimate').click()
  await expect(form.locator('.known-costs')).toContainText('Current 6h')
  await expect(form.locator('input:visible')).toHaveCount(0)
  await form.getByText('Apply estimate').click()
  await expect(app.getByRole('row', { name: /Monthly total/ }).getByRole('cell')).toHaveText([
    '$10,240',
    '$10,480',
    '—',
  ])
  await expect(app.getByText(/counteroffer costs/)).toHaveCount(0)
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
  await budget.getByText('Payroll and capacity').click()
  await budget.getByText('Payroll and shifts').click()
  const feed = budget.locator('.operations')
  await feed.getByLabel('Team').fill('Support')
  await feed.getByLabel('Runner public key').fill('a'.repeat(43))
  await feed.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(feed.getByLabel('Pairing code')).toHaveValue('config')
  await feed.getByText('Connection settings').click({ timeout: 2500 })
  await expect(feed.getByText(/Waiting for the first sync/)).toBeVisible({ timeout: 2500 })
  await feed.getByRole('button', { name: 'Refresh totals' }).click()
  await expect(budget.getByText(/Gusto · November 2026/)).toBeVisible()
  await expect(budget.getByLabel('Currency')).toHaveCount(0)
  await budget.getByRole('button', { name: 'Use in estimate' }).click()
  await expect(budget.getByLabel('Currency')).toHaveCount(0)
  await expect(budget.getByLabel('Monthly payroll excluding extra hours')).toHaveCount(0)
  await expect(budget.locator('.known-costs')).toContainText('$10,000 base')
  await expect(budget.locator('.known-costs')).toContainText('75h capacity')
  await budget.getByRole('button', { name: 'Undo' }).click()
  await expect(budget.getByLabel('Monthly payroll excluding extra hours')).toHaveValue('')
  await budget.getByRole('button', { name: 'Use in estimate' }).click()
  await budget.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(budget.getByText(/1,200 less per month/)).toBeVisible()
})

test('starts with a single missing figure and discovers linked totals without opening connection settings', async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date('2026-12-14T07:00Z'))
  const app = await openReview(page, { currency: 'USD', hourly: 40 }, false, [], {
    connected: true,
    single: true,
  })
  await app.getByText('Complete cost estimate').click()
  const form = app.getByRole('dialog')
  await expect(form.getByRole('button', { name: 'Use in estimate' })).toBeVisible()
  await expect(form.locator('input:visible')).toHaveCount(1)
  await expect(form.getByText('Proposal', { exact: true })).toHaveCount(0)
  await form.getByLabel('Extra hours per month', { exact: true }).fill('20')
  await form.getByRole('button', { name: 'Use in estimate' }).click()
  await expect(form.getByText('$800/mo')).toBeVisible()
  await form.getByRole('button', { name: 'Apply estimate' }).click()
  await expect(app.getByRole('row', { name: /Monthly total/ })).toContainText('$10,800')
  await expect(app.getByRole('row', { name: /Capacity/ })).toContainText('55h')
})

test('with no sources, asks only for the currency, rate and extra hours for one proposal', async ({
  page,
}) => {
  const app = await openReview(page, {}, false, [], { single: true })
  await app.getByText('Estimate operating cost').click()
  const dialog = app.getByRole('dialog')
  await expect(dialog.locator('input:visible')).toHaveCount(3)
  await expect(dialog.getByLabel('Monthly payroll excluding extra hours')).toBeHidden()
  await expect(dialog.getByLabel('Team')).toBeHidden()
  await dialog.getByLabel('Currency').fill('gbp')
  await dialog.getByLabel('Cost per extra hour').fill('25')
  await dialog.getByLabel('Extra hours per month', { exact: true }).fill('2')
  await expect(dialog.getByText('£50/mo')).toBeVisible()
  await page.locator('iframe').evaluate((node) => node.setAttribute('width', '320'))
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(app.getByText('Extra coverage', { exact: true })).toHaveCount(0)
})

test('keeps synced payroll out of other teams and currencies', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-14T07:00Z'))
  const app = await openReview(page, { pool: 'Other', currency: 'EUR', hourly: 15 }, false, [], {
    connected: true,
    single: true,
  })
  await app.getByText('Complete cost estimate').click()
  const form = app.getByRole('dialog')
  await expect(form.getByLabel('Extra hours per month', { exact: true })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Use in estimate' })).toHaveCount(0)
  await expect(form.locator('.known-costs')).not.toContainText('Gusto')
  await form.getByRole('button', { name: 'Cancel' }).click()
})

test('read-only reviewers cannot initiate a payroll lookup', async ({ page }) => {
  const app = await openReview(page, {}, false, [], {
    connected: true,
    single: true,
    readOnly: true,
  })
  await expect(app.getByRole('table', { name: 'Contract comparison' })).toBeVisible()
  await expect(app.getByText('Estimate operating cost')).toHaveCount(0)
  await expect(app.getByText('Payroll and shifts')).toHaveCount(0)
})
