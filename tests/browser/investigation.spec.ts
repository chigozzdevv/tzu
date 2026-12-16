import { expect, type Page, test } from '@playwright/test'
import { dayMs, deliveryForecast, utcDay } from '@/engine/delivery'
import { sample } from '@/samples/renewal'
import type { Question } from '@/shared/investigation'
import type { Configuration } from '@/shared/review'

const review = 'b'.repeat(32)
const checked = Date.UTC(2026, 11, 12)
async function mount(page: Page, scenario: 'delivery' | 'resolution' | 'ambiguous' | 'missing') {
  const service = scenario === 'resolution' || scenario === 'ambiguous'
  const quote = service
    ? 'Resolve 90% of Northwind requests within 24 hours each month.'
    : 'Deliver 15 features in project APP within six weeks.'
  const calls: string[] = []
  const starts: Configuration[] = []
  let denied = false
  await page.clock.setFixedTime(new Date(checked))
  await page.exposeFunction(
    'testCall',
    (method: string, input: Question & { settings: Configuration }) => {
      calls.push(method)
      switch (method) {
        case 'welcome':
          return { jira: true, installation: 'local', recent: [] }
        case 'open':
          return {
            ai: true,
            jira: true,
            canEdit: true,
            runs: [],
            reports: [],
            review: { id: review, expires: checked + dayMs },
            source: {
              title: 'Delivery agreement',
              id: 'direct',
              kind: 'file',
              digest: 'test',
              version: 1,
              passages: [{ id: 'p1', location: 'Page 1', text: quote, state: 'candidate' }],
            },
          }
        case 'interpret':
          return {
            automatic: true,
            projects: service
              ? [
                  { key: 'HELP', name: 'Help Desk' },
                  { key: 'CARE', name: 'Customer service' },
                ]
              : [],
            reading: {
              summary: 'Contract',
              customer: 'Northwind',
              terms: [
                service
                  ? {
                      subject: 'Resolution',
                      kind: 'resolution',
                      passage: 'p1',
                      quote,
                      minutes: 1440,
                      target: 9000,
                    }
                  : {
                      subject: 'Product delivery',
                      kind: 'delivery',
                      passage: 'p1',
                      quote,
                      work: { unit: 'feature', quantity: 15, days: 42, project: 'APP', code: true },
                      inquiry: 'a'.repeat(64),
                    },
              ],
            },
          }
        case 'organizations':
          return {
            field: 'customfield_12',
            organizations: [
              {
                id: '42',
                name: input.project === 'HELP' || scenario === 'ambiguous' ? 'Northwind' : 'Other',
              },
            ],
          }
        case 'start':
          starts.push(input.settings)
          return {
            settings: input.settings,
            collection: 'import',
            done: 1,
            total: 1,
            gaps: [],
            snapshot: {
              ...sample,
              tickets: sample.tickets
                .slice(0, 1)
                .map((t) => ({ ...t, resolved: t.created + 3600000 })),
            },
          }
        case 'match':
          return {
            mapping: {
              matches: [
                { service: 'Core', passage: 'p1', minutes: 1440, reason: 'One request type.' },
              ],
            },
          }
        case 'investigate': {
          if (denied) throw Error('Access unavailable.')
          if (scenario === 'missing' && !input.days)
            return {
              quantity: 15,
              issue: 'Complete the missing delivery terms.',
              gaps: [],
              checked,
            }
          const items = Array.from({ length: 60 }, (_, i) => ({
            key: 'APP-' + i,
            created: utcDay(checked) - (i * 3 + 10) * dayMs,
            active: false,
            done: utcDay(checked) - (i * 3 + 1) * dayMs,
          }))
          const quantity = input.quantity ?? 15,
            days = input.days ?? 42
          return {
            quantity,
            days,
            project: { key: 'APP', name: 'Application' },
            type: { id: '1', name: 'Feature' },
            code: { linked: 18, open: 2 },
            samples: ['APP-1'],
            result: deliveryForecast(quantity, days, checked, { items, cancelled: 0, omitted: 0 }),
            checked,
            gaps: [],
          }
        }
        case 'readFeed':
          return null
        default:
          throw Error('Unexpected ' + method)
      }
    },
  )
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(){
   return {history:{location:{pathname:'/reviews/${review}'},listen(){return ()=>{}}},
    client:{origin:location.origin,navigate(){},call:window.testCall}}
 }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="960" height="900"></iframe>',
    }),
  )
  await page.goto('/frame')
  return {
    app: page.frameLocator('iframe'),
    calls,
    starts,
    revoke() {
      denied = true
    },
  }
}
test('evaluates delivery on opening the contract, lets the reviewer inspect, compare and export, and checks access again', async ({
  page,
}) => {
  const { app, calls, revoke } = await mount(page, 'delivery')
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
  await expect(app.getByText('Test in Jira')).toHaveCount(0)
  expect(calls.filter((x) => x === 'investigate')).toHaveLength(1)
  await app.getByText('Try a counteroffer').click()
  await app.getByLabel('Quantity').fill('10')
  await app.getByText('Test alternative').click()
  await expect(app.getByText(/4 of 4 comparable/)).toBeVisible()
  await app.getByText('Original terms').click()
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
  await app.getByText('Review evidence').click()
  await expect(app.getByText(/18 Jira items/)).toBeVisible()
  await expect(app.getByText('APP-1', { exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await app.getByText('Export PDF').click()
  expect((await download).suggestedFilename()).toBe('tzu-delivery.pdf')
  revoke()
  await app.getByText('Refresh evidence').click()
  await expect(app.getByText(/Access unavailable/)).toBeVisible()
  await expect(app.getByText(/0 of 4 comparable/)).toHaveCount(0)
  expect(calls).not.toContain('save')
})
test('only asks for an absent delivery window', async ({ page }) => {
  const { app } = await mount(page, 'missing')
  await expect(app.getByLabel('Quantity')).toHaveCount(0)
  await app.getByLabel('Calendar days').fill('42')
  await app.getByText('Test these terms').click()
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
})
test('locates the only exact customer, runs a verified resolution preview and lets the reviewer inspect or change its source', async ({
  page,
}) => {
  const { app, starts, calls } = await mount(page, 'resolution')
  await expect(app.getByText(/Target met · 100/)).toBeVisible()
  expect(starts).toMatchObject([
    {
      resolutionOnly: true,
      scope: { project: 'HELP', organization: '42', customerField: 'customfield_12', support: [] },
    },
  ])
  expect(calls).not.toContain('authors')
  expect(calls).not.toContain('save')
  await app.getByText('Review evidence').click()
  await app.getByText('Change mapping').click()
  await expect(app.getByText('Preview matching requests')).toBeVisible()
  expect(starts).toHaveLength(1)
})
test('ambiguous customers do not broaden the scope or run a comparison', async ({ page }) => {
  const { app, starts } = await mount(page, 'ambiguous')
  await expect(app.getByRole('table', { name: 'Jira project' })).toBeVisible()
  await expect(app.getByText('Help Desk', { exact: true })).toBeVisible()
  expect(starts).toHaveLength(0)
})
