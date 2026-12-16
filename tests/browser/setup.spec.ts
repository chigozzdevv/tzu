import { expect, test } from '@playwright/test'

// Section 1.06 of the public Cleburne lease. Only base rent is compared.
// https://www.sec.gov/Archives/edgar/data/1645260/000149315222024814/ex10-1.htm
test.use({
  viewport: { width: 1080, height: 720 },
  deviceScaleFactor: 1.5,
  reducedMotion: 'reduce',
})
test('follow the public setup guide and verify the filed rent increase', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  async function capture(name: string) {
    if (process.env.TZU_GUIDE_IMAGES !== '1') return
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({
      path: '.tzu/guide/' + name + '.png',
      animations: 'disabled',
      caret: 'hide',
      fullPage: true,
    })
  }
  await page.goto('/')
  await button('New review').click()
  await page
    .getByLabel('Contract or clause')
    .fill(
      'Cleburne lease · Base rent\nFrom September 2026 through August 2027, monthly rent is USD 21,394.51. The previous monthly rent was USD 20,771.37. Rent is due on the first of each month.',
    )
  await capture('clause')
  await button('Continue').click()
  await button('Review payments or delivery').click()
  const passage = page.getByLabel('Source passage')
  if (await passage.isVisible()) await passage.selectOption({ index: 1 })
  await page.getByLabel('Currency').fill('USD')
  await page.getByLabel('Term in months').fill('12')
  await page.locator('[name="Proposal-amount"]').fill('21394.51')
  await page.locator('[name="Proposal-due"]').fill('2026-09-01')
  await page.getByLabel('Compare with current terms').check()
  await page.locator('[name="Current-amount"]').fill('20771.37')
  await page.locator('[name="Current-due"]').fill('2025-09-01')
  await page.getByText('Term in months', { exact: true }).click()
  await capture('terms')
  await button('Review impact').click()
  await expect(page.getByRole('heading', { name: /7,477.68/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /249,256.44.*256,734.12/ })).toBeVisible()
  await capture('impact')
  await page.getByRole('tab', { name: 'Report' }).click()
  await expect(button('Export PDF')).toBeVisible()
  await capture('report')
})
