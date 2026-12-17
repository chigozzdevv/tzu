import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 1380, height: 675 },
  deviceScaleFactor: 4 / 3,
  reducedMotion: 'reduce',
})

test('the Marketplace screenshots reproduce the sandbox results', async ({ page }) => {
  const output = '.tzu/marketplace/media/'
  const capture = process.env.TZU_MARKETPLACE_IMAGES === '1'
  async function shot(name: string) {
    if (!capture) return
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    const image = await page.screenshot({ path: output + name + '.png', animations: 'disabled' })
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1840, 900])
    await page.setViewportSize({ width: 612, height: 710 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: output + name + '-preview.png',
      animations: 'disabled',
      scale: 'css',
      clip: { x: 16, y: name === 'monitor' ? 128 : 145, width: 580, height: 330 },
    })
    await page.setViewportSize({ width: 1380, height: 675 })
  }

  await page.goto('/demo.html?scenario=service')
  await expect(page.getByText('44 of 81', { exact: true })).toBeVisible()
  await shot('test')
  await page.getByRole('button', { name: 'Edit counteroffer' }).click()
  await expect(page.getByRole('tabpanel', { name: 'Counteroffer' })).toContainText('90.1% on time')
  await shot('compare')
  await page.getByRole('button', { name: 'Tzu home' }).click()
  await page.getByRole('button', { name: 'Incident resolution · Replay', exact: true }).click()
  await expect(page.getByRole('button', { name: 'View 37 late resolutions' })).toBeVisible()
  await shot('monitor')
  if (!capture) return

  const logo = await readFile('src/brand/tzu-icon.svg', 'utf8')
  const wordmark = await readFile('src/brand/tzu.svg', 'utf8')
  await page.setViewportSize({ width: 1120, height: 548 })
  await page.setContent(`<!doctype html><style>
    body{margin:0;background:#fbf6fa;color:#231c22;font:26px Arial,sans-serif}
    main{width:1120px;height:548px;box-sizing:border-box;padding:74px;position:relative;overflow:hidden}
    header{display:flex;align-items:center;gap:21px;color:#6e245a;letter-spacing:-.6px}
    header svg{width:125px;height:auto}h1{font:500 72px/1.035 Arial,sans-serif;letter-spacing:-4px;margin:53px 0 24px}
    p{color:#5b525b;margin:0;letter-spacing:-.6px}aside{position:absolute;right:0;top:0;width:280px;height:548px}
    aside > svg{position:absolute;width:360px;height:360px;left:0;top:100px;transform:rotate(-12deg)}
    </style><main><header>${wordmark} by Muwa</header><h1>Can your team meet<br>a 24-hour deadline?</h1>
    <p>Compare proposed terms with past results.</p><aside>${logo}</aside></main>`)
  await page.screenshot({ path: output + 'banner.png', scale: 'css' })
  await page.setContent(`<style>body{margin:0}svg{width:144px;height:144px}</style>${logo}`)
  await page.locator('svg').screenshot({
    path: output + 'logo.png',
    scale: 'css',
    omitBackground: true,
  })
})
