import { readFile } from 'node:fs/promises'
import { expect, type Page, test } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { jsPDF } from 'jspdf'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function renewal(page: Page) {
  await page.goto('/sample')
  await button(page, 'Northwind renewal').click()
  await expect(page.getByRole('heading', { name: 'Hold off on signing' })).toBeVisible()
}

test('follow lost coverage into Jira and switch to the underlying late requests', async ({
  page,
}) => {
  await renewal(page)
  await expect(page.getByRole('img', { name: 'Tzu' })).toBeVisible()
  await expect(page.getByText('97.8%', { exact: true })).toBeVisible()
  await expect(page.getByText(/4-hour deadline.*93%/)).toBeVisible()
  await button(page, 'Excluded').click()
  await expect(page.getByRole('heading', { name: /HELP-91 · Excluded/ })).toBeVisible()
  await button(page, 'Next tickets').click()
  await expect(page.getByRole('heading', { name: /HELP-95/ })).toBeVisible()
  await page.getByLabel('Request outcome').selectOption('missed')
  await expect(page.getByLabel('Find ticket')).toHaveValue('')
  await expect(page.getByRole('heading', { name: /HELP-89.*late/ })).toBeVisible()
  await expect(page.getByText('Internal note', { exact: true })).toBeVisible()
  await expect(page.getByText('Public support reply', { exact: true })).toBeVisible()
  await page.getByLabel('Find ticket').fill('HELP-90')
  await expect(page.getByRole('heading', { name: /HELP-90/ })).toBeVisible()
  const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click()
  await tab('Impact')
  await tab('Evidence')
  await expect(page.getByLabel('Request outcome')).toHaveValue('missed')
  await expect(page.getByLabel('Find ticket')).toHaveValue('HELP-90')
  await expect(page.getByRole('heading', { name: /HELP-90/ })).toBeVisible()
  await tab('Impact')
  await button(page, 'Excluded').click()
  await expect(page.getByRole('heading', { name: /HELP-91 · Excluded/ })).toBeVisible()
})

test('recalculate, decide, save a PDF, then separately confirm activation and manage alerts', async ({
  page,
}, info) => {
  await renewal(page)
  await button(page, 'Edit counteroffer').click()
  await button(page, 'Compare').click()
  await expect(page.locator('del').first()).toBeVisible()
  await expect(page.locator('ins').first()).toBeVisible()
  await button(page, 'Hide changes').click()
  await button(page, 'Decrease Core deadline').click()
  await expect(page.getByText(/93% on time/)).toBeVisible()
  await button(page, 'Increase Core deadline').click()
  await expect(page.getByText(/95% on time/)).toBeVisible()
  await button(page, 'Save counteroffer').click()
  await page.getByLabel(/Reason/).fill('Keep both services covered.')
  await page.getByRole('switch').click()
  await button(page, 'Record decision').click()
  await expect(button(page, 'Mark as active')).toBeVisible()
  await page.getByRole('tab', { name: 'Report' }).click()
  const audience = page.getByRole('combobox', { name: 'Audience' })
  const header = page.locator('.report-tools')
  await expect(audience).toHaveValue('Executive')
  await expect(header.locator('small')).toHaveText('November 2026 · 100 requests')
  await expect(header.locator('button')).toHaveCount(0)
  const layout = () =>
    header.evaluate((bar) => {
      const bounds = bar.getBoundingClientRect()
      const control = bar.querySelector('select')?.getBoundingClientRect()
      const period = bar.querySelector('small')?.getBoundingClientRect()
      return {
        left: control?.left === bounds.left,
        right: period?.right === bounds.right,
        width: control?.width,
      }
    })
  const before = await layout()
  expect(before).toMatchObject({ left: true, right: true })
  const previewText = await page.locator('.paper').innerText()
  await expect(
    page.getByText(/Report options|PDF charts|Rate ranges|Request appendix/),
  ).toHaveCount(0)
  await expect(page.getByText('Jira request details included')).toHaveCount(0)
  const preview = page.waitForEvent('download')
  await button(page, 'Export PDF').click()
  expect((await preview).suggestedFilename()).toBe('tzu-report.pdf')
  await expect(button(page, 'Save report')).toBeVisible()
  await expect(page.getByText('Back to latest')).toHaveCount(0)
  await button(page, 'Save report').click()
  await expect(button(page, 'Export PDF')).toBeVisible()
  await expect(page.getByText('Keep both services covered.')).toBeVisible()
  await expect(page.getByText('Report saved.')).toBeVisible()
  await expect(page.getByText(/Back to latest|Revision 1|Saved reports/)).toHaveCount(0)
  await expect(audience).toHaveValue('Executive')
  await expect(header.locator('small')).toHaveText('November 2026 · 100 requests')
  await expect(header.locator('button')).toHaveCount(0)
  expect(await layout()).toEqual(before)
  expect(await page.locator('.paper').innerText()).toEqual(previewText)
  await audience.selectOption('Negotiation')
  await page.getByRole('tab', { name: 'Impact' }).click()
  await page.getByRole('tab', { name: 'Report' }).click()
  await expect(audience).toHaveValue('Negotiation')
  await button(page, 'Save report').click()
  await expect(button(page, 'Export PDF')).toBeVisible()
  await expect(page.getByText('Keep both services covered.')).toHaveCount(0)
  await expect(page.getByText('Estimated operating cost')).toHaveCount(0)
  const download = page.waitForEvent('download')
  await button(page, 'Export PDF').click()
  const file = info.outputPath('brief.pdf')
  await (await download).saveAs(file)
  expect((await readFile(file)).toString('ascii', 0, 5)).toBe('%PDF-')
  await page.getByRole('tab', { name: 'Decision' }).click()
  await button(page, 'Mark as active').click()
  await button(page, 'Confirm active terms').click()
  await button(page, 'Alerts').click()
  await expect(page.getByRole('switch')).toBeChecked()
  await page.getByRole('switch').click()
  await page.getByRole('button', { name: /Save/ }).click()
  await expect(button(page, 'Alerts')).toHaveCount(0)
  await button(page, 'Enable alerts').click()
  await expect(page.getByRole('switch')).not.toBeChecked()
})

