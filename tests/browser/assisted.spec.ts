import { expect, test } from '@playwright/test'
import { replay } from '@/engine/replay'
import { sample } from '@/samples/renewal'
import type { Input } from '@/shared/invoke'
import type { Configuration } from '@/shared/review'

test('trace a quoted commitment through nine service types into missed deadlines', async ({
  page,
}) => {
  const review = 'c'.repeat(30)
  const run = 'd'.repeat(30)
  const expires = Date.now() + 600000
  const quote = 'For Juniper, send a first reply within two hours to all requests in HELP.'
  const source = {
    title: 'Juniper agreement',
    id: 'direct',
    kind: 'text',
    passages: [
      { id: 'title', text: 'Juniper agreement', location: 'Title' },
      { id: 'p1', text: quote, location: 'Support' },
      { id: 'p2', text: 'Deliver a service review by 28 February 2027.', location: 'Delivery' },
    ],
  }
  const services = Array.from({ length: 9 }, (_, i) => 'Desk ' + (i + 1))
  const snapshot = {
    ...sample,
    from: '2026-09',
    tickets: sample.tickets.slice(-11).map((t, i) => {
      const shift = i < 8 ? 30 * 86400000 : 0
      return {
        ...t,
        created: t.created - shift,
        events: t.events
          .filter((e) => i !== 8 || e.kind !== 'support')
          .map((e) => ({ ...e, at: e.at - shift })),
        service: services[i % 9] ?? 'Desk 1',
      }
    }),
  }
  let settings: Configuration | undefined
  let saved: Input<'save'> | undefined
  let calls = 0
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  const brief = {
    month: '2026-11',
    focus: 'missed',
    impact: 'Delays affected several desks.',
    evidence: 'Check which public replies qualify.',
    negotiation: 'Agree which replies count before extending the deadline.',
    executive: 'Confirm the scope before signing.',
    operations: 'Check the reply authors.',
  }
  await page.exposeFunction(
    'testCall',
    (method: string, input: Input<'start'> & Input<'save'> & Input<'chat'>) => {
      switch (method) {
        case 'welcome':
          return { jira: true, installation: 'local', recent: [] }
        case 'chat':
          if (input.prompt === 'What if Desk 9 had three hours?')
            return {
              tool: 'simulate',
              view: 'summary',
              changes: [{ service: 'Desk 9', minutes: 180 }],
            }
          return { tool: 'simulate', view: 'timeline', ticket: 'HELP-99' }
        case 'open':
          return {
            ai: true,
            review: { id: review, expires },
            source,
            jira: true,
            canEdit: true,
            runs: saved ? [run] : [],
          }
        case 'interpret':
          return {
            projects: [{ key: 'HELP', name: 'Juniper Help' }],
            reading: {
              summary: 'Public support for Juniper.',
              customer: 'Juniper',
              project: 'HELP',
              projectScope: quote,
              terms: [
                { subject: 'Initial support', kind: 'reply', quote, passage: 'p1', minutes: 120 },
              ],
            },
          }
        case 'organizations':
          return null
        case 'authors':
          return [
            { id: 'agent', name: 'Support agent' },
            { id: 'app', name: 'Auto', automated: true },
          ]
        case 'start':
          settings = input.settings
          return { settings, snapshot, collection: 'test', gaps: [], done: 11, total: 11 }
        case 'match':
          return {
            mapping: {
              matches: services.map((service) => ({
                service,
                minutes: 120,
                passage: 'p1',
                reason: 'All desks are covered.',
              })),
            },
          }
        case 'save':
          saved = input
          return { id: run, ready: true }
        case 'result':
          return {
            expires,
            brief: calls === 2 ? brief : undefined,
            decisions: [],
            reports: [],
            results: saved?.scenarios.map((t) => replay(snapshot, t)),
            analysis: { review, id: run, source, settings, snapshot, scenarios: saved?.scenarios },
          }
        case 'analyze':
          calls++
          if (calls === 1) return { problem: 'Summary unavailable.' }
          return pending.then(() => ({ brief }))
        default:
          throw Error(method)
      }
    },
  )
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(){
   let move
   return {history:{location:{pathname:'/reviews/${review}${saved ? '/runs/' + run : ''}'},listen(f){move=f;return ()=>{}}},client:{origin:location.origin,navigate(pathname){move({pathname})},call:window.testCall}}
 }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="880" height="850"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  await expect(app.getByText(quote, { exact: true }).first()).toBeVisible()
  await app.getByRole('button', { name: 'Test in Jira' }).click()
  await expect(app.getByText('Juniper Help', { exact: true })).toBeVisible()
  await expect(app.getByLabel('Customer scope')).toHaveValue('project')
  await expect(app.getByLabel('Customer name')).toHaveValue('Juniper')
  await expect(app.getByLabel('Auto · App')).toBeDisabled()
  await expect(app.getByLabel('Support agent')).not.toBeChecked()
  await app.getByLabel('Support agent').check()
  await app.getByText('Preview matching requests').click()
  await expect(app.getByText('Suggested service matches')).toBeVisible()
  await expect(app.getByLabel('Desk 9 response minutes')).toHaveValue('120')
  await expect(app.getByLabel('Monthly target percent')).toHaveValue('')
  await expect(app.getByText('Run proposal')).toBeDisabled()
  await app.getByLabel('Monthly target percent').fill('95')
  await app.getByLabel('I verified').check()
  await app.getByText('Run proposal').click()
  const back = app.getByRole('button', { name: 'Back', exact: true })
  await expect(back.locator('svg')).toBeVisible()
  await expect(back).toHaveText('')
  await expect(app.getByText('Summary unavailable.')).toBeVisible()
  await app.getByRole('button', { name: 'Retry' }).click()
  const loading = app.getByRole('status', { name: 'Preparing summary' })
  await expect(loading).toBeVisible()
  await expect(app.getByLabel('Review month')).toHaveValue('2026-10')
  await expect(app.getByRole('table', { name: 'Contract comparison' })).toBeVisible()
  for (const name of ['Evidence', 'Counteroffer', 'Report', 'Impact']) {
    await app.getByRole('tab', { name }).click()
    await expect(loading).toBeVisible()
  }
  release()
  await expect(app.getByText(brief.impact)).toBeVisible()
  await expect(loading).toHaveCount(0)
  await expect(app.getByText(/AI assessment|Analysing the evidence/)).toHaveCount(0)
  expect(settings?.scope.support).toEqual(['agent'])
  expect(saved?.scenarios[0]?.limits).toHaveLength(9)
  const table = app.getByRole('table', { name: 'Contract comparison' })
  await expect(table.getByRole('columnheader', { name: 'Counteroffer' })).toHaveCount(0)
  async function checkServices() {
    await expect(table.locator('details')).toHaveCount(0)
    await expect(table.getByText(/request types/)).toHaveCount(0)
    for (const service of services) {
      const row = table.getByRole('row').filter({ hasText: service })
      await expect(row.getByRole('rowheader')).toHaveText(service)
      await expect(row.getByRole('cell').first()).toHaveText('2 hours')
    }
  }
  await checkServices()
  await app.getByText('View November 2026 evidence').click()
  await expect(app.getByText(/Check which public replies qualify/)).toBeVisible()
  await expect(app.getByLabel('Request outcome')).toHaveValue('missed')
  await expect(app.getByRole('option', { name: 'Missed (3)' })).toHaveCount(1)
  await expect(app.getByRole('heading', { name: 'HELP-98 · Missed' })).toBeVisible()
  await expect(
    app.getByText('No qualifying reply by the deadline in the verified history.'),
  ).toBeVisible()
  await app.getByRole('button', { name: /HELP-99/ }).click()
  await expect(app.getByRole('heading', { name: /HELP-99.*late/ })).toBeVisible()
  await app.getByRole('tab', { name: 'Counteroffer' }).click()
  await expect(app.getByText(brief.negotiation)).toBeVisible()
  await expect(app.getByRole('table').getByRole('row')).toHaveCount(4)
  await app.getByRole('button', { name: 'Show all 9 request types' }).click()
  await expect(app.getByRole('table').getByRole('row')).toHaveCount(10)
  await expect(app.getByText('0 / 0')).toHaveCount(0)
  await app.getByRole('tab', { name: 'Report' }).click()
  await expect(app.getByText(brief.executive)).toBeVisible()
  await checkServices()
  await expect(app.getByRole('heading', { name: source.title })).toHaveCount(1)
  await app.getByLabel('Audience').selectOption('Negotiation')
  await expect(app.getByText(brief.executive)).toHaveCount(0)
  await app.getByLabel('Audience').selectOption('Operations')
  await expect(app.getByText(brief.operations)).toBeVisible()
  await expect(app.getByText('November 2026 · 3 requests')).toBeVisible()
  await expect(app.getByText('No requests in 1 month.')).toBeVisible()
  await expect(app.getByText(/0 of 0/)).toHaveCount(0)
  await page.reload()
  await expect(app.getByText(brief.impact)).toBeVisible()
  await expect(loading).toHaveCount(0)
  expect(calls).toBe(2)
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Ask about this review' }).click()
  await app.getByRole('dialog').getByRole('textbox').fill('What if Desk 9 had three hours?')
  await app.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(app.getByRole('dialog')).toContainText('Desk 9 · 2 hours → 3 hours')
  await expect(app.getByRole('dialog')).toContainText(/on time \([0-9.]+%\)/)
  await expect(app.getByRole('button', { name: 'Test counteroffer' })).toBeVisible()
  await app.getByRole('dialog').getByRole('textbox').fill('Explain HELP-99')
  await app.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(app.getByRole('heading', { name: /HELP-99.*late/ })).toBeVisible()
  await app.getByRole('tab', { name: 'Impact' }).click()
  await app.getByLabel('Review month').selectOption('2026-09')
  await expect(app.getByRole('heading', { name: 'No covered requests' })).toBeVisible()
  await expect(app.getByText(/0 of 0/)).toHaveCount(0)
  await app.getByLabel('Review month').selectOption('2026-10')
  for (const width of [1440, 1024, 820, 768, 390, 320]) {
    await page
      .locator('iframe')
      .evaluate((frame, width) => frame.setAttribute('width', String(width)), width)
    const body = app.locator('.desk .body')
    expect(await body.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
    const singleLine = await app.getByRole('tab').evaluateAll((tabs) =>
      tabs.every((tab) => {
        const range = document.createRange()
        range.selectNodeContents(tab)
        return range.getClientRects().length === 1
      }),
    )
    expect(singleLine, 'Tab labels at ' + width + 'px').toBe(true)
  }
  await expect(app.getByRole('button', { name: 'Open in Confluence' })).toHaveCount(0)
  await app.getByRole('button', { name: 'View contract' }).click()
  const text = app.getByRole('article', { name: 'Contract text' })
  await expect(text).toBeVisible()
  await expect(text).toContainText(quote)
  await expect(text).toContainText('Deliver a service review')
  await expect(app.getByText('Juniper agreement', { exact: true })).toHaveCount(1)
  await expect(app.getByRole('button', { name: 'Open in Confluence' })).toHaveCount(0)
  await expect(app.getByText('Contract text', { exact: true })).toHaveCount(0)
  await expect(app.getByRole('button', { name: 'Contract', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(
    await app.locator('.desk .body').evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true)
  expect(calls).toBe(2)
})
