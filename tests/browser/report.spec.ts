import { expect, test } from '@playwright/test'
import { buildModel } from '@/reports/model'
import { example } from '@/samples/session'
import type { Report } from '@/shared/review'
import { reviewPath } from '@/ui/client'

test('a saved report has one copy control and copies only the selected revision', async ({
  page,
}) => {
  const session = example()
  const review = 'a'.repeat(30)
  const run = 'b'.repeat(30)
  session.analysis.review = review
  session.analysis.id = run
  session.expires = Date.now() + 600000
  const first: Report = {
    id: 'c'.repeat(30),
    revision: 1,
    run,
    created: Date.now(),
    settings: { audience: 'Executive', charts: false, evidence: false, detailed: false },
  }
  const last: Report = {
    ...first,
    id: 'd'.repeat(30),
    revision: 2,
    settings: { ...first.settings, audience: 'Negotiation' },
  }
  first.modelVersion = 1
  const pinned = buildModel(session, first)
  pinned.sections.unshift({
    heading: 'Coverage at approval',
    lines: ['Unchanged from the first revision.', 'May Okafor, may@example.org. Due 31 May 2027.'],
  })
  const archived = { ...session, published: { id: first.id, model: pinned } }
  session.reports = [first, last]
  archived.reports = session.reports
  await page.exposeFunction(
    'reportCall',
    (method: string, input: { report?: string; history?: boolean }) => {
      switch (method) {
        case 'welcome':
          return { jira: true, installation: 'site', recent: [] }
        case 'open':
          return {
            review: { id: review },
            source: { id: 'direct', title: 'Support', passages: [] },
            canEdit: true,
            runs: [run],
            reports: input.history ? session.reports : [],
            installation: 'site',
          }
        case 'result':
          return input.report === first.id ? archived : session
        case 'export':
          return {
            ready: input.report === first.id ? archived : session,
            report: session.reports.find((r) => r.id === input.report),
          }
        default:
          throw Error(method)
      }
    },
  )
  await page.route('**/bridge.ts*', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export async function connect() {
        Object.defineProperty(navigator, 'clipboard', {value: {
          async writeText(value) { document.body.dataset.copied = value }
        }})
        let update
        return {
          history: {location: {pathname: '${reviewPath(review, run, last.id)}'}, listen(fn){update=fn;return ()=>{}}},
          client: {origin:'https://example.test', call:window.reportCall, navigate(pathname){update({pathname})}}
        }
      }`,
    }),
  )
  await page.route('**/frame', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<iframe src="/" width="900" height="890"></iframe>',
    }),
  )
  await page.goto('/frame')
  const app = page.frameLocator('iframe')
  const button = (name: string) => app.getByRole('button', { name, exact: true })
  const actions = button('Copy options')
  const link = button('Copy link')
  const history = button('Review history')
  const body = app.locator('body')
  await expect(button('Copy report')).toBeVisible()
  await expect(app.getByText(/^Negotiation · Saved/)).toBeVisible()
  await expect(app.getByText(/Revision 2|Back to latest|Saved reports/)).toHaveCount(0)
  await expect(app.getByLabel('Audience')).toHaveCount(0)
  await expect(app.locator('.report-tools small')).toHaveText('November 2026 · 100 requests')
  await expect(history).toHaveCount(0)
  await expect(app.getByRole('heading', { name: 'Monthly performance' })).toHaveCount(0)
  await expect(app.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  const reference = app.getByText('Run ' + run)
  await expect(reference).toBeHidden()
  await app.getByText('References', { exact: true }).click()
  await expect(reference).toBeVisible()
  await app.getByText('References', { exact: true }).click()
  await expect(link).toHaveCount(0)
  await expect(app.getByRole('heading', { name: 'Negotiation brief' })).toHaveCount(0)
  await button('More actions').click()
  await expect(history).toHaveCount(1)
  await expect(button('Include Jira requests')).toHaveCount(0)
  await actions.click()
  await expect(history).toHaveCount(0)
  await expect(link).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(actions).toBeFocused()
  await actions.press('ArrowDown')
  await expect(link).toBeFocused()
  await link.press('Enter')
  const url = (item: Report) => 'https://example.test/apps/site' + reviewPath(review, run, item.id)
  await expect(body).toHaveAttribute('data-copied', url(last))
  await expect(link).toHaveCount(0)
  await button('Copy report').click()
  await expect(body).toHaveAttribute('data-copied', /^Negotiation brief\n/)
  await expect(body).toHaveAttribute('data-copied', /References\nRun /)
  await page.locator('iframe').evaluate((el) => el.setAttribute('width', '320'))
  await button('More actions').click()
  await history.click()
  await expect(app.getByRole('heading', { name: 'Review history' })).toHaveCount(0)
  await expect(button('Open Negotiation report')).toBeVisible()
  await expect(button('View results')).toBeVisible()
  expect(await body.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(320)
  await button('Open Executive report').click()
  await expect(app.getByText(/^Executive · Saved/)).toBeVisible()
  await expect(app.getByText('Unchanged from the first revision.')).toBeVisible()
  await button('Copy report').click()
  await expect(body).toHaveAttribute('data-copied', /Unchanged from the first revision/)
  await expect(body).toHaveAttribute(
    'data-copied',
    /\[PERSON_[A-Z]+\], \[EMAIL_[A-Z]+\]\. Due 31 May 2027\./,
  )
  await expect(body).not.toHaveAttribute('data-copied', /Okafor|may@/)
  const pdf = page.waitForEvent('download')
  await button('Export PDF').click()
  expect((await pdf).suggestedFilename()).toBe('tzu-report.pdf')
  await actions.click()
  await expect(link).toBeInViewport({ ratio: 1 })
  await link.click()
  await expect(body).toHaveAttribute('data-copied', url(first))
  await button('Back').click()
  await expect(button('Open Executive report')).toBeVisible()
  await button('Back').click()
  await expect(app.getByText(/^Negotiation · Saved/)).toBeVisible()
  await button('Back').click()
  await expect(app.getByLabel('Audience')).toBeVisible()
  await expect(actions).toHaveCount(0)
  await expect(button('Export PDF')).toBeVisible()
  await expect(button('Save report')).toBeVisible()
  await expect(app.getByText(/Back to latest|Saved reports|Review history/)).toHaveCount(0)
  const notice = app.getByText('Jira request details included')
  const include = async () => {
    await button('More actions').click()
    await button('Include Jira requests').click()
    await expect(notice).toBeVisible()
  }
  await button('Copy report').click()
  await expect(body).not.toHaveAttribute('data-copied', /HELP-1 ·/)
  await include()
  await button('Copy report').click()
  await expect(body).toHaveAttribute('data-copied', /HELP-1 · Core/)
  await button('Remove Jira request details').click()
  await expect(notice).toHaveCount(0)
  await include()
  await app.getByLabel('Audience').selectOption('Negotiation')
  await expect(notice).toHaveCount(0)
  await button('Copy report').click()
  await expect(body).not.toHaveAttribute('data-copied', /HELP-1 ·/)
})
