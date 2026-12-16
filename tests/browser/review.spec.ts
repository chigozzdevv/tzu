import { expect, test } from '@playwright/test'
import { replay } from '@/engine/replay'
import { sample } from '@/samples/renewal'
import type { Input } from '@/shared/invoke'
import type { Configuration } from '@/shared/review'

test('embedded review pins a passage, collects one request and locks the screen on revocation', async ({
  page,
}) => {
  const review = 'a'.repeat(30)
  const run = 'b'.repeat(30)
  const source = {
    id: '42',
    title: 'Private agreement',
    space: '3',
    version: 7,
    digest: 'abc',
    passages: [
      {
        id: 'p1',
        state: 'candidate',
        minutes: 120,
        target: 9500,
        text: 'First public reply in 2 hours, 95% each month.',
        location: 'Support',
      },
    ],
  }
  let snapshot = {
    ...sample,
    tickets: sample.tickets.slice(88, 89),
    gaps: ['Single request preview. No monthly recommendation.'],
  }
  const expires = Date.now() + 600000
  let settings: Configuration | undefined
  let saved: Input<'save'> | undefined
  let revoked = false
  await page.exposeFunction('testCall', (method: string, input: Input<'save'> & Input<'start'>) => {
    switch (method) {
      case 'welcome':
        return { jira: true, installation: 'local', recent: [] }
      case 'find':
        return [source]
      case 'preview':
        return source
      case 'create':
        return { review, installation: 'local' }
      case 'open':
        return {
          source,
          review: { id: review, page: '42', version: 7, expires },
          changed: false,
          canEdit: true,
          installation: 'local',
          jira: true,
          runs: saved ? [run] : [],
          runDates: saved ? { [run]: Date.UTC(2026, 11, 14, 12, 30) } : {},
        }
      case 'readers':
        return [{ account: 'returning-reader', grants: ['contract', 'evidence', 'finance'] }]
      case 'projects':
        return [{ key: 'HELP', name: 'Help Desk' }]
      case 'organizations':
        return null
      case 'authors':
        return [{ id: 'agent', name: 'Service desk', automated: false }]
      case 'examples':
        return [{ key: 'HELP-89', created: snapshot.tickets[0]?.created }]
      case 'probe':
        return {
          key: 'HELP-89',
          service: 'Core',
          created: snapshot.tickets[0]?.created,
          customer: 1,
          internal: 1,
          publicReplies: 1,
          unidentified: 0,
          authors: ['agent'],
        }
      case 'start':
        settings = input.settings
        if (!settings.single) snapshot = { ...sample, tickets: sample.tickets.slice(88, 91) }
        return { collection: 'batch', done: 1, total: 1, gaps: [], settings, snapshot }
      case 'save':
        saved = input
        return { id: run, ready: true }
      case 'result':
        return {
          expires,
          reports: [],
          decisions: [],
          results: saved?.scenarios.map((t) => replay(snapshot, t)),
          analysis: {
            id: run,
            source: { page: '42', version: 7, digest: 'abc' },
            review,
            settings,
            snapshot,
            scenarios: saved?.scenarios,
          },
        }
      case 'report':
        revoked = true
        return { denied: true }
      default:
        throw Error(method)
    }
  })
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect(onLock){
  let notify
  return {history:{location:{pathname:'/'},listen(listener){notify=listener;return ()=>{}}},client:{
    origin:location.origin,navigate(pathname){notify({pathname})},open(path){ document.body.dataset.opened = path },
    async call(method,input){const data=await window.testCall(method,input);if(data.denied){onLock('Access unavailable');throw Error('Denied')}return data}
  }}
 }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="1100" height="800"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  await app.getByRole('button', { name: 'New review' }).click()
  await app.getByRole('button', { name: 'Upload', exact: true }).click()
  await app.getByRole('button', { name: 'Import from Confluence' }).click()
  await app.getByLabel('Page title or link').fill('42')
  await app.getByRole('button', { name: /Private agreement/ }).click()
  await app.getByRole('button', { name: 'Continue' }).click()
  await expect(app.getByRole('heading', { name: 'Private agreement' })).toBeVisible()
  await app.getByRole('button', { name: 'Test service levels' }).click()
  await app.getByRole('button', { name: 'Change', exact: true }).click()
  await app.getByLabel('Confirmed source').selectOption('p1')
  await app.getByText('Evidence settings').click()
  await app.getByText('Check access to a service request').click()
  await expect(app.getByLabel('Request key to check')).toHaveValue('HELP')
  await app.getByRole('button', { name: 'Find project requests' }).click()
  await app.getByRole('button', { name: /HELP-89 · 2026/ }).click()
  await expect(app.getByText(/Reporter comments 1/)).toBeVisible()
  await app.getByRole('button', { name: 'Use for single request' }).click()
  await expect(app.getByText('Help Desk', { exact: true })).toBeVisible()
  await expect(app.getByLabel('Support account IDs')).toHaveValue('')
  await expect(app.getByLabel('From', { exact: true })).toHaveValue('2026-11')
  await app.getByLabel('Customer scope').selectOption('project')
  await app.getByLabel('Customer name').fill('Northwind')
  await app.getByLabel('Service desk', { exact: true }).check()
  await expect(app.getByLabel('Single request preview')).toHaveValue('HELP-89')
  await app.getByLabel('Assumptions').fill('Dedicated service project')
  await app.getByRole('button', { name: 'Preview matching requests' }).click()
  await app.getByRole('button', { name: 'Change mapping' }).click()
  await expect(app.getByLabel('Single request preview')).toHaveValue('HELP-89')
  await expect(app.getByLabel('Customer name')).toHaveValue('Northwind')
  await expect(app.getByLabel('Support account IDs')).toHaveValue('agent')
  await expect(app.getByLabel('Assumptions')).toHaveValue('Dedicated service project')
  await app.getByRole('button', { name: 'Preview matching requests' }).click()
  await app.getByLabel('I verified').check()
  await app.getByRole('button', { name: 'Run proposal' }).click()
  await expect(app.getByText(/Provisional results/)).toBeVisible()
  expect(settings).toMatchObject({
    passage: 'p1',
    single: 'HELP-89',
    scope: { project: 'HELP', support: ['agent'] },
  })
  expect(saved?.scenarios).toHaveLength(1)
  const original = app.getByRole('button', { name: 'Open in Confluence' })
  const frame = page.locator('iframe')
  await frame.evaluate((node) => node.setAttribute('width', '320'))
  const view = app.getByRole('button', { name: 'View contract', exact: true })
  await expect(view).toBeVisible()
  expect(await app.locator('.page-head').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Share review' }).click()
  await expect(app.getByLabel('Reader account ID')).toBeVisible()
  await app.getByLabel('Reader account ID').fill('returning-reader')
  await expect(app.getByLabel('Saved costs and capacity')).toBeChecked()
  await expect(app.getByRole('button', { name: 'Update access' })).toBeEnabled()
  await app.getByLabel('Reader account ID').fill('new-reader')
  await expect(app.getByLabel('Saved costs and capacity')).not.toBeChecked()
  await expect(app.getByRole('button', { name: 'Remove reader' })).toBeDisabled()
  await app.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(app.getByLabel('Reader account ID')).toBeHidden()
  await view.click()
  await expect(original).toBeVisible()
  await original.click()
  await frame.evaluate((node) => node.setAttribute('width', '1100'))
  await expect(app.locator('body')).toHaveAttribute(
    'data-opened',
    '/wiki/pages/viewpage.action?pageId=42',
  )
  const contract = app.getByRole('article', { name: 'Contract text' })
  await expect(contract).toBeVisible()
  await expect(contract).toContainText('First public reply in 2 hours')
  await app.getByRole('button', { name: 'History', exact: true }).click()
  await expect(app.locator('.history time')).toHaveAttribute('datetime', '2026-12-14T12:30:00.000Z')
  await app.getByRole('button', { name: 'View results' }).click()
  await expect(app.getByText(/Provisional results/)).toBeVisible()
  await app.getByRole('button', { name: 'More actions' }).click()
  await app.getByRole('button', { name: 'Review history' }).click()
  await app.getByRole('button', { name: 'Reuse settings' }).click()
  await expect(app.getByLabel('Customer name')).toHaveValue('Northwind')
  await expect(app.getByLabel('Single request preview')).toHaveValue('')
  await app.getByRole('button', { name: 'Preview matching requests' }).click()
  await expect(app.getByText(/no rule for Integrations/)).toBeVisible()
  await expect(app.getByRole('button', { name: 'Run comparison' })).toBeDisabled()
  await expect(app.getByLabel('I verified')).toBeDisabled()
  const extra = app.getByLabel('Integrations response minutes').first()
  await expect(extra).toHaveValue('')
  await extra.fill('240')
  await app.getByLabel('I verified').check()
  await app.getByRole('button', { name: 'Run comparison' }).click()
  await expect(app.getByRole('tab', { name: 'Impact' })).toBeVisible()
  expect(saved?.scenarios[0]).toMatchObject({
    label: 'Manual baseline',
    limits: [
      { service: 'Core', minutes: 120 },
      { service: 'Integrations', minutes: 240 },
    ],
  })
  await app.getByRole('tab', { name: 'Report' }).click()
  await app.getByRole('button', { name: 'Save report' }).click()
  await expect(app.getByText('Access unavailable')).toBeVisible()
  await expect(app.getByText('Private agreement')).toHaveCount(0)
  expect(revoked).toBe(true)
})

test('only owners can recover settings when Forge cannot verify saved Jira evidence', async ({
  page,
}) => {
  const review = 'a'.repeat(30)
  const run = 'b'.repeat(30)
  let owner = true
  let recoveries = 0
  let lookups = 0
  await page.exposeFunction('checkEvidence', (method: string) => {
    if (method === 'projects') lookups++
    if (method === 'welcome')
      return { ok: true, data: { jira: true, installation: 'local', recent: [] } }
    if (method === 'open')
      return {
        ok: true,
        data: {
          review: { id: review, page: '42', version: 1, expires: Date.now() + 600000 },
          source: {
            id: '42',
            title: 'Restricted service',
            space: '3',
            version: 1,
            digest: 'abc',
            passages: [
              {
                id: 'p1',
                state: 'candidate',
                minutes: 120,
                target: 9500,
                text: 'First reply within 2 hours.',
                location: 'Service',
              },
            ],
          },
          changed: false,
          canEdit: owner,
          installation: 'local',
          jira: true,
          runs: [run],
        },
      }
    if (method === 'recover' && owner) {
      recoveries++
      return {
        ok: true,
        data: {
          passage: 'p1',
          assumption: 'Scope verified',
          scope: {
            project: 'HELP',
            customerField: '',
            customer: '',
            serviceField: 'requestType',
            support: ['agent'],
            bots: [],
            from: '2026-05',
            through: '2026-05',
            zone: 'UTC',
          },
        },
      }
    }
    return { ok: false, code: 'forbidden', message: 'Access unavailable' }
  })
  await page.route('**/@forge_bridge.js*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export const invoke = window.checkEvidence, router = {}, view = {
      getContext: async () => ({siteUrl: location.origin}),
      createHistory: async () => ({location: { pathname: '/reviews/${review}/runs/${run}' }, listen(){return () => {}}})
    }; export default { invoke, router, view }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="1100" height="800"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  const refresh = app.getByRole('button', { name: 'Refresh from Jira' })
  await expect(refresh).toBeVisible()
  await expect(app.getByText('Restricted service')).toHaveCount(0)
  await refresh.click()
  await expect(app.getByRole('heading', { name: 'Refresh results' })).toBeVisible()
  expect(lookups).toBe(0)
  await expect(app.getByText('First reply within 2 hours.')).toBeVisible()
  owner = false
  await page.reload()
  await expect(app.getByText('Access unavailable')).toBeVisible()
  await expect(refresh).toHaveCount(0)
  await expect(app.getByText('Restricted service')).toHaveCount(0)
  expect(recoveries).toBe(1)
})
