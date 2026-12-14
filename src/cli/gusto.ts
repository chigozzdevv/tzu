import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import { assert, type Call, credential, page, validate } from '@/cli/provider'

const usd = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .transform((value) => {
    const [whole, fraction = ''] = value.split('.')
    return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  })
const payroll = z.object({
  uuid: z.uuid(),
  company_uuid: z.uuid(),
  processed: z.literal(true),
  off_cycle: z.literal(false),
  external: z.literal(false),
  check_date: z.iso.date(),
  reversals: z.array(z.unknown()).max(0).optional(),
  totals: z.object({ gross_pay: usd, employer_taxes: usd }),
})
function number(headers: Headers, name: string) {
  const value = headers.get(name)
  assert(value && /^\d+$/.test(value), 'Missing payroll page counts.')
  return Number(value)
}
export async function gusto(month: string, env: NodeJS.ProcessEnv, call: Call = fetch) {
  const company = env.GUSTO_COMPANY
  assert(z.uuid().safeParse(company).success, 'Set GUSTO_COMPANY to the company UUID.')
  const token = credential(env.GUSTO_TOKEN, 'GUSTO_TOKEN')
  const end = Temporal.PlainDate.from(month + '-01')
    .add({ months: 1 })
    .subtract({ days: 1 })
  const url = new URL('https://api.gusto.com/v1/companies/' + company + '/payrolls')
  const seen = new Set<string>()
  let total: number | undefined,
    pages = 1,
    gross = 0,
    taxes = 0
  for (let i = 1; i <= pages; i++) {
    url.search = new URLSearchParams({
      start_date: month + '-01',
      end_date: end.toString(),
      date_filter_by: 'check_date',
      processing_statuses: 'processed',
      payroll_types: 'regular',
      include: 'totals,reversals',
      page: String(i),
      per: '100',
      sort_order: 'asc',
    }).toString()
    const { rows, headers } = await page(call, new URL(url), {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        'X-Gusto-API-Version': '2026-12-01',
        Accept: 'application/json',
      },
    })
    const n = number(headers, 'X-Total-Count')
    const size = number(headers, 'X-Per-Page')
    const last = number(headers, 'X-Total-Pages')
    assert(
      n > 0 &&
        size > 0 &&
        last === Math.ceil(n / size) &&
        last <= 10000 &&
        number(headers, 'X-Page') === i &&
        rows.length === Math.min(size, n - seen.size) &&
        (total === undefined || (n === total && last === pages)),
      'Payroll pages changed, were empty or are incomplete.',
    )
    pages = last
    total = n
    for (const row of rows) {
      const parsed = payroll.safeParse(row)
      assert(parsed.success, 'Check payroll totals, processing state and reversals.')
      const p = parsed.data
      assert(
        p.company_uuid === company && p.check_date.startsWith(month) && !seen.has(p.uuid),
        'Payroll company, month or unique run check failed.',
      )
      seen.add(p.uuid)
      gross += p.totals.gross_pay
      taxes += p.totals.employer_taxes
    }
  }
  assert(total === seen.size, 'Missing payroll records.')
  return validate({ source: 'gusto', month, count: seen.size, gross, taxes })
}