test('a blank workspace preserves typed terms across inbox and reads TXT, DOCX and PDF on device', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'No contracts yet' })).toBeVisible()
  await button(page, 'New review').click()
  await page.getByLabel('Contract or clause').fill('Milestone delivery')
  await button(page, 'Inbox').click()
  await expect(page.getByRole('heading', { name: 'No alerts yet' })).toBeVisible()
  await button(page, 'Back').click()
  await expect(page.getByLabel('Contract or clause')).toHaveValue('Milestone delivery')
  const pdf = new jsPDF()
  pdf.text('Delivery includes inspection.', 15, 15)
  const xml =
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Collection at reception.</w:t></w:r></w:p></w:body></w:document>'
  await page.getByLabel('Contract files').setInputFiles([
    { name: 'due.txt', mimeType: 'text/plain', buffer: Buffer.from('Notify the recipients.') },
    {
      name: 'terms.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: Buffer.from(zipSync({ 'word/document.xml': strToU8(xml) })),
    },
    {
      name: 'schedule.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from(pdf.output('arraybuffer')),
    },
  ])
  await expect(button(page, 'Remove schedule.pdf')).toBeVisible()
  await button(page, 'Continue').click()
  const terms = page.locator('details.passages')
  await terms.locator('summary').click()
  for (const text of [
    'Notify the recipients.',
    'Collection at reception.',
    'Delivery includes inspection.',
    'Milestone delivery',
  ])
    await expect(terms).toContainText(text)
})

test('keep initials and section numbers in a pasted contract title', async ({ page }) => {
  await page.goto('/')
  await button(page, 'New review').click()
  const title = 'U.S.A. · Lease §1.06 · Base rent'
  await page.getByLabel('Contract or clause').fill(title + '\nRent is paid monthly.')
  await button(page, 'Continue').click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
})

