import { expect, test } from '@playwright/test'
import { replay } from '@/engine/replay'
import { type Actual, defaultPolicy, type Journal, type Watch } from '@/shared/portfolio'

const review = 'a'.repeat(36)
const next = 'c'.repeat(36)
const title = 'Support commitments'
const common = {
  id: 'b'.repeat(36),
  started: Date.UTC(2024, 0, 1),
  until: '2028-01-01',
  zone: 'UTC',
  policy: defaultPolicy(true),
}

for (const isPlan of [false, true])
  test(
    isPlan
      ? 'confirms a milestone and reviews revised wording'
      : 'previews a cost import, records the variance and opens a related obligation',
    async ({ page }) => {
      const price = { amount: 250, charge: 0, due: '2024-02-01' }
      const watch: Watch = isPlan
        ? {
            ...common,
            plan: {
              id: common.id,
              created: common.started,
              reason: '',
              notify: true,
              revision: 1,
              choice: 'approve',
              plan: {
                zone: 'UTC',
                kind: 'delivery',
                passage: 'p1',
                proposal: price,
                offer: price,
                currency: 'USD',
                months: 1,
                dates: [],
              },
            },
          }
        : {
            ...common,
            terms: {
              label: 'Proposal',
              metric: 'resolution',
              target: 9500,
              limits: [{ service: 'Desk', minutes: 45 }],
              staffing: { currency: 'USD', base: 9000, hours: 40, hourly: 30 },
            },
          }
      const journal: Journal = { revision: 0, records: [] }
      let linked = ''
      let pending = false
      const source = {
        id: 'direct',
        title,
        digest: 'a'.repeat(64),
        space: '',
        version: 1,
        kind: 'text',
        passages: [{ id: 'p1', text: 'Deliver by February.', location: title, state: 'candidate' }],
      }
      await page.exposeFunction(
        'activeCall',
        (
          method: string,
          input: { review: string; records: Actual[]; kind: string; text?: string },
        ) => {
          switch (method) {
            case 'welcome':
              return { recent: [{ id: review, title, watch }], jira: true, installation: 'local' }
            case 'open':
              return {
                review: {
                  id: input.review,
                  page: 'direct',
                  version: 1,
                  expires: Date.now() + 500000,
                },
                source,
                canEdit: true,
                watch: input.review === review ? watch : undefined,
                amendment: input.review === next && isPlan ? { plan: watch.plan } : undefined,
                jira: true,
                changed: false,
                runs: [],
                rules: [],
                installation: 'local',
              }
            case 'readFeed':
              return {
                pairing: 'test',
                connection: 'review',
                team: 'Support',
                receipts: [
                  {
                    issued: Date.now(),
                    data: {
                      source: 'gusto',
                      month: '2024-02',
                      gross: 1000000,
                      taxes: 35000,
                      count: 2,
                    },
                  },
                  {
                    issued: Date.now(),
                    data: { source: 'timesheet', month: '2024-02', hours: 45, count: 6 },
                  },
                ],
              }
            case 'refresh':
              watch.checked = Date.now()
              watch.origin = 'manual'
              return { queued: true }
            case 'live':
              if (pending && watch.terms) {
                const cutoff = Date.parse('2026-12-16T10:00Z')
                const snapshot = {
                  id: 'december',
                  cutoff,
                  zone: 'UTC',
                  gaps: [],
                  from: '2026-12',
                  through: '2026-12',
                  tickets: [
                    {
                      id: '1',
                      key: 'HELP-1',
                      service: 'Desk',
                      created: cutoff - 60000,
                      resolved: null,
                      events: [],
                      complete: false,
                    },
                  ],
                }
                return { snapshot, result: replay(snapshot, watch.terms) }
              }
              return {
                result: { monthly: [] },
                snapshot: { tickets: [], gaps: [], from: '2026-12', through: '2026-12' },
              }
            case 'actuals':
              return journal
            case 'recordActuals':
              journal.revision++
              journal.records = input.records.map((r) => ({ ...r, created: Date.now() }))
              return journal
            case 'linkReview':
              linked = input.kind + (input.text ?? '')
              return { review: next, installation: 'local' }
            default:
              throw Error(method)
          }
        },
      )
      await page.route('**/bridge.ts*', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: `export async function connect(){
 let nav
 return {history:{location:{pathname:'/reviews/${review}/active'},listen(f){nav=f;return ()=>{}}},client:{origin:location.origin,navigate(pathname){nav({pathname})},call:window.activeCall}}
 }`,
        }),
      )
      await page.route('**/frame', (r) =>
        r.fulfill({
          contentType: 'text/html',
          body: '<iframe width="320" height="850" src="/"></iframe>',
        }),
      )
      await page.goto('/frame')
      const app = page.frameLocator('iframe')
      if (isPlan) {
        await expect(app.getByText('Confirmation overdue')).toBeVisible()
        await app.getByRole('button', { name: 'Confirm delivery', exact: true }).click()
        await app.getByLabel('Evidence reference').fill('Signed handover')
        await app.getByRole('button', { name: 'Save confirmation' }).click()
        await expect(app.getByText('All scheduled items confirmed.')).toBeVisible()
        await app.getByRole('button', { name: 'More actions' }).click()
        await app.getByRole('button', { name: 'Manage obligations' }).click()
        await app.getByRole('button', { name: 'Review amendment' }).click()
        await app.getByLabel('Revised contract wording').fill('Updated terms')
        await app.getByRole('button', { name: 'Review wording' }).click()
      } else {
        await expect(app.getByText('Waiting for the first check')).toBeVisible()
        await app.getByRole('button', { name: 'More actions' }).click()
        await app.getByRole('button', { name: 'Check now' }).click()
        await expect(app.getByText('Check queued.')).toBeVisible()
        await expect(app.getByRole('heading', { name: 'No matching requests' })).toBeVisible({
          timeout: 10000,
        })
        await expect(app.getByText(/Manual check/)).toBeVisible()
        await expect(app.getByText('Check queued.')).toHaveCount(0)
        pending = true
        watch.checked = Date.now() + 500
        watch.origin = 'scheduled'
        await app
          .locator('body')
          .evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
        await expect(app.getByRole('heading', { name: 'Waiting for resolution' })).toBeVisible()
        await expect(app.getByText('1 unresolved')).toBeVisible()
        pending = false
        watch.missing = true
        watch.issue = true
        watch.checked = Date.now() + 1000
        await app
          .locator('body')
          .evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
        await expect(app.getByRole('alert')).toContainText(
          'Previously checked requests are missing',
        )
        await expect(app.getByText('No matching requests')).toHaveCount(0)
        await app.getByText('Payroll and shifts').click()
        await app.getByRole('button', { name: /Review February 2024/ }).click()
        await expect(app.getByLabel('Operating cost (USD)')).toHaveValue('10350')
        await expect(app.getByLabel('Extra hours')).toHaveValue('45')
        await expect(app.getByLabel('Evidence reference')).toHaveValue('Gusto + Deputy · 2024-02')
        expect(journal.records).toHaveLength(0)
        await app.getByRole('button', { name: 'Cancel' }).click()
        await app.getByText('Operating costs', { exact: true }).click()
        await app.getByLabel('Import CSV').setInputFiles({
          name: 'cost.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('month,currency,hours,cost,reference\n2024-02,USD,45,10350,Payroll'),
        })
        await expect(app.getByText('$150 over')).toBeVisible()
        expect(journal.records).toHaveLength(0)
        await app.getByRole('button', { name: 'Save import' }).click()
        await expect(app.getByText('Saved to the contract history.')).toBeVisible()
        await app.getByText('Record a month').click()
        await app.getByLabel('Month', { exact: true }).fill('2024-02')
        await expect(app.getByLabel('Operating cost (USD)')).toHaveValue('10350')
        await expect(app.getByLabel('Extra hours')).toHaveValue('45')
        await expect(app.getByLabel('Evidence reference')).toHaveValue('Payroll')
        await app.getByLabel('Month', { exact: true }).fill('2024-03')
        await expect(app.getByLabel('Operating cost (USD)')).toHaveValue('')
        await expect(app.getByLabel('Extra hours')).toHaveValue('')
        await expect(app.getByLabel('Evidence reference')).toHaveValue('')
        await app.getByRole('button', { name: 'Cancel', exact: true }).click()
        expect(
          await app.locator('.desk .body').evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true)
        await app.getByRole('button', { name: 'More actions' }).click()
        await app.getByRole('button', { name: 'Manage obligations' }).click()
        await app.getByRole('button', { name: 'Add obligation' }).click()
      }
      expect(journal.records).toHaveLength(1)
      await expect(app.getByRole('button', { name: 'Test service levels' })).toBeVisible()
      if (isPlan) {
        await app.getByRole('button', { name: 'Review payments or delivery' }).click()
        await expect(app.getByLabel('Currency')).toHaveValue('USD')
        await expect(app.locator('[name="Current-amount"]')).toHaveValue('250')
        await expect(app.locator('[name="Proposal-amount"]')).toHaveValue('')
        await app.getByLabel('Currency').fill('EUR')
        await expect(app.locator('[name="Current-amount"]')).toHaveCount(0)
      }
      expect(linked).toBe(isPlan ? 'amendmentUpdated terms' : 'obligation')
    },
  )

