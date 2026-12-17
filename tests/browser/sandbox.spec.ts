import { expect, test } from '@playwright/test'

test('keeps unknown staffing costs blank in the renewal and only asks for hours on request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 820 })
  await page.goto('/demo.html')
  await page.getByText('Estimate operating cost').click()
  const form = page.getByRole('dialog')
  await expect(form.locator('input:visible')).toHaveCount(0)
  await expect(form).toContainText('Jira timestamps')
  await form.getByText('Enter planned hours').click()
  await expect(form.locator('input:visible')).toHaveCount(3)
  await form.getByLabel('Currency').fill('NGN')
  await form.getByLabel('Cost per extra hour').fill('50000')
  await form.getByLabel('Proposal').fill('4')
  await expect(form).toContainText('200,000')
  expect(await form.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await form.getByText('Apply estimate').click()
  const comparison = page.getByRole('table', { name: 'Contract comparison' })
  await expect(
    comparison.getByRole('row', { name: /Extra coverage/ }).getByRole('cell'),
  ).toHaveText(['—', /200,000/, '—'])
  await expect(page.getByText(/counteroffer costs/)).toHaveCount(0)
})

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
  await expect(step('Test a counteroffer')).toHaveAttribute('aria-pressed', 'true')
  await app.getByRole('button', { name: 'Decrease Integrations deadline' }).click()
  await expect(app.getByText(/87% on time/)).toBeVisible()
  await step('Monitor the current agreement').click()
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
    'Bring in your contract',
    'Test the terms',
    'Monitor active contracts',
  ])
  await expect(section.locator('.process p').last()).toHaveText(
    'Compare offers, then turn on alerts for the terms you accept.',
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
    const visibleLabels = flow.locator('.flow-sources span:visible, .flow-results span:visible')
    await expect(visibleLabels).toHaveCount(8)
    expect(
      await visibleLabels.evaluateAll((items) =>
        items.every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
    ).toBe(true)
    const lines = await section
      .locator('.process p')
      .evaluateAll((items) =>
        items.map((p) =>
          Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)),
        ),
      )
    expect(Math.max(...lines), `Description lines at ${width}px`).toBeLessThanOrEqual(3)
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
    ['Read contract', '95% of requests', 'Contract'],
    ['Inspect evidence', '100 requests', 'Evidence'],
    ['Compare terms', '87 of 100 replies', 'Trial'],
    ['Find a counteroffer', '4 hours for Integrations', 'Counteroffer'],
    ['Create private report', 'once you confirm', 'Report'],
  ] as const) {
    await page.goto('/#rovo')
    await section.getByRole('tab', { name: action }).click()
    await expect(reply).toHaveAccessibleName(action)
    const tools = {
      Contract: 'tzu_read',
      Evidence: 'tzu_context',
      Trial: 'tzu_simulate',
      Counteroffer: 'tzu_optimize',
      Report: 'tzu_report',
    }
    await expect(reply.locator('code')).toHaveText(tools[view])
    await expect(reply).toContainText(detail)
    if (view === 'Trial' || view === 'Counteroffer') {
      await expect(reply.locator('dd')).toHaveText(['76%', view === 'Trial' ? '87%' : '95%'])
    }
    await reply.getByRole('link').click()
    await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
    if (view === 'Contract') {
      await expect(page.getByRole('button', { name: 'Contract', pressed: true })).toBeVisible()
    } else if (view === 'Trial') {
      const editor = page.getByRole('tabpanel', { name: 'Counteroffer' })
      const hours = editor.getByLabel('Integrations deadline in hours')
      const increase = editor.getByRole('button', { name: 'Increase Integrations deadline' })
      await expect(editor.getByLabel('Core deadline in hours')).toHaveValue('3')
      await expect(hours).toHaveValue('2')
      await expect(editor).toContainText('87% on time')
      await increase.click()
      await expect(hours).toHaveValue('3')
      await expect(editor).toContainText('87% on time')
      await increase.click()
      await expect(hours).toHaveValue('4')
      await expect(editor).toContainText('95% on time')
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
  await expect(active).toHaveText('Find a counteroffer')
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
    await expect(active).toHaveText('Read contract')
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
    // Clicking an off-screen question would scroll it into view and hide a broken deep link.
    await expect(page.locator('#rovo-tools [role="tablist"]')).toBeVisible()
    await expect(questions.last()).toBeInViewport({ ratio: 1 })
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
    await expect(faq.locator('a[href*=demo]')).toHaveCount(0)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Sandbox' }).click()
    await expect(page.getByRole('heading', { name: 'Support renewal' })).toBeVisible()
  }
})