test('map a lease, compare its cost and keep the saved decision on the dashboard', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'New review').click()
  await page
    .getByLabel('Contract or clause')
    .fill('Office lease. Rent is USD 500 per month for a year.')
  await button(page, 'Continue').click()
  await expect(page.getByRole('heading', { name: 'Office lease', exact: true })).toBeVisible()
  await button(page, 'Review payments or delivery').click()
  await page.getByLabel('Currency').fill('USD')
  await page.getByLabel('Term in months').fill('12')
  await page.locator('[name="Proposal-amount"]').fill('500')
  await page.locator('[name="Proposal-due"]').fill('2027-01-01')
  await button(page, 'Review impact').click()
  await expect(page.getByRole('heading', { name: /6,000/ })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Counteroffer' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Report' }).click()
  await expect(page.getByRole('heading', { name: 'Counteroffer' })).toHaveCount(0)
  await page.getByLabel('Audience').selectOption('Negotiation')
  await expect(page.getByRole('heading', { name: 'Operating cost' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Impact' }).click()
  await button(page, 'View contract').click()
  await expect(page.getByRole('article', { name: 'Contract text' })).toContainText('Office lease')
  await button(page, 'History').click()
  await expect(page.getByText('Payment schedule', { exact: true })).toBeVisible()
  await button(page, 'View schedule').click()
  await expect(page.getByRole('heading', { name: /6,000/ })).toBeVisible()
  await page.getByRole('tab', { name: 'Counteroffer' }).click()
  await page.getByLabel('Monthly rent').fill('450')
  await page.getByRole('tab', { name: 'Impact' }).click()
  await page.getByRole('tab', { name: 'Counteroffer' }).click()
  await expect(page.getByLabel('Monthly rent')).toHaveValue('450')
  await button(page, 'Save counteroffer').click()
  await button(page, 'Record decision').click()
  await expect(page.getByText(/450.*12 months/)).toBeVisible()
  await page.getByRole('tab', { name: 'Impact' }).click()
  await expect(page.getByRole('columnheader', { name: 'Counteroffer' })).toBeVisible()
  await button(page, 'Tzu home').click()
  await button(page, 'Office lease').click()
  await page.getByRole('tab', { name: 'Decision' }).click()
  await expect(button(page, 'Mark as active')).toBeVisible()
})

test('use supplied staffing costs and flag teams already committed elsewhere', async ({ page }) => {
  await renewal(page)
  await page.getByText('Cost breakdown', { exact: true }).click()
  await expect(page.getByText(/1,200 less per month than the proposal/)).toBeVisible()
  await button(page, 'Edit assumptions').click()
  const hours = page.getByRole('group', { name: 'Extra hours per month' })
  await expect(hours.getByLabel('Current')).toHaveValue('0')
  await expect(hours.getByLabel('Proposal')).toHaveValue('40')
  await expect(hours.getByLabel('Counteroffer')).toHaveValue('0')
  await page.getByText('Payroll and capacity', { exact: true }).click()
  await expect(page.locator('dialog datalist[id$="-teams"] option')).toHaveAttribute(
    'value',
    'Support',
  )
  await page.getByLabel('Team', { exact: true }).fill('Support')
  await page.getByLabel('Monthly extra hours available').fill('60')
  await page.getByLabel('Monthly payroll excluding extra hours').fill('10000')
  await page.getByLabel('Cost per extra hour').fill('40')
  await hours.getByLabel('Counteroffer').fill('10')
  await button(page, 'Apply estimate').click()
  const costs = page.getByRole('table', { name: 'Monthly staffing cost' })
  await expect(costs.getByText(/11,600/)).toBeVisible()
  await expect(costs.getByText(/10,400/)).toBeVisible()
  await expect(page.getByText(/1,200 less per month than the proposal/)).toBeVisible()
  await expect(page.getByText(/Support would need 20 more hours/)).toBeVisible()
  await expect(page.getByRole('row', { name: /Capacity/ })).toContainText('20h short')
  await expect(
    page.getByText(/40h per month allocated to Northwind support addendum/),
  ).toBeVisible()
  await button(page, 'Edit counteroffer').click()
  await button(page, 'Save counteroffer').click()
  await page.getByRole('tab', { name: 'Impact' }).click()
  await expect(page.getByText(/Support would need 20 more hours/)).toBeVisible()
  await button(page, 'Inbox, 2 unread').click()
  await button(page, 'Back').click()
  await expect(page.getByText(/Support would need 20 more hours/)).toBeVisible()
})

test('mobile inbox, home and all five review tabs fit a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 810 })
  await renewal(page)
  for (const name of ['Impact', 'Evidence', 'Counteroffer', 'Decision', 'Report']) {
    await page.getByRole('tab', { name }).click()
    await expect(page.getByRole('tabpanel', { name })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
  await button(page, 'Inbox, 2 unread').click()
  await button(page, 'Mark all as read').click()
  await button(page, 'Unread').click()
  await expect(page.getByText('No unread alerts')).toBeVisible()
  await button(page, 'Back').click()
  await expect(page.getByRole('tab', { name: 'Report' })).toHaveAttribute('aria-selected', 'true')
})

test('monitoring follows late requests and saves the selected performance month separately', async ({
  page,
}) => {
  await page.goto('/sample')
  await button(page, 'Northwind support addendum').click()
  await button(page, 'View 5 late Integrations requests').click()
  await expect(page.getByLabel('Find ticket')).toHaveValue('Integrations')
  await button(page, 'Back to monitoring').click()
  await button(page, 'View report').click()
  await expect(page.getByText('93 of 100 on time · 93%')).toBeVisible()
  await expect(
    page.getByText(/Report options|PDF charts|Rate ranges|Request appendix/),
  ).toHaveCount(0)
  await page.getByLabel('Audience').selectOption('Operations')
  await button(page, 'Save report').click()
  await expect(page.getByText('Report saved.')).toBeVisible()
  await expect(page.getByText(/Revision 1|Back to latest|Saved reports/)).toHaveCount(0)
  await button(page, 'More actions').click()
  await button(page, 'Review history').click()
  await button(page, 'Open Operations report · November 2026').click()
  await expect(page.getByText(/^Operations · Saved/)).toBeVisible()
  await expect(button(page, 'Save report')).toHaveCount(0)
  await expect(page.getByText('Integrations · 5 on time · 5 late')).toBeVisible()
  await expect(button(page, 'Export PDF')).toBeVisible()
})

test('keep the delivery date inside the active period without leaving the confirmation form', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'New review').click()
  await page.getByLabel('Contract or clause').fill('Supply contract. Deliver the equipment.')
  await button(page, 'Continue').click()
  await button(page, 'Review payments or delivery').click()
  await page.getByLabel('Obligation').selectOption('delivery')
  await page.getByLabel('Currency').fill('USD')
  await page.getByLabel('Delivery cost').fill('500')
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  await page.getByLabel('Delivery date').fill(day(420))
  await button(page, 'Review impact').click()
  await page.getByRole('tab', { name: 'Decision' }).click()
  await button(page, 'Accept proposal').click()
  await button(page, 'Record decision').click()
  await button(page, 'Mark as active').click()
  const date = page.getByLabel(/Keep active terms through/)
  await expect(date).toHaveValue(day(420))
  const confirm = button(page, 'Confirm active terms')
  await date.fill(day(30))
  await expect(page.getByRole('alert')).toContainText('through delivery')
  await expect(confirm).toBeDisabled()
  await date.fill(day(420))
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(confirm).toBeEnabled()
  await confirm.click()
  await expect(page.getByText('Delivery', { exact: true })).toBeVisible()
})

