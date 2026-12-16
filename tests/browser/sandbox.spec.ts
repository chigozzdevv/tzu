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
    'Find the terms',
    'Check Jira requests',
    'Test the deadline',
  ])
  await expect(section.locator('.process p').last()).toHaveText(
    'Tzu tests proposed terms and tracks active commitments.',
  )
  await expect(flow.locator('.flow-sources span')).toHaveText([
    'Contract',
    'Confluence',
    'Jira',
    'Jira Service Management',
  ])
  await expect(flow.locator('.flow-results')).toContainText('Monitoring alerts')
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
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1512, 1440, 1280, 1024, 900, 820, 768, 720, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(flow).toBeVisible()
    const center = await flow.locator('.flow-tzu').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return rect.left + rect.width / 2
    })
    expect(center).toBeCloseTo(width / 2, 1)
    const lines = await section
      .locator('.process p')
      .evaluateAll((items) =>
        items.map((p) =>
          Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)),
        ),
      )
    expect(lines, `Description lines at ${width}px`).toEqual([2, 2, 2])
    expect(await section.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('Rovo shows one answer at a time and opens the corresponding sandbox view', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const section = page.getByRole('region', { name: 'Ask Tzu in Rovo' })
  const reply = section.getByRole('tabpanel')
  for (const [action, detail, view] of [
    ['Read the contract', '95% of requests', 'Contract'],
    ['Check the evidence', '100 requests', 'Evidence'],
    ['Test a deadline', '87 of 100 replies', 'Impact'],
    ['Find a counteroffer', '4 hours for Integrations', 'Counteroffer'],
    ['Draft a private report', 'once you confirm', 'Report'],
  ] as const) {
    await page.goto('/#rovo')
    await section.getByRole('tab', { name: action }).click()
    await expect(reply).toHaveAccessibleName(action)
    await expect(reply).toContainText(detail)
    if (view === 'Impact' || view === 'Counteroffer') {
      await expect(reply.locator('dd')).toHaveText(['76%', view === 'Impact' ? '87%' : '95%'])
    }
    await reply.getByRole('link').click()
    await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
    if (view === 'Contract') {
      await expect(page.getByRole('button', { name: 'Contract', pressed: true })).toBeVisible()
    } else {
      await expect(page.getByRole('tabpanel', { name: view })).toBeVisible()
    }
  }
})

test('Rovo tools keep the conversation in place at phone and desktop widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#rovo')
  const section = page.getByRole('region', { name: 'Ask Tzu in Rovo' })
  const active = section.getByRole('tab', { selected: true })
  await expect(active).toHaveText('Test a deadline')
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const chat = section.locator('.rovo-chat')
    const height = await chat.evaluate((element) => element.clientHeight)
    await active.press('Home')
    for (const tab of await section.getByRole('tab').all()) {
      await expect(tab).toBeFocused()
      await expect(tab).toHaveAttribute('aria-selected', 'true')
      expect(await chat.evaluate((element) => element.clientHeight)).toBe(height)
      expect(await section.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
        true,
      )
      await tab.press('ArrowDown')
    }
    await expect(active).toHaveText('Read the contract')
  }
})

test('FAQ answers open individually by click or keyboard without shifting the section', async ({
  page,
}) => {
  const faq = page.getByRole('region', { name: 'Frequently asked questions' })
  const questions = faq.locator('summary')
  const answer = faq.locator('details[open] p')
  const settle = () =>
    faq.evaluate(async (section) => {
      await Promise.allSettled(section.getAnimations({ subtree: true }).map((a) => a.finished))
    })
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#faq')
    await page.evaluate(() => document.fonts.ready)
    await expect(faq.locator('details[open]')).toHaveCount(0)
    const top = () => faq.locator('h2').evaluate((el) => el.getBoundingClientRect().top)
    const start = await top()
    await questions.nth(2).click()
    await expect(answer).toContainText('first public reply')
    await questions.nth(3).press('Enter')
    await expect(answer).toContainText('people you invite')
    await questions.nth(3).press('Space')
    await expect(faq.locator('details[open]')).toHaveCount(0)
    await settle()
    await questions.last().click()
    await expect(answer).toContainText('Tzu inbox')
    await settle()
    await expect(answer).toBeInViewport({ ratio: 1 })
    expect(await top()).toBeCloseTo(start, 0)
    await questions.last().click()
    await expect(faq.locator('details[open]')).toHaveCount(0)
  }
})

