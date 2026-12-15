import { expect, test } from '@playwright/test'

test('opens the renewal in the Tzu workspace and keeps navigation local', async ({ page }) => {
  await page.goto('/demo.html')
  await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveText([
    'Impact',
    'Evidence',
    'Counteroffer',
    'Decision',
    'Report',
  ])
  await expect(page.getByText('76 of 100', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'View evidence' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Evidence' })).toContainText('14 were for Core')
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('button', { name: 'Review history' }).click()
  await expect(page.getByRole('button', { name: 'History', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tzu home' }).click()
  await expect(page.getByRole('button', { name: 'Support agreement', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Support renewal', exact: true }).click()
  await page.getByRole('button', { name: /^Inbox/ }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
  await page.getByRole('button', { name: 'New review' }).click()
  await expect(page.getByLabel('Contract or clause')).toBeVisible()
  await expect(page).toHaveURL(/\/demo\.html$/)
})

test('the guide and workspace share edits without changing active service levels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#features')
  await page.evaluate(async () => document.fonts.ready)
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  const step = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await app.getByRole('button', { name: 'Edit counteroffer' }).click()
  await expect(step('Test a counteroffer')).toHaveAttribute('aria-expanded', 'true')
  await app.getByRole('button', { name: 'Decrease Integrations deadline' }).click()
  await expect(app.getByText(/87% on time/)).toBeVisible()
  await step('Monitor commitments').click()
  await expect(app.getByRole('heading', { name: 'Support agreement' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'View 5 late replies' })).toBeVisible()
  await step('Prepare a report').click()
  const report = app.getByRole('tabpanel', { name: 'Report' })
  await expect(report).toContainText('87%')
  await expect(report.getByRole('button', { name: 'Export PDF' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await step('Review the proposal').click()
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toContainText('76 of 100')
  expect(await app.locator('html').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('the process connects contract terms to findings without a second workspace', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#how-it-works')
  const section = page.getByRole('region', { name: 'How it works' })
  const flow = section.getByRole('img', { name: /Confluence.*Jira Service Management/ })
  await expect(section.getByRole('heading')).toHaveText([
    'How it works',
    'Understand',
    'Connect',
    'Evaluate',
  ])
  await expect(page.locator('iframe[title="Tzu workspace"]')).toHaveCount(1)
  await expect(page.getByLabel('Find ticket')).toHaveCount(0)
  await expect(page.getByText('Which deadline holds up?')).toHaveCount(0)
  await expect(page.locator('#how-it-works + #rovo')).toHaveCount(1)
  await expect(flow).toBeInViewport()
  await expect
    .poll(() =>
      flow
        .locator('img')
        .evaluateAll((images) =>
          images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true)
  await expect(flow.locator('.signal').first()).toHaveCSS('animation-name', 'none')
  for (const width of [1440, 1024, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(flow).toBeVisible()
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('the footer opens the editable counteroffer and ticket search stays in the tour', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Counteroffer' }).click()
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Test a counteroffer' })).toBeInViewport()
  await app.getByRole('tab', { name: 'Evidence' }).click()
  const evidence = app.getByRole('tabpanel', { name: 'Evidence' })
  await expect(evidence).toContainText('76 of 100 on time')
  await expect(evidence.getByRole('heading', { name: /HELP-77/ })).toBeVisible()
  await evidence.getByLabel('Request outcome').selectOption('all')
  await evidence.getByLabel('Find ticket').fill('HELP-100')
  await expect(evidence.getByRole('heading', { name: /HELP-100/ })).toBeVisible()
  await expect(evidence.getByRole('button', { name: 'Open in Jira' })).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 800 })
  await expect(evidence.getByRole('heading', { name: /HELP-100/ })).toBeVisible()
})

test('scroll advances the desktop tour and leaves manual tab selection usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#features')
  await expect(
    page.getByRole('heading', { name: 'Inside a support contract renewal' }),
  ).toBeVisible()
  const guide = page.getByRole('button', { name: 'Test a counteroffer' })
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await guide.hover()
  await page.mouse.wheel(0, 360)
  await expect(guide).toHaveAttribute('aria-expanded', 'true')
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await app.getByRole('tab', { name: 'Report' }).click()
  await expect(page.getByRole('button', { name: 'Prepare a report' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
})
