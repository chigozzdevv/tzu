import { expect, type Page, test } from '@playwright/test'
import { replay } from '@/engine/replay'
import { sample } from '@/samples/renewal'
import type { Input } from '@/shared/invoke'
import type { Configuration } from '@/shared/review'

test.use({ timezoneId: 'Africa/Lagos' })
const quote = 'Resolve 90% of high priority requests within 24 hours each month.'
const question = 'The contract mentions exclusions without defining them.'

async function setup(page: Page, multiple = false, customers: string[] = []) {
  // The last complete month is November in Lagos, but still October in UTC.
  await page.clock.setFixedTime(new Date('2026-11-30T23:30:00Z'))
  const review = 'a'.repeat(32)
  const run = 'b'.repeat(32)
  const starts: Configuration[] = []
  const saves: Input<'save'>[] = []
  const source = { page: 'direct', digest: 'original', version: 1 }
  const matches: string[] = []
  const snapshot = {
    ...sample,
    tickets: [sample.tickets[0], ...(multiple ? [sample.tickets.at(-1)] : [])].flatMap((ticket) =>
      ticket ? [{ ...ticket, resolved: ticket.created + 3600000 }] : [],
    ),
  }
  type Call = Input<'start'> & Input<'save'> & Input<'organizations'>
  await page.exposeFunction('testCall', (method: string, input: Call) => {
    switch (method) {
      case 'welcome':
        return { jira: true, installation: 'local', recent: [] }
      case 'open':
        return {
          ai: true,
          jira: true,
          canEdit: true,
          runs: saves.length ? [run] : [],
          review: { id: review, expires: Date.now() + 600000 },
          source: {
            ...source,
            title: 'Resolution',
            id: 'direct',
            kind: 'text',
            passages: [
              {
                id: 'p1',
                text: quote,
                metric: 'resolution',
                state: 'candidate',
                target: 9000,
                minutes: 1440,
              },
            ],
          },
        }
      case 'interpret':
        return {
          projects: [
            { key: 'HELP', name: 'Help Desk' },
            ...(multiple ? [{ key: 'OPS', name: 'Operations' }] : []),
          ],
          reading: {
            summary: quote,
            ...(customers.length && { customer: 'Northwind' }),
            terms: [
              {
                subject: 'High priority',
                kind: 'resolution',
                quote,
                passage: 'p1',
                minutes: 1440,
                target: 9000,
                question,
              },
            ],
          },
        }
      case 'organizations':
        if (!customers.length || input.project !== 'HELP') return null
        return {
          field: 'customfield_17',
          organizations: customers.map((name, i) => ({ name, id: String(i + 1) })),
        }
      case 'authors':
        return [{ id: 'agent', name: 'Verified responder', automated: false }]
      case 'match':
        matches.push(method)
        return { mapping: { question: 'Does this priority correspond to the contract?' } }
      case 'start':
        starts.push(input.settings)
        return {
          settings: input.settings,
          snapshot,
          collection: 'test',
          gaps: [],
          done: 1,
          total: 1,
        }
      case 'save':
        saves.push(input)
        return { id: run, ready: true }
      case 'result':
        return {
          expires: Date.now() + 600000,
          decisions: [],
          reports: [],
          results: saves[0]?.scenarios.map((t) => replay(snapshot, t)),
          analysis: {
            review,
            id: run,
            source,
            settings: starts.at(-1),
            snapshot,
            scenarios: saves[0]?.scenarios,
          },
        }
      case 'analyze':
        return { problem: 'Summary unavailable.' }
      default:
        throw Error(method)
    }
  })
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(){
        let move
        return {history:{location:{pathname:'/reviews/${review}'},listen(f){move=f;return ()=>{}}},
        client:{origin:location.origin,navigate(pathname){move({pathname})},call:window.testCall}}
      }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="950" height="820"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  await expect(app.getByText(question)).toBeVisible()
  await app.getByRole('button', { name: 'Test in Jira' }).click()
  return { app, starts, saves, matches }
}

