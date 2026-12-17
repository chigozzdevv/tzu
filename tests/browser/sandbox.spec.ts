import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'

const { hosting } = JSON.parse(readFileSync('firebase.json', 'utf8'))
const installer = hosting.redirects.find((rule: { source: string }) => rule.source === '/install')

test('keeps unknown staffing costs blank in the service review and only asks for hours on request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 820 })
  await page.goto('/demo.html?scenario=service')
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
  ).toHaveText([/200,000/, '—'])
  await expect(page.getByText(/counteroffer costs/)).toHaveCount(0)
})

test('opens the service review in the Tzu workspace and keeps navigation local', async ({
  page,
}) => {
  await page.goto('/demo.html?scenario=service')
  await expect(page.getByRole('heading', { name: 'Incident resolution' })).toBeVisible()
  await expect(page.getByRole('tab')).toHaveText([
    'Impact',
    'Evidence',
    'Counteroffer',
    'Decision',
    'Report',
  ])
  await expect(page.getByText('44 of 81', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'View evidence' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Evidence' })).toContainText('37 of 81 incidents')
  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('button', { name: 'Review history' }).click()
  await expect(page.getByRole('button', { name: 'History', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Tzu home' }).click()
  await expect(
    page.getByRole('button', { name: 'Incident resolution · Replay', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Incident resolution', exact: true }).click()
  await page.getByRole('button', { name: /^Inbox/ }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Incident resolution' })).toBeVisible()
  await page.getByRole('button', { name: 'New review' }).click()
  await expect(page.getByLabel('Contract or clause')).toBeVisible()
  await expect(page).toHaveURL(/\/demo\.html\?scenario=service$/)
})

test('the guide and workspace share edits without changing active service levels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?scenario=service#features')
  await page.evaluate(async () => document.fonts.ready)
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  const step = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toBeVisible()
  await app.getByRole('button', { name: 'Edit counteroffer' }).click()
  await expect(step('Test a counteroffer')).toHaveAttribute('aria-pressed', 'true')
  const deadline = app.getByLabel('Priority 2 deadline in hours')
  await deadline.fill('72')
  await deadline.press('Tab')
  await expect(app.getByText(/71.6% on time/)).toBeVisible()
  await step('Monitor agreed terms').click()
  await expect(app.getByRole('heading', { name: 'Incident resolution · Replay' })).toBeVisible()
  await expect(app.getByRole('button', { name: 'View 37 late resolutions' })).toBeVisible()
  await step('Prepare a report').click()
  const report = app.getByRole('tabpanel', { name: 'Report' })
  await expect(report).toContainText('71.6%')
  await expect(report.getByRole('button', { name: 'Export PDF' })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await step('Review the proposal').click()
  await expect(app.getByRole('tabpanel', { name: 'Impact' })).toContainText('44 of 81')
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
    'Compare offers and track the terms you agree to.',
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

for (const [scenario, title, details] of [
  [
    'delivery',
    'Bug fix proposal',
    ['15 additional bugs', '39 · 30 · 22 · 37', '1 of 3', '2 additional fixes', 'Confirm before'],
  ],
  [
    'service',
    'Incident resolution',
    ['90%', '37 took longer', '58 of 81', '13 days', 'Confirm before'],
  ],
  [
    'lease',
    'Cleburne lease',
    ['$21,394.51', '$7,477.68', '$252,000', '$4,734.12', 'Confirm to generate'],
  ],
] as const) {
  test(
    'Rovo opens all five ' + scenario + ' examples in the correct sandbox view',
    async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const section = page.getByRole('region', { name: 'Ask Tzu in Rovo' })
      const reply = section.getByRole('tabpanel')
      const tools = [
        ['Read contract', 'tzu_read', 'Contract'],
        ['Inspect evidence', 'tzu_context', 'Evidence'],
        ['Compare terms', 'tzu_simulate', 'Trial'],
        ['Find a counteroffer', 'tzu_optimize', 'Counteroffer'],
        ['Create private report', 'tzu_report', 'Report'],
      ] as const
      for (const [index, [action, tool, view]] of tools.entries()) {
        await page.goto('/?scenario=' + scenario + '#rovo')
        await section.getByRole('tab', { name: action }).click()
        await expect(reply).toHaveAccessibleName(action)
        await expect(reply.locator('code')).toHaveText(tool)
        await expect(reply).toContainText(details[index] as string)
        const comparison = view === 'Trial' || view === 'Counteroffer'
        if (comparison && scenario === 'service') {
          await expect(reply.locator('dd')).toHaveText([
            '54.3%',
            view === 'Trial' ? '71.6%' : '90.1%',
          ])
        }
        await expect(reply.getByRole('link')).toHaveAttribute(
          'href',
          '/demo.html?scenario=' + scenario + '&view=' + view,
        )
        await reply.getByRole('link').click()
        await expect(page.getByRole('heading', { name: title })).toBeVisible()
        if (view === 'Contract') {
          await expect(page.getByRole('button', { name: 'Contract', pressed: true })).toBeVisible()
        } else if (comparison) {
          const editor = page.getByRole('tabpanel', { name: 'Counteroffer' })
          await expect(editor).toBeVisible()
          if (scenario === 'service') {
            const hours = editor.getByLabel('Priority 2 deadline in hours')
            await expect(hours).toHaveValue(view === 'Trial' ? '72' : '312')
            await expect(editor).toContainText(view === 'Trial' ? '71.6% on time' : '90.1% on time')
            if (view === 'Trial') {
              await hours.fill('312')
              await hours.press('Tab')
              await expect(editor).toContainText('90.1% on time')
            }
          } else if (scenario === 'delivery') {
            await expect(editor.getByLabel('Quantity')).toHaveValue(view === 'Trial' ? '15' : '2')
            await expect(editor.getByLabel('Calendar days')).toHaveValue('56')
            await expect(editor).toContainText(view === 'Trial' ? '1 of 3' : '3 of 3')
          } else {
            await expect(editor).toContainText('$4,734.12')
          }
        } else {
          await expect(page.getByRole('tabpanel', { name: view })).toBeVisible()
        }
      }
    },
  )
}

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
    await expect(section.getByRole('tabpanel')).toHaveAccessibleName('Read contract')
    await active.press('End')
    await expect(section.getByRole('tabpanel')).toHaveAccessibleName('Create private report')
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

test('every install button opens the shared Confluence and Jira app directly', async ({ page }) => {
  const manifest = parse(readFileSync('manifest.yml', 'utf8'))
  const url = new URL(installer.destination)
  expect(installer.type).toBe(302)
  expect(url.origin).toBe('https://developer.atlassian.com')
  expect(url.pathname).toBe('/console/install/' + manifest.app.id.split('/').at(-1))
  expect(url.searchParams.get('signature')).toBeTruthy()
  expect(url.searchParams.getAll('product')).toEqual(['confluence', 'jira'])
  for (const [path, count] of [
    ['/', 3],
    ['/setup/', 2],
    ['/privacy/', 1],
  ] as const) {
    await page.goto(path)
    await expect(page.locator('a[href^="mailto:"][href*="installation"]')).toHaveCount(0)
    const buttons = page.locator('a[data-install]')
    await expect(buttons).toHaveCount(count)
    for (const button of await buttons.all()) {
      await expect(button).toHaveAttribute('href', installer.destination)
      await expect(button).toHaveAttribute('target', '_blank')
      await expect(button).toHaveAttribute('rel', /noopener/)
    }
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
    await expect(install).toHaveAttribute('href', installer.destination)
    await faq.getByText('What does setup require?').click()
    await faq.getByRole('link', { name: 'Read the setup guide' }).click()
    await expect(page.getByRole('heading', { name: 'Set up Tzu' })).toBeVisible()
    await page.goBack()
    await page.getByRole('contentinfo').getByRole('link', { name: 'FAQ' }).click()
    await expect(faq.getByRole('heading', { level: 2 })).toBeInViewport()
    await expect(faq.locator('a[href*=demo]')).toHaveCount(0)
    await page.getByRole('contentinfo').getByRole('link', { name: 'Sandbox' }).click()
    await expect(page.getByRole('heading', { name: 'Incident resolution' })).toBeVisible()
  }
})

test('the closing action goes to installation and the hero keeps its sandbox', async ({ page }) => {
  await page
    .context()
    .route('https://developer.atlassian.com/console/install/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/plain', body: 'Installer' }),
    )
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/#contact')
    const footer = page.getByRole('contentinfo')
    const action = footer.getByRole('link', { name: 'Install Tzu' })
    await expect(action).toBeInViewport({ ratio: 1 })
    await expect(footer.getByRole('link', { name: 'Install Tzu' })).toHaveCount(1)
    const [popup] = await Promise.all([page.waitForEvent('popup'), action.click()])
    await expect(popup).toHaveURL(installer.destination)
    await popup.close()
    await expect(page).toHaveURL(/\/#contact$/)
    await page.goto('/')
    await expect(page.getByRole('link', { name: 'Try the sandbox' })).toHaveAttribute(
      'href',
      '/demo.html?scenario=service',
    )
  }
})

test('the footer opens the tour and ticket search stays in the review', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?scenario=service')
  await page.getByRole('contentinfo').getByRole('link', { name: 'Product tour' }).click()
  await page.getByRole('button', { name: 'Test a counteroffer' }).click()
  const app = page.frameLocator('iframe[title="Tzu workspace"]')
  await expect(app.getByRole('tabpanel', { name: 'Counteroffer' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Test a counteroffer' })).toBeInViewport()
  await app.getByRole('tab', { name: 'Evidence' }).click()
  const evidence = app.getByRole('tabpanel', { name: 'Evidence' })
  await expect(evidence).toContainText('44 of 81 on time')
  await expect(evidence.getByRole('heading', { name: /INC0025469/ })).toBeVisible()
  await evidence.getByLabel('Request outcome').selectOption('all')
  await evidence.getByLabel('Find ticket').fill('INC0024983')
  await expect(evidence.getByRole('heading', { name: /INC0024983/ })).toBeVisible()
  await expect(evidence.getByRole('button', { name: 'Open in Jira' })).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 800 })
  await expect(evidence.getByRole('heading', { name: /INC0024983/ })).toBeVisible()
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
  await expect(app.getByRole('heading', { name: 'Incident resolution · Replay' })).toBeVisible()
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
    await page.goto('/?scenario=service#features')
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

test('Setup and Privacy share the homepage navigation on desktop and mobile', async ({ page }) => {
  const header = page.getByRole('banner')
  const menu = header.getByRole('button', { name: 'Menu' })
  const destinations = () =>
    header
      .getByRole('navigation')
      .getByRole('link')
      .evaluateAll((links) =>
        links.map((link) => [link.textContent, (link as HTMLAnchorElement).href]),
      )
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    if (width < 1024) await menu.click()
    const expected = await destinations()
    expect(expected).toHaveLength(5)
    for (const path of ['/setup/', '/privacy/']) {
      await page.goto(path)
      const install = header.getByRole('link', { name: 'Install Tzu' })
      await expect(install).toHaveAttribute('href', installer.destination)
      await expect(header.getByRole('link', { name: 'Tzu', exact: true })).toHaveAttribute(
        'href',
        '/',
      )
      if (width < 1024) await menu.click()
      expect(await destinations()).toEqual(expected)
      await header.getByRole('link', { name: 'Product tour' }).click()
      await expect(page).toHaveURL(/\/#features$/)
      await expect(page.locator('#features')).toBeInViewport()
    }
  }
})

test('the setup index goes directly to each task and keeps its heading below the navbar', async ({
  page,
}) => {
  for (const width of [1440, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/setup/')
    await page.evaluate(() => document.fonts.ready)
    const toggle = page.getByRole('button', { name: 'In this guide' })
    const topics = page.getByRole('navigation', { name: 'Setup guide' })
    const compact = await toggle.isVisible()
    if (compact) {
      await toggle.press('Enter')
      await expect(topics).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(topics).toBeHidden()
      await expect(toggle).toBeFocused()
    }
    for (const id of [
      'walkthrough',
      'delivery',
      'jira',
      'monitor',
      'rovo',
      'mcp',
      'sources',
      'help',
      'support',
      'install',
    ]) {
      if (compact) await toggle.click()
      await topics.locator(`a[href="#${id}"]`).click()
      if (compact) await expect(topics).toBeHidden()
      await expect(page.locator('#topics [aria-current="location"]')).toHaveAttribute(
        'href',
        `#${id}`,
      )
      const heading = page.locator(`#${id}`).locator('h1,h2,summary').first()
      await expect(heading).toBeInViewport({ ratio: 1 })
      expect(
        await heading.evaluate((el) => {
          const edge = document.querySelector('.nav')?.getBoundingClientRect().bottom ?? 0
          const index =
            document.querySelector('.contents button')?.getBoundingClientRect().bottom ?? 0
          return el.getBoundingClientRect().top >= Math.max(edge, index)
        }),
      ).toBeTruthy()
    }
    await expect(page.locator('#install .steps > li')).toHaveCount(3)
    for (const [id, scenario] of [
      ['walkthrough', 'lease'],
      ['delivery', 'delivery'],
      ['jira', 'service'],
    ]) {
      await expect(page.locator(`#${id} a.example`)).toHaveAttribute(
        'href',
        `/demo.html?scenario=${scenario}`,
      )
    }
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
    page.locator('#install').getByRole('link', { name: 'Install Tzu' }),
    page.getByRole('banner').getByRole('link', { name: 'Install Tzu' }),
    page.locator('#topics [aria-current]'),
    page.getByRole('link', { name: 'Start your first review' }),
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
  await expect(page.locator('#copy-status')).toHaveText('Copied')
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
    await expect(page.locator('#walkthrough .step:visible')).toHaveCount(4)
    await expect(example).toBeFocused()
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
      await expect(step.getByRole('heading')).toBeVisible()
      const picture = step.locator('img')
      await expect(picture).toBeVisible()
      await picture.scrollIntoViewIfNeeded()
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
    await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click()
    await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible()
    await expect(page.locator('#website')).toContainText('Firebase Hosting')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
})

test('the service agreement and signing warning fit the first screen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const card = page.getByRole('figure', { name: 'Service agreement review' })
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [768, 1024],
    [390, 844],
    [375, 667],
    [360, 640],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height })
    await expect(card, `Service review at ${width}×${height}`).toBeInViewport({ ratio: 1 })
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('the service example, tour, sandbox and Rovo choices stay in sync', async ({ page }) => {
  const tour = page.locator('#features')
  const rovo = page.locator('#rovo')
  const frame = page.frameLocator('iframe[title="Tzu workspace"]')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto('/#features')
    const card = page.getByRole('figure', { name: 'Service agreement review' })
    await expect(card).toContainText(
      'The support provider must resolve 90% of Priority 2 tickets within 24 hours',
    )
    await expect(card.locator('figcaption')).toHaveText(
      'Don’t sign yet. 37 of 81 Jira tickets would be late. 13 of those deadlines fell on weekends.',
    )
    const tickets = card.locator('.pledge__tickets')
    await expect(tickets).toBeVisible()
    await expect(tickets).toHaveAttribute('viewBox', '0 0 81 4')
    await expect(tickets.locator('.pledge__late')).toHaveAttribute('width', '37')
    await expect(card.getByRole('definition')).toHaveCount(0)
    await expect(card).not.toContainText(/Best result|13-day deadline|May 2016|Late in this test/)
    await expect(
      tour.getByRole('button', { name: 'Service agreement', pressed: true }),
    ).toBeVisible()
    await expect(frame.getByRole('heading', { name: 'Incident resolution' })).toBeVisible()
    await expect(frame.getByRole('tabpanel', { name: 'Impact' })).toContainText('44 of 81')
    for (const [label, id, title, value] of [
      ['Financial agreement', 'lease', 'Cleburne lease', '7,477.68'],
      ['Service agreement', 'service', 'Incident resolution', '44 of 81'],
      ['Project delivery', 'delivery', 'Bug fix proposal', '51 bugs'],
    ] as const) {
      await tour.getByRole('button', { name: label }).click()
      await expect(page).toHaveURL(
        (url) => url.searchParams.get('scenario') === (id === 'service' ? null : id),
      )
      await expect(frame.getByRole('heading', { name: title, exact: true })).toBeVisible()
      await expect(frame.getByRole('tab', { name: 'Impact', selected: true })).toBeVisible()
      await expect(frame.getByRole('tabpanel', { name: 'Impact' })).toContainText(value)
      await expect(rovo.getByRole('button', { name: label, pressed: true })).toBeVisible()
      await expect(page.getByRole('link', { name: 'Try the sandbox' })).toHaveAttribute(
        'href',
        id === 'delivery' ? '/demo.html' : '/demo.html?scenario=' + id,
      )
      await tour.getByRole('button', { name: 'Monitor agreed terms' }).click()
      await expect(frame.getByRole('heading', { name: title + ' · Replay' })).toBeVisible()
      if (id === 'lease') await expect(frame.locator('body')).toContainText('1 Jan 2027')
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
    }
    await rovo.getByRole('button', { name: 'Financial agreement' }).click()
    await expect(
      tour.getByRole('button', { name: 'Financial agreement', pressed: true }),
    ).toBeVisible()
    await expect(frame.getByRole('heading', { name: 'Cleburne lease', exact: true })).toBeVisible()
  }
})

test('standalone scenario switching supports all five tabs and clearly labelled PDF exports', async ({
  page,
}) => {
  const { readFile } = await import('node:fs/promises')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/demo.html')
  for (const [label, title, value] of [
    ['Project delivery', 'Bug fix proposal', '51'],
    ['Financial agreement', 'Cleburne lease', '256,734.12'],
    ['Service agreement', 'Incident resolution', '44'],
  ] as const) {
    await page.getByRole('button', { name: label }).click()
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
    const tabs = ['Impact', 'Evidence', 'Counteroffer', 'Decision', 'Report']
    await expect(page.getByRole('tab')).toHaveText(tabs)
    for (const name of tabs) {
      await page.getByRole('tab', { name }).click()
      await expect(page.getByRole('tabpanel', { name })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      )
    }
    const downloaded = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export PDF' }).click()
    const pdf = await downloaded
    expect(pdf.suggestedFilename()).toBe('tzu-report.pdf')
    const task = getDocument({
      data: new Uint8Array(await readFile(await pdf.path())),
      useSystemFonts: true,
    })
    try {
      const doc = await task.promise
      const text = []
      for (let n = 1; n <= doc.numPages; n++) {
        const content = await (await doc.getPage(n)).getTextContent()
        text.push(...content.items.map((part) => ('str' in part ? part.str : '')))
      }
      const report = text.join(' ')
      expect(report).toContain('Tzu sandbox')
      expect(report).toContain(value)
      expect(report).not.toMatch(/Northwind|fictional|Harbor/i)
    } finally {
      await task.destroy()
    }
  }
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Incident resolution', exact: true }),
  ).toBeVisible()
  await page.goto('/setup/#sources')
  const sources = page.locator('#sources[open]')
  await expect(sources).toBeVisible()
  for (const name of ['public Jira Data Center tracker', 'CC BY 4.0', 'Cleburne lease']) {
    await expect(sources.getByRole('link', { name })).toHaveAttribute('href', /^https:/)
  }
})
