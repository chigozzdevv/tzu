import { expect, type Page, test } from '@playwright/test'
import { dayMs, deliveryForecast, utcDay } from '@/engine/delivery'
import { sample } from '@/samples/renewal'
import type { DeliveryFile, DeliverySave, Investigation, Question } from '@/shared/investigation'
import type { Configuration } from '@/shared/review'

const review = 'b'.repeat(32)
const checked = Date.UTC(2026, 11, 12)
function delayedCheck() {
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  return { hold, release }
}

async function mount(
  page: Page,
  scenario:
    | 'delivery'
    | 'resolution'
    | 'ambiguous'
    | 'missing'
    | 'offline'
    | 'unpaired'
    | 'lease'
    | 'noService',
  hold?: Promise<void>,
) {
  const service = scenario === 'resolution' || scenario === 'ambiguous' || scenario === 'noService'
  const quote = service
    ? 'Resolve 90% of Northwind requests within 24 hours each month.'
    : scenario === 'lease'
      ? 'Rent is USD 1,250 a month for 12 months.'
      : 'Deliver 15 features in project APP within six weeks.'
  const calls: string[] = []
  const starts: Configuration[] = []
  let denied = false
  let active = false
  const activations: unknown[] = []
  const watch = {
    id: 's'.repeat(32),
    zone: 'UTC',
    started: checked,
    policy: { enabled: true, rules: ['risk', 'breach', 'due'], lead: 7 },
    until: '2027-06-01',
    delivery: { inquiry: 'a'.repeat(64), through: '2027-01-22' },
  }
  let saved: DeliveryFile | undefined
  let evidence: Investigation
  const term = {
    kind: 'delivery' as const,
    subject: 'Delivery',
    passage: 'p1',
    quote,
    work: { unit: 'feature' as const, quantity: 15, days: 42 },
    inquiry: 'a'.repeat(64),
  }
  await page.clock.setFixedTime(new Date(checked))
  await page.exposeFunction(
    'testCall',
    async (method: string, input: Question & { settings: Configuration }) => {
      calls.push(method)
      switch (method) {
        case 'welcome':
          return { jira: true, installation: 'local', recent: [] }
        case 'open':
          return {
            ai: true,
            jira: scenario !== 'noService',
            canEdit: true,
            watch: active ? watch : undefined,
            delivery: saved?.record,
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
                scenario === 'lease'
                  ? {
                      kind: 'lease',
                      quote,
                      subject: 'Office rent',
                      passage: 'p1',
                      currency: 'USD',
                      amount: 1250,
                      months: 12,
                    }
                  : service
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
                        work: {
                          unit: 'feature',
                          quantity: 15,
                          days: 42,
                          project: 'APP',
                          code: true,
                        },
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
          await hold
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
        case 'recordDelivery': {
          const { reason, offer, choice, notify, revision, inquiry } =
            input as unknown as DeliverySave
          saved = {
            record: {
              id: 'a'.repeat(32),
              reason,
              notify,
              term,
              revision: revision + 1,
              inquiry,
              offer,
              choice,
              created: checked,
            },
            data: evidence,
          }
          return saved
        }
        case 'confirmDelivery':
          activations.push(input)
          active = true
          return watch
        case 'deliveryProgress':
          return {
            checked,
            target: 15,
            unit: 'feature',
            done: 4,
            open: 3,
            blocked: 1,
            overdue: 0,
            source: 'Jira · APP',
            through: watch.delivery.through,
            status: 'risk',
            changed: false,
            total: 7,
            items: [{ key: 'APP-72', created: checked, active: true, status: 'Blocked' }],
          }
        case 'savedDelivery':
          return saved
        case 'deliveryReport':
          return {
            data: { ...evidence, selection: saved?.record },
            term,
            report: {
              id: 'c'.repeat(32),
              created: checked,
              run: term.inquiry,
              settings: (input as unknown as { settings: unknown }).settings,
            },
          }
        case 'investigate': {
          await hold
          if (scenario === 'offline') throw Error('Jira could not be reached.')
          if (scenario === 'unpaired')
            return {
              stamp: 'c'.repeat(64),
              quantity: 15,
              days: 42,
              issue: 'Connect Jira on this site to check project delivery.',
              gaps: [],
              checked,
            }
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
          evidence = {
            stamp: 'c'.repeat(64),
            history: { items, cancelled: 0, omitted: 0 },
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
          return evidence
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
   let move
   return {history:{location:{pathname:'/reviews/${review}'},listen(fn){move=fn;return ()=>{}}},
    client:{origin:location.origin,navigate(pathname){move({pathname})},call:window.testCall}}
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
    activations,
    starts,
    revoke() {
      denied = true
    },
  }
}
test('waits for delivery history before showing Impact or offering actions', async ({ page }) => {
  const { hold, release } = delayedCheck()
  const { app, calls } = await mount(page, 'delivery', hold)
  const spinner = app.getByRole('status', { name: 'Checking delivery history' })
  try {
    await expect(spinner).toBeVisible()
    await expect(app.getByRole('heading', { name: 'Delivery agreement' })).toBeVisible()
    await expect(app.getByRole('tablist')).toHaveCount(0)
    await expect(app.getByRole('heading', { name: /15 features/ })).toHaveCount(0)
    await expect(app.getByRole('button', { name: 'View evidence' })).toHaveCount(0)
  } finally {
    release()
  }
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
  await expect(spinner).toHaveCount(0)
  await expect(app.getByRole('tab', { name: 'Impact' })).toHaveAttribute('aria-selected', 'true')
  await expect(app.getByRole('button', { name: 'View evidence' })).toBeVisible()
  expect(calls.filter((m) => m === 'investigate')).toHaveLength(1)
})

test('evaluates delivery on opening the contract, lets the reviewer inspect, compare and export, and checks access again', async ({
  page,
}) => {
  const { app, calls, revoke } = await mount(page, 'delivery')
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
  await expect(app.getByText('Test in Jira')).toHaveCount(0)
  expect(calls.filter((x) => x === 'investigate')).toHaveLength(1)

  const tab = (name: string) => app.getByRole('tab', { name, exact: true })
  await expect(app.getByRole('tab')).toHaveText([
    'Impact',
    'Evidence',
    'Counteroffer',
    'Decision',
    'Report',
  ])
  await expect(app.getByRole('img', { name: /Completed per period/ })).toBeVisible()
  await tab('Evidence').click()
  await expect(app.getByText(/60 Jira items/)).toBeVisible()
  await app.getByLabel('Evidence type').selectOption({ label: 'Completed (56)' })
  await app.getByLabel('Find evidence').fill('APP-25')
  await expect(app.getByRole('heading', { name: 'APP-25' })).toBeVisible()
  await tab('Counteroffer').click()
  await app.getByLabel('Quantity').fill('10')
  await app.getByLabel('Calendar days').fill('42')
  await expect(app.getByText(/4 of 4 comparable/)).toBeVisible()
  await app.getByRole('button', { name: 'Save counteroffer' }).click()
  await expect(tab('Decision')).toHaveAttribute('aria-selected', 'true')
  await app.getByRole('button', { name: 'Record decision' }).click()
  await expect(app.getByText('Decision recorded')).toBeVisible()
  await tab('Impact').click()
  await expect(app.getByRole('columnheader', { name: 'Counteroffer' })).toBeVisible()
  await tab('Report').click()
  const download = page.waitForEvent('download')
  await app.getByText('Export PDF').click()
  expect((await download).suggestedFilename()).toBe('tzu-report.pdf')
  await app.getByText('Save report').click()
  await expect(app.getByText('Report saved.')).toBeVisible()
  await tab('Impact').click()
  await tab('Report').click()
  await expect(app.getByLabel('Report version')).toBeVisible()
  await tab('Evidence').click()
  revoke()
  await app.getByText('Refresh evidence').click()
  await expect(app.getByText(/Access unavailable/)).toBeVisible()
  await expect(app.getByLabel('Find evidence')).toHaveCount(0)
  expect(calls).not.toContain('save')
})
test('keeps the reviewer’s place and unsaved changes without carrying a decision into new terms', async ({
  page,
}) => {
  const { app, calls } = await mount(page, 'delivery')
  await page.locator('iframe').evaluate((frame) => {
    frame.setAttribute('width', '390')
    frame.setAttribute('height', '580')
  })
  const tab = (name: string) => app.getByRole('tab', { name, exact: true }).click()
  const open = app.getByRole('button', { name: 'View evidence' })
  await open.scrollIntoViewIfNeeded()
  await open.click()
  await expect(app.getByRole('tab', { name: 'Evidence' })).toBeFocused()
  await expect(app.getByRole('tablist')).toBeInViewport()
  await app.getByLabel('Evidence type').selectOption('Completed')
  await app.getByLabel('Find evidence').fill('APP-2')
  await app.locator('.proof .ticket').nth(1).click()
  const item = await app.locator('.proof .ticket[aria-pressed=true]').textContent()
  await tab('Counteroffer')
  await app.getByLabel('Quantity').fill('8')
  await app.getByLabel('Calendar days').fill('49')
  await tab('Decision')
  const approve = app.getByRole('button', { name: 'Accept proposal' })
  await approve.click()
  const note = app.getByLabel('Reason (optional)')
  await note.fill('Check the deadline with the team.')
  await tab('Report')
  await expect(app.getByText('Check the deadline with the team.')).toHaveCount(0)
  await tab('Evidence')
  await expect(app.getByLabel('Find evidence')).toHaveValue('APP-2')
  await expect(app.getByLabel('Evidence type')).toHaveValue('Completed')
  await expect(app.locator('.proof .ticket[aria-pressed=true]')).toHaveText(item ?? '')
  await tab('Decision')
  await expect(note).toHaveValue('Check the deadline with the team.')
  await expect(approve).toHaveAttribute('aria-pressed', 'true')
  await tab('Counteroffer')
  await expect(app.getByLabel('Quantity')).toHaveValue('8')
  await expect(app.getByLabel('Calendar days')).toHaveValue('49')
  expect(calls).not.toContain('recordDelivery')
  await app.getByRole('button', { name: 'Save counteroffer' }).click()
  await expect(note).toHaveValue('')
  await expect(approve).toHaveAttribute('aria-pressed', 'false')
  await note.fill('Discard this edit')
  await app.getByRole('button', { name: 'Cancel', exact: true }).click()
  await tab('Decision')
  await expect(note).toHaveValue('')
})
test('keeps the review tabs and their contents within a narrow workspace', async ({ page }) => {
  const { app } = await mount(page, 'delivery')
  await page.locator('iframe').evaluate((frame) => frame.setAttribute('width', '390'))
  await expect(app.getByRole('table', { name: 'Contract comparison' })).toBeVisible()
  for (const name of ['Impact', 'Evidence', 'Counteroffer', 'Decision', 'Report']) {
    await app.getByRole('tab', { name, exact: true }).click()
    const panel = app.getByRole('tabpanel', { name })
    await expect(panel).toBeVisible()
    if (name === 'Evidence') {
      await app.getByLabel('Evidence type').selectOption('Periods')
      await expect(panel.getByText('Completions', { exact: true })).toBeVisible()
    }
    const overflow = await app.locator('html').evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(overflow, name).toBe(0)
  }
})

test('separates approval from activation and tracks Jira implementation tickets without payroll or code', async ({
  page,
}) => {
  const { app, activations } = await mount(page, 'delivery')
  const click = (name: string) => app.getByRole('button', { name, exact: true }).click()
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
  await app.getByRole('tab', { name: 'Decision' }).click()
  await click('Accept proposal')
  await app.getByText('Enable alerts when active').click()
  await click('Record decision')
  await click('Mark as active')
  expect(activations).toHaveLength(0)
  await app.getByLabel(/Count completed work in APP/).selectOption('label')
  await app.getByRole('textbox', { name: 'Jira label' }).fill('release-7')
  await click('Confirm active terms')
  await expect(app.getByRole('heading', { name: 'Delivery at risk' })).toBeVisible()
  await expect(app.getByText(/4 of 15 features/)).toBeVisible()
  await expect(app.getByRole('button', { name: 'APP-72' })).toBeVisible()
  expect(activations).toMatchObject([
    { scope: { kind: 'label', value: 'release-7' }, enrollment: { policy: { enabled: true } } },
  ])
})
for (const mode of ['offline', 'unpaired'] as const)
  test('keeps Impact with just the contract when Jira is ' + mode, async ({ page }) => {
    const { app } = await mount(page, mode)
    await expect(app.getByRole('tab', { name: 'Impact' })).toHaveAttribute('aria-selected', 'true')
    await expect(app.getByRole('heading', { name: /15 features in 42 days/ })).toBeVisible()
    await expect(app.getByText(/Jira could not be reached|Connect Jira on this site/)).toBeVisible()
    await expect(app.getByText(/0 of 4/)).toHaveCount(0)
    await app.getByRole('tab', { name: 'Decision' }).click()
    await expect(app.getByRole('button', { name: 'Record decision' })).toHaveCount(0)
  })
test('only asks for an absent delivery window', async ({ page }) => {
  const { app } = await mount(page, 'missing')
  await expect(app.getByLabel('Quantity')).toHaveCount(0)
  await app.getByLabel('Calendar days').fill('42')
  await app.getByText('Test these terms').click()
  await expect(app.getByText(/0 of 4 comparable/)).toBeVisible()
})
test('automatic resolution checks wait to show the measured result', async ({ page }) => {
  const { hold, release } = delayedCheck()
  const { app, starts } = await mount(page, 'resolution', hold)
  const spinner = app.getByRole('status', { name: 'Checking Jira requests' })
  try {
    await expect.poll(() => starts.length).toBe(1)
    await expect(spinner).toBeVisible()
    await expect(app.getByRole('tablist')).toHaveCount(0)
    await expect(app.getByRole('heading', { name: /Resolution|Review evidence/ })).toHaveCount(0)
  } finally {
    release()
  }
  await expect(app.getByText(/Target met · 100/)).toBeVisible()
  await expect(spinner).toHaveCount(0)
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
  await app.getByRole('tab', { name: 'Evidence' }).click()
  await expect(app.getByText(/on time/).first()).toBeVisible()
  await app.getByRole('tab', { name: 'Report' }).click()
  await expect(app.getByText(/requests on time/)).toBeVisible()
  await app.getByRole('tab', { name: 'Impact' }).click()
  await app.getByText('Review evidence').click()
  await app.getByText('Change mapping').click()
  await expect(app.getByText('Preview matching requests')).toBeVisible()
  expect(starts).toHaveLength(1)
})
test('shows the payment total without a start date or Jira', async ({ page }) => {
  const { app, calls } = await mount(page, 'lease')
  await expect(app.getByRole('heading', { name: '$15,000 over 12 months' })).toBeVisible()
  await app.getByRole('tab', { name: 'Evidence' }).click()
  await expect(app.getByLabel('Evidence type')).toBeVisible()
  await app.getByRole('tab', { name: 'Report' }).click()
  await expect(app.getByText('$15,000 over 12 months').last()).toBeVisible()
  expect(calls).not.toContain('start')
  expect(calls).not.toContain('plan')
})
test('shows a request target without claiming performance or prompting for Jira fields', async ({
  page,
}) => {
  const { app, starts } = await mount(page, 'noService')
  await expect(app.getByRole('heading', { name: /Resolution.*90%/ })).toBeVisible()
  await expect(app.getByText(/Connect Jira/)).toBeVisible()
  await expect(app.getByText(/Target met|Below target/)).toHaveCount(0)
  expect(starts).toHaveLength(0)
})
test('ambiguous customers do not broaden the scope or run a comparison', async ({ page }) => {
  const { app, starts } = await mount(page, 'ambiguous')
  await expect(app.getByRole('table', { name: 'Jira project' })).toBeVisible()
  await expect(app.getByText('Help Desk', { exact: true })).toBeVisible()
  expect(starts).toHaveLength(0)
})