test('FAQ navigation keeps setup and sandbox links distinct on desktop and mobile', async ({
  page,
}) => {
  const faq = page.getByRole('region', { name: 'Frequently asked questions' })
  const header = page.getByRole('banner')
  const install = header.getByRole('link', { name: 'Install Tzu' })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    if (width < 1024) await header.getByRole('button', { name: 'Menu' }).click()
    await header.getByRole('link', { name: 'FAQ' }).click()
    await expect(page).toHaveURL(/\/#faq$/)
    await expect(faq.getByRole('heading', { level: 2 })).toBeInViewport()
    await expect(faq.getByRole('heading', { level: 3 })).toHaveCount(6)
    await expect(faq.locator('#install')).toBeHidden()
    expect(await faq.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await expect(install).toHaveAttribute('href', '/setup/')
    await install.click()
    await expect(page.getByRole('heading', { name: 'Set up Tzu' })).toBeVisible()
    await page.goBack()
    await page.getByRole('contentinfo').getByRole('link', { name: 'FAQ' }).click()
    await expect(faq.getByRole('heading', { level: 2 })).toBeInViewport()
    await faq.getByRole('link', { name: /Open the sandbox/ }).click()
    await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
  }
})

test('the closing action opens an editable counteroffer in the sandbox', async ({ page }) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#contact')
    const footer = page.getByRole('contentinfo')
    const action = footer.getByRole('link', { name: 'Test a counteroffer' })
    await expect(action).toBeInViewport({ ratio: 1 })
    await expect(footer.getByRole('link', { name: 'Install Tzu' })).toHaveCount(1)
    await action.click()
    const offer = page.getByRole('tabpanel', { name: 'Counteroffer' })
    await expect(offer).toContainText('95% on time')
    await offer.getByRole('button', { name: 'Decrease Integrations deadline' }).click()
    await expect(offer).toContainText('87% on time')
  }
})

test('the footer opens the editable counteroffer and ticket search stays in the tour', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Counteroffer tour' }).click()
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

test('scrolling over the tour stays on the page and ignores small reversals', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#features')
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  const guide = page.locator('.tour-step [aria-expanded="true"]')
  const title = page.locator('#features-h')
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const top = await title.evaluate((element) => element.getBoundingClientRect().top)
  const origin = await page.evaluate(() => window.scrollY)
  await page.mouse.move(900, 490)
  await page.mouse.wheel(0, 290)
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await page.mouse.wheel(0, -30)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(origin + 260)
  await page.mouse.wheel(0, -22)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(origin + 238)
  await expect(guide).toHaveText('Test a counteroffer')
  await page.mouse.wheel(0, 340)
  await expect(app.getByRole('tabpanel', { name: 'Report' })).toBeVisible()
  await page.mouse.wheel(0, 230)
  await expect(app.getByRole('heading', { name: 'Support agreement' })).toBeVisible()
  await expect(guide).toHaveText('Monitor commitments')
  await page.mouse.wheel(0, -250)
  await expect(app.getByRole('tabpanel', { name: 'Report' })).toBeVisible()
  expect(await title.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(top)
  expect(await page.evaluate(() => window.scrollY)).toBe(origin + 558)
})

test('manual tour changes leave the page in place and allow scrolling the review', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/#features')
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  const origin = await page.evaluate(() => window.scrollY)
  const title = page.locator('#features-h')
  const top = await title.evaluate((element) => element.getBoundingClientRect().top)
  await page.getByRole('button', { name: 'Prepare a report' }).click()
  await expect(app.getByRole('tabpanel', { name: 'Report' })).toBeVisible()
  expect(await page.evaluate(() => window.scrollY)).toBe(origin)
  await page.mouse.move(880, 450)
  await page.mouse.wheel(0, 80)
  await expect.poll(() => app.locator('html').evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.scrollY)).toBe(origin)
  await app.getByRole('tab', { name: 'Impact' }).click()
  await expect(page.locator('.tour-step [aria-expanded="true"]')).toHaveText('Review the proposal')
  expect(await page.evaluate(() => window.scrollY)).toBe(origin)
  expect(await title.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(top)
})

test('setup keeps the rent example available when clipboard access is blocked', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => Promise.reject(new Error('blocked')) },
    })
  })
  await page.goto('/setup/')
  await page.getByRole('button', { name: 'Copy rent summary' }).click()
  await expect(page.locator('#sample')).toBeVisible()
  await expect(page.locator('#sample')).toContainText('USD 21,394.51')
  await page.goto('/setup/#mcp')
  await expect(page.locator('#mcp p').first()).toBeVisible()
})

test('the setup guide shows each real review screen, opens full images and links to privacy', async ({
  page,
}) => {
  for (const width of [1440, 1024, 910, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/setup/')
    const steps = page.locator('.step')
    await expect(steps).toHaveCount(4)
    for (const step of await steps.all()) {
      await step.locator('summary').click()
      await expect(page.locator('.step[open]')).toHaveCount(1)
      const picture = step.locator('img')
      await expect(picture).toBeVisible()
      await picture.evaluate((el) => (el as HTMLImageElement).decode())
      expect(
        await picture.evaluate((el) => {
          const r = el.getBoundingClientRect()
          const container = el.closest('.preview')?.getBoundingClientRect()
          return (
            container &&
            r.top >= container.top - 1 &&
            r.bottom <= container.bottom + 1 &&
            document.documentElement.scrollWidth <= innerWidth
          )
        }),
      ).toBeTruthy()
    }
    await page.getByRole('link', { name: /Enlarge screenshot.*Export/ }).click()
    const enlarged = page.getByRole('dialog')
    await expect(enlarged).toBeVisible()
    await expect(enlarged.locator('img')).toHaveAttribute('src', /report.png$/)
    await page.keyboard.press('Escape')
    await expect(enlarged).toBeHidden()
    await page.locator('header nav').getByRole('link', { name: 'Privacy' }).click()
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible()
    await expect(page.locator('#website')).toContainText('Firebase Hosting')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})