test('rechecks Jira without asking for the same confirmed service mapping twice', async ({
  page,
}) => {
  const { app, starts, saves, matches } = await setup(page)
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText('Preview matching requests').click()
  await app.getByLabel('I verified').check()
  await app.getByText('Run proposal').click()
  await expect(app.getByRole('tab', { name: 'Impact' })).toBeVisible()
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Review history' }).click()
  await app.getByRole('button', { name: 'Reuse settings' }).click()
  await app.getByText('Preview matching requests').click()
  await expect(app.getByRole('heading', { name: 'Confirm the terms' })).toBeVisible()
  await expect(app.getByText(/No additional exceptions applied/)).toBeVisible()
  await expect(app.getByLabel('Core resolution minutes').last()).toHaveValue('1440')
  await expect(app.getByLabel('Monthly target percent').last()).toHaveValue('90')
  await expect(app.getByLabel('I verified')).not.toBeChecked()
  expect(starts).toHaveLength(2)
  expect(saves).toHaveLength(1)
  expect(matches).toHaveLength(0)
})

test('keeps edits across a new preview only for the same customer and service scope', async ({
  page,
}) => {
  const { app } = await setup(page)
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText('Preview matching requests').click()
  await app.getByLabel('Core resolution minutes').fill('420')
  await app.getByLabel('Monthly target percent').fill('92')
  await app.getByLabel('I verified').check()
  await app.getByText('Change mapping').click()
  await app.getByText('Preview matching requests').click()
  await expect(app.getByLabel('Core resolution minutes')).toHaveValue('420')
  await expect(app.getByLabel('Monthly target percent')).toHaveValue('92')
  await expect(app.getByLabel('I verified')).not.toBeChecked()
  await app.getByText('Change mapping').click()
  await app.getByLabel('Customer name').fill('Other')
  await app.getByText('Preview matching requests').click()
  await expect(app.getByLabel('Core resolution minutes')).toHaveValue('1440')
})

test('previews resolution without responder IDs or retyping known terms and confirms exceptions', async ({
  page,
}) => {
  const { app, starts, saves } = await setup(page)
  await expect(app.getByText('Help Desk', { exact: true })).toBeVisible()
  await expect(app.getByLabel('Customer scope')).toHaveValue('')
  await app.getByLabel('Customer scope').selectOption('project')
  await expect(app.getByLabel('Customer name')).toHaveValue('Help Desk')
  await expect(app.getByLabel('Support account IDs')).toHaveCount(0)
  await expect(app.getByText('Choose responders')).toHaveCount(0)
  await expect(app.getByLabel('Assumptions')).toBeHidden()
  await expect(app.getByText(/Review period/)).toContainText('2026-11 · Africa/Lagos')
  await app.getByText('Preview matching requests').click()
  await expect(app.getByText(question)).toHaveCount(1)
  await expect(app.getByText(/No additional exceptions applied/)).toBeVisible()
  await expect(app.getByLabel('Core resolution minutes')).toHaveValue('1440')
  await expect(app.getByLabel('Monthly target percent')).toHaveValue('90')
  await expect(app.getByText(/public support authors/)).toHaveCount(0)
  await app.getByText('Run proposal').click()
  expect(saves).toHaveLength(0)
  await app.getByLabel('I verified').check()
  await app.getByLabel('Monthly target percent').fill('95')
  await expect(app.getByLabel('I verified')).not.toBeChecked()
  await app.getByLabel('I verified').check()
  await app.getByText('Run proposal').click()
  await expect(app.getByRole('tab', { name: 'Impact' })).toBeVisible()
  expect(starts).toMatchObject([
    { resolutionOnly: true, scope: { support: [], bots: [], from: '2026-11', through: '2026-11' } },
  ])
  expect(saves[0]?.scenarios).toMatchObject([{ metric: 'resolution', target: 9500 }])
})