test('the closing action goes to installation and the hero keeps its sandbox', async ({ page }) => {
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#contact')
    const footer = page.getByRole('contentinfo')
    const action = footer.getByRole('link', { name: 'Install Tzu' })
    await expect(action).toBeInViewport({ ratio: 1 })
    await expect(footer.getByRole('link', { name: 'Install Tzu' })).toHaveCount(1)
    await action.click()
    await expect(page.getByRole('heading', { name: 'Set up Tzu' })).toBeVisible()
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Try the sandbox' })).toHaveAttribute(
      'href',
      '/demo.html',
    )
  }
})

test('the footer opens the tour and ticket search stays in the review', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Product tour' }).click()
  await page.getByRole('button', { name: 'Test a counteroffer' }).click()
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

test('scrolling leaves the tour on the selected step and the keyboard changes it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/#features')
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  const step = page
    .getByRole('group', { name: 'Product tour' })
    .getByRole('button', { pressed: true })
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'Tzu home' })).toHaveCount(0)
  await step.press('ArrowDown')
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await expect(step).toHaveAccessibleName('Test a counteroffer')
  const origin = await page.evaluate(() => window.scrollY)
  await page.mouse.move(880, 450)
  await page.mouse.wheel(0, 430)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(origin + 350)
  await expect(step).toHaveAccessibleName('Test a counteroffer')
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await page.evaluate((y) => window.scrollTo(0, y), origin)
  await step.press('End')
  await expect(app.getByRole('heading', { name: 'Support agreement' })).toBeVisible()
  await step.press('Home')
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await app.getByRole('tab', { name: 'Report' }).click()
  await expect(step).toHaveAccessibleName('Prepare a report')
})

test('the tour fits the result and PDF action without an inner scrollbar at every width', async ({
  page,
}) => {
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  const guide = page.getByRole('group', { name: 'Product tour' })
  const fits = () =>
    app
      .locator('html')
      .evaluate(
        (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
      )
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [820, 1180],
    [768, 1024],
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/#features')
    await page.evaluate(() => document.fonts.ready)
    const edit = app.getByRole('button', { name: 'Edit counteroffer' })
    await expect(edit).toBeVisible()
    await expect.poll(fits).toBe(true)
    if (width >= 1024) await expect(edit).toBeInViewport({ ratio: 1 })
    const report = guide.getByRole('button', { name: 'Prepare a report' })
    const position = () => report.evaluate((el) => el.getBoundingClientRect().top)
    const first = await position()
    await report.click()
    await expect(app.getByRole('button', { name: 'Export PDF' })).toBeVisible()
    await expect.poll(fits).toBe(true)
    expect(await position()).toBeCloseTo(first, 0)
    await guide.getByRole('button', { name: 'Review the proposal' }).click()
    await expect(edit).toBeVisible()
    await expect.poll(fits).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('setup offers an inline copy icon with keyboard feedback and plain action styling', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    })
  })
  await page.goto('/setup/')
  const button = page.getByRole('button', { name: 'Copy rent summary' })
  await expect(button).toHaveText('')
  await expect(button.locator('svg g')).toBeVisible()
  for (const action of [
    button,
    page.getByRole('link', { name: /Request an installation link/ }),
    page.locator('header nav [aria-current]'),
  ]) {
    await action.hover()
    await expect(action).toHaveCSS('text-decoration-line', 'none')
  }
  await button.focus()
  await button.press('Enter')
  await expect(page.locator('body')).toHaveAttribute(
    'data-copied',
    await page.locator('#sample').innerText(),
  )
  await expect(button.locator('svg > path')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Copied')
  await expect(button.locator('svg g')).toBeVisible()
  await page.goto('/setup/#mcp')
  const endpoint = page.getByRole('button', { name: 'Copy MCP server URL' })
  await endpoint.press('Enter')
  await expect(page.locator('body')).toHaveAttribute(
    'data-copied',
    'https://mcp.atlassian.com/forge/c9a9806c-01dd-4f04-826e-0e56fbf10015',
  )
  await expect(page.locator('#mcp-status')).toHaveText('Copied')
})

test('the Jira setup link opens an expandable example and keeps the review steps intact', async ({
  page,
}) => {
  for (const width of [1280, 360]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/setup/#jira')
    const example = page.getByRole('link', { name: 'Enlarge screenshot. Choose Jira requests' })
    await expect(example).toBeVisible()
    await example.locator('img').evaluate((el) => (el as HTMLImageElement).decode())
    await example.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('img')).toHaveAttribute('src', /guide\/jira\.png$/)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.locator('.step[open]')).toHaveCount(1)
  }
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
  await page.getByRole('button', { name: 'Copy MCP server URL' }).click()
  await expect(page.locator('#mcp-server')).toBeVisible()
  await expect(page.locator('#mcp-server')).toContainText('mcp.atlassian.com/forge/')
  await page.setViewportSize({ width: 320, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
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