test('combines dashboard pages and hides Jira details if inbox access changes', async ({
  page,
}) => {
  let denied = false
  const note = {
    id: 'f'.repeat(32),
    review,
    created: Date.now(),
    read: false,
    event: 'service',
    message: 'Service update',
    detail: 'Check access',
  }
  await page.exposeFunction('inboxCall', (method: string, input: { cursor?: string }) => {
    if (method === 'welcome')
      return {
        jira: true,
        installation: 'local',
        ...(input.cursor
          ? { recent: [{ id: review, created: 2, title, notices: [note] }] }
          : { next: 'next', recent: [{ id: next, created: 1, title: 'Earlier agreement' }] }),
      }
    if (method === 'alertDetails') {
      if (denied) throw Error('Access unavailable')
      return [{ ...note, event: 'risk', message: 'Monthly target at risk', detail: '3 missed' }]
    }
    throw Error(method)
  })
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
    export async function connect(){
      let move
      return {history:{location:{pathname:'/'},listen(fn){move=fn;return ()=>{}}},client:{
        navigate(pathname){move({pathname})},call:window.inboxCall}}
    }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="900" height="800"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  await expect(app.locator('.open-contract')).toHaveText([title, 'Earlier agreement'])
  await app.getByRole('button', { name: 'Inbox, 1 unread' }).click()
  await expect(app.locator('.mail-item')).toContainText('3 missed')
  denied = true
  await app.locator('body').evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(app.locator('.mail-item')).toContainText('Service update')
  await expect(app.getByText(/3 missed/)).toHaveCount(0)
  await expect(app.getByRole('button', { name: 'Mark all as read' })).toBeVisible()
})