test('selecting manual resolution skips responders without carrying over the quoted targets', async ({
  page,
}) => {
  const { app, starts } = await setup(page)
  await app.getByRole('button', { name: 'Change', exact: true }).click()
  await app.getByLabel('Confirmed source').selectOption('manual')
  await app.getByRole('combobox', { name: 'Measure', exact: true }).selectOption('resolution')
  await expect(app.getByLabel('Support account IDs')).toHaveCount(0)
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText('Preview matching requests').click()
  await expect(app.getByLabel('Core resolution minutes')).toHaveValue('')
  await expect(app.getByLabel('Monthly target percent')).toHaveValue('')
  await expect(app.getByText('Run proposal')).toBeDisabled()
  expect(starts[0]).toMatchObject({ passage: 'manual', resolutionOnly: true })
})

test('respects month boundaries and preserves explicit dates when the zone changes', async ({
  page,
}) => {
  const { app, starts } = await setup(page)
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText(/Review period/).click()
  const zone = app.getByLabel('Customer time zone')
  await zone.fill('UTC')
  await expect(app.getByLabel('From', { exact: true })).toHaveValue('2026-10')
  await app.getByLabel('From', { exact: true }).fill('2016-05')
  await app.getByLabel('Through').fill('2016-05')
  await zone.fill('Unknown/Zone')
  await app.getByText('Preview matching requests').click()
  expect(starts).toHaveLength(0)
  await zone.fill('Africa/Lagos')
  await app.getByText('Preview matching requests').click()
  await expect(app.getByText('Confirm the terms')).toBeVisible()
  expect(starts[0]?.scope).toMatchObject({
    from: '2016-05',
    through: '2016-05',
    zone: 'Africa/Lagos',
  })
})

test('switching a baseline to first reply rechecks comments and keeps the edited comparison', async ({
  page,
}) => {
  const { app, starts, saves } = await setup(page)
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText('Preview matching requests').click()
  await app.getByLabel('Compare with current terms').check()
  await app.getByLabel('Manual baseline · measure').selectOption('reply')
  await app.getByLabel('Core response minutes').fill('45')
  await expect(app.getByText('Run comparison')).toHaveCount(0)
  await expect(app.getByLabel('Verified responder')).not.toBeChecked()
  await app.getByLabel('Verified responder').check()
  await app.getByRole('button', { name: 'Check replies' }).click()
  await expect(app.getByLabel('I verified')).toBeVisible()
  expect(starts).toHaveLength(2)
  expect(starts[1]?.resolutionOnly).toBeUndefined()
  expect(starts[1]?.scope.support).toEqual(['agent'])
  await expect(app.getByLabel('Core response minutes')).toHaveValue('45')
  await app.getByLabel('I verified').check()
  await app.getByText('Run comparison').click()
  await expect.poll(() => saves.length).toBe(1)
  expect(saves[0]?.scenarios[0]?.metric).toBeUndefined()
  expect(saves[0]?.scenarios[1]?.metric).toBe('resolution')
})

test('keeps customer filters explicit and leaves unresolved multi-service assignments blank', async ({
  page,
}) => {
  const { app, starts } = await setup(page, true)
  await app.getByRole('button', { name: /Help Desk.*HELP/ }).click()
  await app.getByLabel('Customer scope').selectOption('project')
  await expect(app.getByLabel('Customer name')).toHaveValue('Help Desk')
  await app.getByLabel('Customer scope').selectOption('custom')
  await app.getByLabel('Customer field', { exact: true }).fill('customfield_12')
  await expect(app.getByLabel('Customer value or option ID')).toHaveValue('')
  await app.getByLabel('Customer value or option ID').fill('123')
  await app.getByText('Evidence settings').click()
  await app.getByLabel('Assumptions').fill('Measure recorded resolution only.')
  await app.getByText('Preview matching requests').click()
  await expect(app.getByLabel('Core resolution minutes')).toHaveValue('')
  await expect(app.getByLabel('Integrations resolution minutes')).toHaveValue('')
  await expect(app.getByText('Run proposal')).toBeDisabled()
  expect(starts[0]?.assumption).toBe('Measure recorded resolution only.')
  await app.getByText('Change mapping').click()
  await expect(app.getByLabel('Assumptions')).toHaveValue(starts[0]?.assumption ?? '')
  await expect(app.getByLabel('Support account IDs')).toHaveCount(0)
})

