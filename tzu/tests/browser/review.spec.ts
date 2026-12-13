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
  const snapshot = {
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
        }
      case 'start':
        settings = input.settings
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
      case 'chat':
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
    origin:location.origin,navigate(pathname){notify({pathname})},open(){},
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
  await app.getByLabel('Page title or ID').fill('42')
  await app.getByRole('button', { name: 'Search' }).click()
  await app.getByRole('button', { name: 'Start private review' }).click()
  await expect(app.getByText('Published page 42 · pinned v7')).toBeVisible()
  await app.getByLabel('Confirmed source').selectOption('p1')
  await app.getByLabel('Service project key').fill('HELP')
  await app.getByLabel('Customer field').fill('project')
  await app.getByLabel('Customer name').fill('Northwind')
  await app.getByLabel('Support account IDs').fill('agent')
  await app.getByLabel('Single request preview').fill('HELP-89')
  await app.getByLabel('Assumptions').fill('Dedicated service project')
  await app.getByRole('button', { name: 'Preview matching requests' }).click()
  await app.getByLabel('I verified').check()
  await app.getByRole('button', { name: 'Run proposal' }).click()
  await expect(app.getByText('Provisional', { exact: true })).toBeVisible()
  expect(settings).toMatchObject({
    passage: 'p1',
    single: 'HELP-89',
    scope: { project: 'HELP', support: ['agent'] },
  })
  expect(saved?.scenarios).toHaveLength(1)
  await app.getByRole('button', { name: 'Ask Tzu' }).click()
  await app.getByRole('button', { name: 'What changed?' }).click()
  await expect(app.getByText('Access unavailable')).toBeVisible()
  await expect(app.getByText('Private agreement')).toHaveCount(0)
  expect(revoked).toBe(true)
})