test('dashboard deletion warns about monitoring, respects cancel and removes only the selected review', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await page.goto('/sample')
  const title = 'Northwind support addendum'
  const trigger = button(page, 'More actions for ' + title)
  const dialog = page.getByRole('dialog', { name: 'Delete review?' })
  await expect(trigger).toBeVisible()
  const count = await page.locator('.contracts tbody tr').count()
  await page.getByRole('searchbox', { name: 'Find a contract' }).fill('Northwind')
  await trigger.press('ArrowUp')
  await expect(button(page, 'Delete review')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog).toContainText(title)
  await expect(dialog).toContainText('Monitoring and alerts will stop')
  await expect(dialog.getByRole('button', { name: 'Delete review' })).not.toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await button(page, 'Delete review').click()
  await button(page, 'Cancel').click()
  await expect(trigger).toBeVisible()
  await trigger.click()
  await button(page, 'Delete review').click()
  await dialog.getByRole('button', { name: 'Delete review' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('searchbox')).toHaveValue('Northwind')
  await expect(trigger).toHaveCount(0)
  await expect(button(page, 'Northwind renewal')).toBeVisible()
  await page.getByRole('searchbox').fill('')
  await expect(page.locator('.contracts tbody tr')).toHaveCount(count - 1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('the review menu deletes without entering sharing and shows the empty dashboard', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'New review').click()
  await page.getByLabel('Contract or clause').fill('Software development terms')
  await button(page, 'Continue').click()
  await button(page, 'More actions').click()
  await button(page, 'Delete review').click()
  const dialog = page.getByRole('dialog', { name: 'Delete review?' })
  await expect(dialog).toContainText('Software development terms')
  await expect(dialog).not.toContainText('Monitoring and alerts')
  await dialog.getByRole('button', { name: 'Delete review' }).click()
  await expect(page.getByText('No contracts yet')).toBeVisible()
})