test('uses a unique contract customer without exposing field IDs and reuses it on edit', async ({
  page,
}) => {
  const { app, starts } = await setup(page, false, ['Northwind Logistics', 'Northwind'])
  await expect(app.getByText('Northwind', { exact: true })).toBeVisible()
  await expect(app.getByLabel('Customer scope')).toHaveCount(0)
  await expect(app.getByLabel('Customer field', { exact: true })).toHaveCount(0)
  await app.getByText('Preview matching requests').click()
  await app.getByText('Change mapping').click()
  await expect(app.getByText('Northwind', { exact: true })).toBeVisible()
  expect(starts[0]?.scope).toMatchObject({
    customer: 'Northwind',
    organization: '2',
    customerField: 'customfield_17',
  })
  const change = app.getByRole('button', { name: 'Change customer' })
  await change.hover()
  await expect(change).toHaveCSS('text-decoration-line', 'none')
  await change.click()
  await app.getByRole('button', { name: 'Northwind Logistics' }).click()
  await app.getByText('Preview matching requests').click()
  await expect.poll(() => starts[1]?.scope.organization).toBe('1')
})

test('requires a fresh choice after a saved organization changes its name', async ({ page }) => {
  const customers = ['Northwind']
  const { app, starts } = await setup(page, false, customers)
  await app.getByText('Preview matching requests').click()
  await app.getByLabel('I verified').check()
  await app.getByText('Run proposal').click()
  await expect(app.getByRole('tab', { name: 'Impact' })).toBeVisible()
  customers[0] = 'Northwind Logistics'
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Review history' }).click()
  await app.getByRole('button', { name: 'Reuse settings' }).click()
  await expect(app.getByText(/saved organization changed/)).toBeVisible()
  await expect(app.getByText('Preview matching requests')).toBeDisabled()
  await app.getByRole('button', { name: 'Northwind Logistics' }).click()
  await app.getByText('Preview matching requests').click()
  await expect.poll(() => starts[1]?.scope.customer).toBe('Northwind Logistics')
})

test('asks for ambiguous customer names and drops the selection on project change', async ({
  page,
}) => {
  const { app, starts } = await setup(page, true, [
    'Northwind',
    'Northwind',
    'West',
    'East',
    'South',
    'Central',
  ])
  await app.getByRole('button', { name: /Help Desk.*HELP/ }).click()
  const table = app.getByRole('table', { name: 'Customer' })
  await expect(table).toBeVisible()
  await expect(app.getByText('Preview matching requests')).toBeDisabled()
  await app.getByLabel('Search customer').fill('north')
  await expect(table.getByRole('button')).toHaveCount(2)
  await table.getByRole('button', { name: /Northwind.*ID 2/ }).click()
  await app.getByRole('button', { name: 'Change Jira project' }).click()
  await app.getByRole('button', { name: /Operations.*OPS/ }).click()
  await expect(app.getByLabel('Customer scope')).toHaveValue('')
  await expect(app.getByText('Preview matching requests')).toBeDisabled()
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByText('Preview matching requests').click()
  await expect.poll(() => starts.length).toBe(1)
  expect(starts[0]?.scope).toMatchObject({ project: 'OPS', customerField: 'project' })
  expect(starts[0]?.scope.organization).toBeUndefined()
})
