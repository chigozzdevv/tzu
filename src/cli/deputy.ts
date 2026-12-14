import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import { assert, type Call, credential, page, validate } from '@/cli/provider'

const common = z.object({
  Id: z.int().positive(),
  Date: z.string().regex(/^\d{4}-\d{2}-\d{2}(?:T|$)/),
  OperationalUnit: z.int().positive(),
  TotalTime: z.number().min(0).max(25),
})
const roster = common.extend({
  Published: z.boolean(),
  Open: z.boolean(),
  Employee: z.int().nonnegative().nullable(),
})
const worked = common.extend({
  TimeApproved: z.boolean(),
  PayRuleApproved: z.boolean(),
  Discarded: z.boolean(),
  IsLeave: z.boolean(),
  isInProgress: z.boolean().optional(),
  IsInProgress: z.boolean().optional(),
})

export async function deputy(
  source: 'roster' | 'timesheet',
  month: string,
  env: NodeJS.ProcessEnv,
  call: Call = fetch,
) {
  const host = env.DEPUTY_HOST
  assert(
    host && /^[a-z0-9][a-z0-9-]{0,62}\.[a-z]{2,5}\.deputy\.com$/.test(host),
    'Use the Deputy installation hostname.',
  )
  const token = credential(env.DEPUTY_TOKEN, 'DEPUTY_TOKEN')
  const unit = Number(env.DEPUTY_UNIT)
  assert(Number.isSafeInteger(unit) && unit > 0, 'Set DEPUTY_UNIT to a dedicated work area ID.')
  const name = source === 'roster' ? 'Roster' : 'Timesheet'
  const url = new URL('https://' + host + '/api/v1/resource/' + name + '/QUERY')
  const start = month + '-01'
  const end = Temporal.PlainDate.from(start).add({ months: 1 }).toString()
  let after = 0,
    count = 0,
    total = 0
  for (let i = 0; i < 2000; i++) {
    const { rows } = await page(call, url, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        search: {
          s1: { field: 'OperationalUnit', type: 'eq', data: unit },
          s2: { field: 'Date', type: 'ge', data: start },
          s3: { field: 'Date', type: 'lt', data: end },
          s4: { field: 'Id', type: 'gt', data: after },
        },
        sort: { Id: 'asc' },
      }),
    })
    if (!rows.length) return validate({ source, month, count, hours: Number(total.toFixed(2)) })
    assert(rows.length <= 500, 'Unexpected Deputy page size.')
    for (const row of rows) {
      const result = (source === 'roster' ? roster : worked).safeParse(row)
      assert(result.success, 'Check Deputy dates, hours and approval fields.')
      const item = result.data
      assert(
        item.Id > after &&
          item.OperationalUnit === unit &&
          item.Date.startsWith(month) &&
          z.iso.date().safeParse(item.Date.slice(0, 10)).success,
        'Deputy returned duplicate, unordered or out-of-scope shifts.',
      )
      after = item.Id
      if ('Published' in item) {
        if (!item.Published || item.Open || !item.Employee) continue
      } else {
        if (item.IsLeave || item.Discarded) continue
        assert(
          item.TimeApproved &&
            item.PayRuleApproved &&
            (item.isInProgress ?? item.IsInProgress) === false,
          'The work area still contains unapproved or open time.',
        )
      }
      total += item.TotalTime
      count++
    }
  }
  throw new Error('Incomplete Deputy scan.')
}
